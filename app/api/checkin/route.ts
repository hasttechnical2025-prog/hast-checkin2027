import { NextResponse, after, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSystemConfig } from '@/lib/config';
import { isPhone } from '@/lib/device';
import { sendTelegram, escTelegramHtml } from '@/lib/telegram';
import {
  haversine,
  vnNow,
  sessionFromHHMM,
  sessionLabel,
  STATUS_OK,
  STATUS_OUT,
  type Session,
} from '@/lib/attendance';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEVICE_COOKIE = 'hstc_device';
function attachDeviceCookie(res: NextResponse, id: string) {
  res.cookies.set(DEVICE_COOKIE, id, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    secure: process.env.NODE_ENV === 'production',
  });
}

interface CheckinBody {
  token: string;
  latitude: number;
  longitude: number;
  accuracy?: number;
  note?: string;
  confirm?: boolean; // xác nhận chấm trùng ca
  deviceId?: string;
}

/**
 * Đường GHI chấm công DUY NHẤT. Server (service role) tự:
 *  - giải token -> nhân viên (client không gửi tên)
 *  - chặn ngày nghỉ (trừ allow_holiday)
 *  - tính khoảng cách; vượt max_distance -> chặn
 *  - cảnh báo chấm trùng ca (trừ allow_multiple) -> cần confirm
 *  - reverse geocode (best-effort) rồi INSERT log; trigger tổng hợp record + chấm A/B/D.
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as CheckinBody | null;
  if (
    !body ||
    typeof body.token !== 'string' ||
    typeof body.latitude !== 'number' ||
    typeof body.longitude !== 'number' ||
    !Number.isFinite(body.latitude) ||
    !Number.isFinite(body.longitude) ||
    body.latitude < -90 ||
    body.latitude > 90 ||
    body.longitude < -180 ||
    body.longitude > 180
  ) {
    return NextResponse.json({ error: 'Thiếu dữ liệu chấm công.' }, { status: 400 });
  }

  const admin = createAdminClient();

  const { data: emp } = await admin
    .from('chamcong_employees')
    .select('id, name, status, telegram_chat_id')
    .eq('token', body.token)
    .maybeSingle();

  if (!emp || emp.status !== 'Đang làm việc') {
    return NextResponse.json({ error: 'Token không hợp lệ hoặc đã bị thu hồi.' }, { status: 401 });
  }

  // Chống chấm hộ: binding (gắn máy) làm ở ĐĂNG NHẬP (nv-login). Ở đây chỉ cho chấm khi máy
  // đã là thiết bị ACTIVE của NV. Ngoại lệ: "Chế độ triển khai" (enroll_auto_approve) cho phép
  // máy đầu tiên tự active ngay khi chấm (để rollout nhanh).
  const cfg = await getSystemConfig();
  let deviceId = req.cookies.get(DEVICE_COOKIE)?.value || null;
  const ua = (req.headers.get('user-agent') || '').slice(0, 180);
  const { data: binds } = await admin
    .from('chamcong_device_bind')
    .select('id, device_id, is_active, approve_status')
    .eq('employee_id', emp.id);
  const activeBind = (binds || []).find((b) => b.is_active) || null;
  const myBind = deviceId ? (binds || []).find((b) => b.device_id === deviceId) || null : null;

  let cookieNeeded = false;
  if (!deviceId) {
    deviceId = globalThis.crypto.randomUUID();
    cookieNeeded = true;
  }

  if (activeBind) {
    // Đã có thiết bị được duyệt -> chỉ chính nó được chấm.
    if (activeBind.device_id !== deviceId) {
      return NextResponse.json(
        { error: 'Thiết bị này chưa được duyệt để chấm công. Vui lòng chờ!', blocked: 'device' },
        { status: 403 },
      );
    }
  } else if (myBind && myBind.approve_status === 'Từ chối') {
    // Thiết bị này từng bị từ chối -> chặn (không tự duyệt lại).
    return NextResponse.json(
      { error: 'Thiết bị này đã bị từ chối chấm công. Liên hệ Admin.', blocked: 'device' },
      { status: 403 },
    );
  } else if (!cfg.enrollAutoApprove) {
    // NV chưa có máy active & KHÔNG ở Chế độ triển khai -> buộc đăng nhập (Mã NV + PIN) + TBP
    // duyệt, KHÔNG tự chấm. Tạo sẵn bản ghi 'Chờ' để admin thấy trong hàng đợi thiết bị.
    if (!myBind) {
      try {
        await admin.from('chamcong_device_bind').insert({
          employee_id: emp.id,
          device_id: deviceId,
          device_label: ua,
          is_active: false,
          approve_status: 'Chờ',
        });
      } catch {
        /* bỏ qua — không chặn bởi lỗi ghi bind */
      }
    }
    const blk = NextResponse.json(
      { error: 'Thiết bị chưa được duyệt. Hãy đăng nhập (Mã NV + PIN) rồi chờ Admin duyệt.', blocked: 'device' },
      { status: 403 },
    );
    if (cookieNeeded) attachDeviceCookie(blk, deviceId);
    return blk;
  }

  // Chưa có thiết bị active nhưng đang ở Chế độ triển khai -> sẽ TOFU bind khi chấm THÀNH CÔNG.
  const needBindDevice = !activeBind;

  // Công tắc: chỉ cho chấm công trên ĐIỆN THOẠI (khóa PC/tablet/iPad) — nhận diện qua User-Agent.
  if (cfg.requireMobile && !isPhone(req.headers.get('user-agent'))) {
    return NextResponse.json(
      { error: 'Chấm công chỉ thực hiện trên điện thoại. Hãy dùng điện thoại đã cài app.', blocked: 'desktop' },
      { status: 403 },
    );
  }

  const { dateStr, hhmm, dow } = vnNow();

  // 1) Ngày nghỉ
  if (!cfg.allowHoliday) {
    if (dow === 0 || dow === 6) {
      return NextResponse.json(
        { error: `Hôm nay là ${dow === 0 ? 'Chủ Nhật' : 'Thứ Bảy'} — ngày nghỉ.`, blocked: 'holiday' },
        { status: 409 },
      );
    }
    const { data: hol } = await admin
      .from('chamcong_holidays')
      .select('description')
      .eq('date', dateStr)
      .maybeSingle();
    if (hol) {
      return NextResponse.json(
        { error: `Hôm nay là ${hol.description} — ngày nghỉ lễ.`, blocked: 'holiday' },
        { status: 409 },
      );
    }
  }

  // 2) Khoảng cách
  const dist = Math.round(haversine(body.latitude, body.longitude, cfg.office.lat, cfg.office.lng));
  const inside = dist <= cfg.office.radius;
  if (cfg.maxDistance > 0 && dist > cfg.maxDistance) {
    return NextResponse.json(
      {
        error: `Bạn đang cách công ty ${(dist / 1000).toFixed(1)} km, vượt giới hạn ${(cfg.maxDistance / 1000).toFixed(1)} km.`,
        blocked: 'distance',
        distance: dist,
      },
      { status: 409 },
    );
  }

  // 3) Cảnh báo chấm trùng ca
  const session: Session = sessionFromHHMM(hhmm);
  if (!cfg.allowMultiple && !body.confirm) {
    const { data: rec } = await admin
      .from('chamcong_attendance_records')
      .select('morning_in, morning_out, afternoon_in, afternoon_out')
      .eq('employee_id', emp.id)
      .eq('date', dateStr)
      .maybeSingle();
    const existing = rec ? (rec[session] as string | null) : null;
    if (existing) {
      const res = NextResponse.json({
        needsConfirm: true,
        session,
        sessionLabel: sessionLabel(session),
        existingTime: String(existing).slice(0, 5),
      });
      if (cookieNeeded && deviceId) attachDeviceCookie(res, deviceId);
      return res;
    }
  }

  // 4) Ghi log NGAY (không chờ geocode/Telegram) -> trigger tổng hợp record + chấm A/B/D.
  const status = inside ? STATUS_OK : STATUS_OUT;
  const { data: logRow, error } = await admin
    .from('chamcong_attendance_logs')
    .insert({
      employee_id: emp.id,
      employee_name: emp.name,
      latitude: body.latitude,
      longitude: body.longitude,
      accuracy: body.accuracy != null ? Math.round(body.accuracy) : null,
      nearest_office: cfg.office.name,
      distance: dist,
      status,
      address: null, // dịch địa chỉ ở bước nền bên dưới
      note: (body.note || '').trim() || null,
      device_id: deviceId,
    })
    .select('id')
    .maybeSingle();

  if (error) {
    return NextResponse.json({ error: 'Lỗi ghi chấm công: ' + error.message }, { status: 500 });
  }

  // TOFU: chấm thành công lần đầu -> gắn thiết bị này làm active (auto). Lỗi bind KHÔNG chặn chấm công.
  if (needBindDevice && deviceId) {
    try {
      if (myBind) {
        await admin
          .from('chamcong_device_bind')
          .update({
            is_active: true,
            approve_status: 'Đồng ý',
            approved_by: 'auto',
            approved_at: new Date().toISOString(),
            device_label: ua,
          })
          .eq('id', myBind.id);
      } else {
        await admin.from('chamcong_device_bind').insert({
          employee_id: emp.id,
          device_id: deviceId,
          device_label: ua,
          is_active: true,
          approve_status: 'Đồng ý',
          approved_by: 'auto',
          approved_at: new Date().toISOString(),
        });
      }
    } catch {
      /* bỏ qua — không chặn chấm công nếu ghi bind lỗi */
    }
  }

  // Đọc lại grade do trigger vừa tính (để client hiện ngay, khỏi reload).
  let grade: string | null = null;
  const { data: rec2 } = await admin
    .from('chamcong_attendance_records')
    .select('grades')
    .eq('employee_id', emp.id)
    .eq('date', dateStr)
    .maybeSingle();
  if (rec2?.grades) {
    const order = ['morning_in', 'morning_out', 'afternoon_in', 'afternoon_out'];
    const idx = order.indexOf(session);
    const parts = String(rec2.grades).split(',').map((g) => g.trim());
    grade = idx >= 0 ? parts[idx] ?? null : null;
  }

  // Việc CHẬM (dịch địa chỉ + Telegram) chạy NỀN sau khi đã trả kết quả -> app phản hồi nhanh.
  const timeStr = `${String(Math.floor(hhmm / 100)).padStart(2, '0')}:${String(hhmm % 100).padStart(2, '0')}`;
  const logId = logRow?.id as string | number | undefined;
  after(async () => {
    // Reverse geocode (timeout ngắn) rồi cập nhật địa chỉ cho log — không chặn phản hồi.
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 3000);
      const geo = await fetch(
        `https://nominatim.openstreetmap.org/reverse?lat=${body.latitude}&lon=${body.longitude}&format=json&accept-language=vi`,
        { headers: { 'User-Agent': 'HSTC-ChamCong/2027' }, signal: ctrl.signal },
      );
      clearTimeout(timer);
      if (geo.ok && logId != null) {
        const j = (await geo.json()) as { display_name?: string };
        if (j.display_name) {
          await admin.from('chamcong_attendance_logs').update({ address: j.display_name }).eq('id', logId);
        }
      }
    } catch {
      /* bỏ qua */
    }
    // Thông báo Telegram xác nhận cho CBNV (best-effort).
    await sendTelegram(
      emp.telegram_chat_id,
      `✅ <b>${escTelegramHtml(emp.name)}</b> đã chấm công <b>${sessionLabel(session)}</b> lúc ${timeStr}\n` +
        `${inside ? '📍 Trong phạm vi' : '⚠️ Ngoài phạm vi'} · ${dist} m · ${escTelegramHtml(cfg.office.name)}`,
    );
  });

  const okRes = NextResponse.json({
    ok: true,
    inside,
    distance: dist,
    status,
    office: cfg.office.name,
    session,
    sessionLabel: sessionLabel(session),
    grade,
  });
  if (cookieNeeded && deviceId) attachDeviceCookie(okRes, deviceId);
  return okRes;
}

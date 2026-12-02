import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSystemConfig } from '@/lib/config';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEVICE_COOKIE = 'hstc_device';

interface Body {
  maNv: string;
  pin: string;
}

interface LoginRow {
  ok: boolean;
  locked: boolean;
  locked_seconds: number;
  id: number;
  ma_nv: string;
  name: string;
  department: string;
  role: string;
  token: string;
  must_change_pin: boolean;
}

/**
 * Đăng nhập CBNV bằng Mã NV + PIN (từ QR CHUNG / trang chủ). Server:
 *  - xác thực + CHỐNG DÒ qua RPC chamcong_login_attempt (bcrypt; khóa tạm 15' sau 5 lần sai).
 *  - BUỘC đổi PIN lần đầu: nếu must_change_pin -> trả status 'must_change_pin' (CHƯA bind, CHƯA token).
 *  - gắn thiết bị (chống chấm hộ): cookie httpOnly 'hstc_device' = device_id.
 *      • "Chế độ triển khai" (enroll_auto_approve) BẬT & chưa có máy active -> auto active.
 *      • Ngược lại -> tạo bind 'Chờ' (cần TBP/Admin duyệt), kể cả máy đầu tiên.
 *  - trả token -> client chuyển tới /c/[token] (A2HS đóng token vào icon).
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Body | null;
  const maNv = (body?.maNv || '').trim();
  const pin = (body?.pin || '').trim();
  if (!maNv || !pin) {
    return NextResponse.json({ error: 'Nhập Mã NV và PIN.' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('chamcong_login_attempt', { p_ma_nv: maNv, p_pin: pin });
  if (error) {
    return NextResponse.json({ error: 'Lỗi hệ thống. Thử lại.' }, { status: 500 });
  }
  const r = (Array.isArray(data) && data.length > 0 ? data[0] : null) as LoginRow | null;

  if (r?.locked) {
    const mins = Math.max(1, Math.ceil((r.locked_seconds || 0) / 60));
    return NextResponse.json(
      { error: `Nhập sai PIN quá nhiều lần. Thử lại sau ${mins} phút.`, locked: true },
      { status: 429 },
    );
  }
  if (!r?.ok) {
    return NextResponse.json({ error: 'Sai Mã NV hoặc PIN.' }, { status: 401 });
  }
  // BUỘC đổi PIN lần đầu: chưa bind, chưa trả token.
  if (r.must_change_pin) {
    return NextResponse.json({ status: 'must_change_pin' });
  }

  const emp = { id: r.id, token: r.token, name: r.name };

  // Gắn thiết bị
  const cfg = await getSystemConfig();
  let deviceId = req.cookies.get(DEVICE_COOKIE)?.value || '';
  if (!deviceId) deviceId = globalThis.crypto.randomUUID();
  const ua = (req.headers.get('user-agent') || '').slice(0, 180);

  let status: 'active' | 'pending' | 'rejected' = 'active';

  const { data: mine } = await admin
    .from('chamcong_device_bind')
    .select('id, is_active, approve_status')
    .eq('employee_id', emp.id)
    .eq('device_id', deviceId)
    .maybeSingle();

  if (mine) {
    status = mine.is_active ? 'active' : mine.approve_status === 'Từ chối' ? 'rejected' : 'pending';
  } else {
    const { data: activeBind } = await admin
      .from('chamcong_device_bind')
      .select('id')
      .eq('employee_id', emp.id)
      .eq('is_active', true)
      .maybeSingle();

    if (!activeBind && cfg.enrollAutoApprove) {
      // Chế độ triển khai: máy đầu tiên tự active ngay (rollout nhanh).
      await admin.from('chamcong_device_bind').insert({
        employee_id: emp.id,
        device_id: deviceId,
        device_label: ua,
        is_active: true,
        approve_status: 'Đồng ý',
        approved_by: 'auto',
        approved_at: new Date().toISOString(),
      });
      status = 'active';
    } else {
      // Bình thường: mọi máy mới -> chờ TBP/Admin duyệt (kể cả máy đầu tiên).
      await admin.from('chamcong_device_bind').insert({
        employee_id: emp.id,
        device_id: deviceId,
        device_label: ua,
        is_active: false,
        approve_status: 'Chờ',
      });
      status = 'pending';
    }
  }

  const res = NextResponse.json({ ok: true, token: emp.token, name: emp.name, status });
  res.cookies.set(DEVICE_COOKIE, deviceId, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 60 * 60 * 24 * 365,
    secure: process.env.NODE_ENV === 'production',
  });
  return res;
}

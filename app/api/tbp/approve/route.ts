import { NextResponse, after, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getStaffSession } from '@/lib/auth';
import { sendTelegram, escTelegramHtml } from '@/lib/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Status = 'Đồng ý' | 'Từ chối' | 'Chờ';
const VALID_STATUS = new Set<string>(['Đồng ý', 'Từ chối', 'Chờ']);

interface Body {
  approvals: { employeeId: number; date: string }[];
  status: Status;
  note?: string;
}

const LEAVE_NSCL: Record<string, string> = { phep: 'P', om: 'Ô' };

/**
 * Duyệt / Từ chối / Hủy giải trình (lẻ hoặc hàng loạt — 1 request).
 *  - Chỉ staff (Supabase Auth). TBP chỉ duyệt phòng mình và KHÔNG duyệt tháng đã Ký & Khóa NSCL; admin duyệt mọi phòng.
 *  - Đồng ý: bắt buộc có lý do. Tự chấm NSCL nếu ô trống (Nghỉ phép/Ốm: cả ngày -> P/Ô
 *    theo leave_symbol_mode; nửa buổi -> 5; Khác -> không tự chấm).
 *  - Từ chối: bắt buộc có lý do từ chối (note).
 */
export async function POST(req: NextRequest) {
  const session = await getStaffSession();
  if (!session) return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });

  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body || !Array.isArray(body.approvals) || !body.status) {
    return NextResponse.json({ error: 'Thiếu dữ liệu.' }, { status: 400 });
  }
  const { status } = body;
  if (!VALID_STATUS.has(status)) {
    return NextResponse.json({ error: 'Trạng thái duyệt không hợp lệ.' }, { status: 400 });
  }
  const note = (body.note || '').trim();
  if (status === 'Từ chối' && !note) {
    return NextResponse.json({ error: 'Vui lòng nhập lý do từ chối.' }, { status: 400 });
  }
  const isAdmin = session.role === 'admin';

  const admin = createAdminClient();

  // Công tắc ký hiệu nghỉ.
  let leaveMode = 'merged';
  const { data: cfg } = await admin
    .from('chamcong_system_config')
    .select('value')
    .eq('key', 'leave_symbol_mode')
    .maybeSingle();
  if (cfg?.value === 'split') leaveMode = 'split';

  // Nhân viên liên quan (để kiểm phòng + lấy tên).
  const empIds = [...new Set(body.approvals.map((a) => a.employeeId))];
  const { data: emps } = await admin
    .from('chamcong_employees')
    .select('id, name, department, telegram_chat_id')
    .in('id', empIds);
  type EmpInfo = { id: number; name: string; department: string; telegram_chat_id: number | null };
  const empById = new Map<number, EmpInfo>((emps ?? []).map((e) => [e.id as number, e as EmpInfo]));

  // Tải khóa Ký & Khóa NSCL cho các cặp (tháng, năm) liên quan (chặn TBP sửa tháng đã khóa).
  const lockedKeys = new Set<string>();
  if (!isAdmin) {
    const ymPairs = new Map<string, { nam: number; thang: number }>();
    for (const ap of body.approvals) {
      if (/^\d{4}-\d{2}-\d{2}$/.test(ap.date)) {
        const ym = ap.date.slice(0, 7);
        if (!ymPairs.has(ym)) ymPairs.set(ym, { nam: Number(ym.slice(0, 4)), thang: Number(ym.slice(5, 7)) });
      }
    }
    const lockLists = await Promise.all(
      [...ymPairs.values()].map(({ nam, thang }) =>
        admin.from('chamcong_nscl_lock').select('department, thang, nam').eq('nam', nam).eq('thang', thang),
      ),
    );
    for (const res of lockLists) {
      for (const l of res.data ?? []) {
        lockedKeys.add(`${l.department}_${l.nam}-${String(l.thang).padStart(2, '0')}`);
      }
    }
  }

  const nowIso = new Date().toISOString();
  const results: { employeeId: number; date: string; ok: boolean; error?: string }[] = [];
  const teleQueue: { chatId: number | null; text: string }[] = [];

  for (const ap of body.approvals) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(ap.date)) {
      results.push({ ...ap, ok: false, error: 'Ngày không hợp lệ' });
      continue;
    }
    const emp = empById.get(ap.employeeId);
    if (!emp) {
      results.push({ ...ap, ok: false, error: 'Không tìm thấy nhân viên' });
      continue;
    }
    if (!isAdmin && emp.department !== session.department) {
      results.push({ ...ap, ok: false, error: 'Ngoài phạm vi phòng' });
      continue;
    }
    if (!isAdmin && lockedKeys.has(`${emp.department}_${ap.date.slice(0, 7)}`)) {
      results.push({ ...ap, ok: false, error: 'Tháng này đã Ký & Khóa NSCL' });
      continue;
    }

    const { data: rec } = await admin
      .from('chamcong_attendance_records')
      .select('justification, justification_type, justification_buoi, nscl_score')
      .eq('employee_id', ap.employeeId)
      .eq('date', ap.date)
      .maybeSingle();

    const reason = (rec?.justification || '').replace(/\|+/g, '').trim();
    if (status === 'Đồng ý' && !reason) {
      results.push({ ...ap, ok: false, error: 'Chưa có lý do giải trình' });
      continue;
    }

    const update: Record<string, unknown> = {
      employee_id: ap.employeeId,
      employee_name: emp.name,
      date: ap.date,
      approve_status: status,
      approve_note: status === 'Từ chối' ? note : null,
      approve_time: status === 'Chờ' ? null : nowIso,
      updated_at: nowIso,
    };

    // Tự chấm NSCL khi Đồng ý (chỉ khi ô trống + loại phép/ốm).
    if (status === 'Đồng ý' && !((rec?.nscl_score || '').trim())) {
      const jt = rec?.justification_type || '';
      const jb = rec?.justification_buoi || '';
      if (jt === 'phep' || jt === 'om') {
        update.nscl_score = jb === 'ca_ngay' ? (leaveMode === 'split' ? LEAVE_NSCL[jt] || 'P' : 'P') : '5';
      }
    }

    const { error } = await admin
      .from('chamcong_attendance_records')
      .upsert(update, { onConflict: 'employee_id,date' });
    results.push({ ...ap, ok: !error, error: error?.message });

    // Sự kiện 3: gom tin nhắn báo CBNV để gửi nền (không làm chậm duyệt hàng loạt).
    if (!error && status !== 'Chờ' && emp.telegram_chat_id) {
      const dmy = ap.date.split('-').reverse().join('/');
      teleQueue.push({
        chatId: emp.telegram_chat_id,
        text:
          `${status === 'Đồng ý' ? '✅' : '❌'} Giải trình ngày ${dmy} của bạn đã được <b>${status}</b>` +
          (status === 'Từ chối' && note ? `:\n<i>${escTelegramHtml(note)}</i>` : ''),
      });
    }
  }

  if (teleQueue.length > 0) {
    after(async () => {
      await Promise.all(teleQueue.map((m) => sendTelegram(m.chatId, m.text)));
    });
  }

  const okCount = results.filter((r) => r.ok).length;
  return NextResponse.json({ ok: true, okCount, total: results.length, results });
}

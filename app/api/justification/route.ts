import { NextResponse, after, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { vnNow } from '@/lib/attendance';
import { sendTelegramMany, escTelegramHtml } from '@/lib/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const TYPE_LABEL: Record<string, string> = { phep: 'Nghỉ phép', om: 'Nghỉ ốm', khac: 'Khác' };
const BUOI_LABEL: Record<string, string> = { ca_ngay: 'cả ngày', sang: 'buổi sáng', chieu: 'buổi chiều' };

interface Body {
  token: string;
  date: string; // YYYY-MM-DD
  type: 'phep' | 'om' | 'khac';
  buoi?: 'ca_ngay' | 'sang' | 'chieu';
  content?: string;
}

/**
 * Gửi giải trình (CBNV). Server ghi qua service role vào attendance_records.
 *  - Validate định dạng ngày (<= hôm nay, không phải T7/CN/lễ, tháng chưa Ký & Khóa NSCL), loại, buổi.
 *  - Nghỉ phép/Ốm -> lý do tự sinh "<Loại> (<buổi>)"; Khác -> nội dung tự nhập (bắt buộc).
 *  - Upsert (employee_id, date): record ảo chưa có -> tạo mới (grades mặc định 'D,D,D,D').
 *  - approve_status='Chờ', auto_downtime=false (bảo vệ giải trình CBNV tự sửa khi gỡ ngày sự cố).
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body || !body.token || !body.date || !body.type) {
    return NextResponse.json({ error: 'Thiếu dữ liệu giải trình.' }, { status: 400 });
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
    return NextResponse.json({ error: 'Ngày không hợp lệ.' }, { status: 400 });
  }
  const type = body.type;
  if (!Object.prototype.hasOwnProperty.call(TYPE_LABEL, type)) {
    return NextResponse.json({ error: 'Loại giải trình không hợp lệ.' }, { status: 400 });
  }
  const buoi = body.buoi || 'ca_ngay';
  if (!Object.prototype.hasOwnProperty.call(BUOI_LABEL, buoi)) {
    return NextResponse.json({ error: 'Buổi giải trình không hợp lệ.' }, { status: 400 });
  }
  const content = (body.content || '').trim();
  if (type === 'khac' && !content) {
    return NextResponse.json({ error: 'Vui lòng nhập nội dung giải trình.' }, { status: 400 });
  }
  // Không giải trình cho ngày tương lai hoặc T7/CN.
  if (body.date > vnNow().dateStr) {
    return NextResponse.json({ error: 'Không thể giải trình cho ngày tương lai.' }, { status: 400 });
  }
  const [y, m, d] = body.date.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (dow === 0 || dow === 6) {
    return NextResponse.json({ error: 'Không cần giải trình ngày cuối tuần.' }, { status: 400 });
  }

  const reason = type === 'khac' ? content : `${TYPE_LABEL[type]} (${BUOI_LABEL[buoi]})`;

  const admin = createAdminClient();

  const { data: emp } = await admin
    .from('chamcong_employees')
    .select('id, name, status, department, ngay_vao_lam')
    .eq('token', body.token)
    .maybeSingle();
  if (!emp || emp.status !== 'Đang làm việc') {
    return NextResponse.json({ error: 'Token không hợp lệ.' }, { status: 401 });
  }
  if (emp.ngay_vao_lam && body.date < (emp.ngay_vao_lam as string)) {
    return NextResponse.json({ error: 'Ngày này trước ngày vào làm.' }, { status: 400 });
  }

  // Kiểm song song: ngày lễ + khóa Ký & Khóa NSCL của phòng + trạng thái duyệt hiện tại.
  const [holRes, lockRes, recRes] = await Promise.all([
    admin.from('chamcong_holidays').select('date').eq('date', body.date).maybeSingle(),
    admin
      .from('chamcong_nscl_lock')
      .select('id')
      .eq('department', emp.department)
      .eq('nam', y)
      .eq('thang', m)
      .maybeSingle(),
    admin
      .from('chamcong_attendance_records')
      .select('approve_status')
      .eq('employee_id', emp.id)
      .eq('date', body.date)
      .maybeSingle(),
  ]);
  if (holRes.data) {
    return NextResponse.json({ error: 'Ngày nghỉ lễ không cần giải trình.' }, { status: 400 });
  }
  if (lockRes.data) {
    return NextResponse.json({ error: 'Bảng điểm tháng này đã Ký & Khóa, không sửa giải trình được.' }, { status: 409 });
  }
  if (recRes.data && recRes.data.approve_status === 'Đồng ý') {
    return NextResponse.json({ error: 'Ngày này đã được duyệt, không sửa được.' }, { status: 409 });
  }

  // Upsert — bỏ qua 'grades' để không ghi đè điểm đã có (record mới dùng default 'D,D,D,D').
  // Đặt auto_downtime=false để nếu CBNV chủ động sửa dòng "App lỗi", Admin gỡ ngày sự cố sẽ không xóa nhầm.
  const { error } = await admin.from('chamcong_attendance_records').upsert(
    {
      employee_id: emp.id,
      employee_name: emp.name,
      date: body.date,
      justification: reason,
      justification_type: type,
      justification_buoi: buoi,
      approve_status: 'Chờ',
      auto_downtime: false,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'employee_id,date' },
  );
  if (error) {
    return NextResponse.json({ error: 'Lỗi lưu giải trình: ' + error.message }, { status: 500 });
  }

  // Sự kiện 2: báo TBP phòng có giải trình mới chạy nền (không làm chậm phản hồi CBNV).
  const dmy = body.date.split('-').reverse().join('/');
  const empName = emp.name as string;
  const empDept = emp.department as string;
  after(async () => {
    const { data: tbps } = await admin
      .from('chamcong_employees')
      .select('telegram_chat_id')
      .eq('role', 'TBP')
      .eq('department', empDept)
      .eq('status', 'Đang làm việc');
    await sendTelegramMany(
      (tbps ?? []).map((t) => t.telegram_chat_id),
      `📝 <b>${escTelegramHtml(empName)}</b> (${escTelegramHtml(empDept)}) gửi giải trình ngày ${dmy}:\n<i>${escTelegramHtml(reason)}</i>`,
    );
  });

  return NextResponse.json({ ok: true, reason, approve: 'Chờ' });
}

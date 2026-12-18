import 'server-only';
import { createAdminClient } from '@/lib/supabase/admin';
import { vnNow } from '@/lib/attendance';

// "Ngày sự cố hệ thống": tự điền giải trình loại "Khác" = "App lỗi" (approve_status='Chờ')
// cho CBNV CHƯA chấm ngày đó. Mọi luồng đọc sẵn có (month/giaitrinh/salary-server/approve)
// tự xử lý đúng vì đây là 1 giải trình 'khac' bình thường. Dấu auto_downtime để gỡ an toàn.
//
// Thứ tự ưu tiên (KHÔNG đạp dữ liệu khác): bỏ qua cuối tuần/ngày lễ, bỏ NV miễn chấm công,
// bỏ ngày trước ngay_vao_lam, bỏ NV đã có record (đã chấm/đã giải trình) hoặc đang có nghỉ phép.

export const DOWNTIME_REASON = 'App lỗi';

/** Chỉ áp cho NGÀY ĐÃ XẢY RA (<= hôm nay). Trả số dòng đã tạo. */
export async function applyDowntime(date: string): Promise<number> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return 0;
  if (date > vnNow().dateStr) return 0; // ngày tương lai: chưa có nghĩa vụ -> chưa áp

  // Cuối tuần -> không có nghĩa vụ chấm.
  const [y, m, d] = date.split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (dow === 0 || dow === 6) return 0;

  const admin = createAdminClient();

  // Ngày lễ -> bỏ qua.
  const { data: hol } = await admin
    .from('chamcong_holidays')
    .select('date')
    .eq('date', date)
    .maybeSingle();
  if (hol) return 0;

  // NV đang làm việc, KHÔNG miễn chấm công.
  const { data: empData } = await admin
    .from('chamcong_employees')
    .select('id, name, ngay_vao_lam')
    .eq('status', 'Đang làm việc')
    .or('mien_cham_cong.is.null,mien_cham_cong.eq.false');
  const employees = (empData ?? []).filter((e) => !(e.ngay_vao_lam && date < (e.ngay_vao_lam as string)));
  if (employees.length === 0) return 0;
  const empIds = employees.map((e) => e.id as number);

  // Bỏ NV đã có record (đã chấm/đã giải trình) + NV có nghỉ phép đồng bộ ngày đó.
  const [recRes, leaveRes] = await Promise.all([
    admin.from('chamcong_attendance_records').select('employee_id').eq('date', date).in('employee_id', empIds),
    admin.from('chamcong_nghi_phep_dong_bo').select('employee_id').eq('ngay', date).in('employee_id', empIds),
  ]);
  const hasRecord = new Set<number>((recRes.data ?? []).map((r) => r.employee_id as number));
  const hasLeave = new Set<number>((leaveRes.data ?? []).map((l) => l.employee_id as number));

  const nowIso = new Date().toISOString();
  const rows = employees
    .filter((e) => !hasRecord.has(e.id as number) && !hasLeave.has(e.id as number))
    .map((e) => ({
      employee_id: e.id as number,
      employee_name: e.name as string,
      date,
      justification: DOWNTIME_REASON,
      justification_type: 'khac',
      justification_buoi: 'ca_ngay',
      approve_status: 'Chờ',
      auto_downtime: true,
      updated_at: nowIso,
    }));
  if (rows.length === 0) return 0;

  // Dùng upsert ignoreDuplicates chống lỗi cả batch nếu có NV vừa chấm công trong lúc Admin bấm lưu.
  const { error } = await admin
    .from('chamcong_attendance_records')
    .upsert(rows, { onConflict: 'employee_id,date', ignoreDuplicates: true });
  if (error) throw new Error(error.message);
  return rows.length;
}

/** Gỡ ngày sự cố: chỉ xóa dòng auto CHƯA ai đụng (approve 'Chờ'); ngày TBP đã chốt giữ lại. */
export async function removeDowntime(date: string): Promise<void> {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
  const admin = createAdminClient();
  const { error } = await admin
    .from('chamcong_attendance_records')
    .delete()
    .eq('date', date)
    .eq('auto_downtime', true)
    .eq('approve_status', 'Chờ');
  if (error) throw new Error(error.message);
}

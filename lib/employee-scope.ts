import 'server-only';
import type { createAdminClient } from '@/lib/supabase/admin';

type Admin = ReturnType<typeof createAdminClient>;

export interface MonthEmployee {
  id: number;
  name: string;
  department: string;
  role: string | null;
  loai_ca: string | null;
  status: string;
  ngay_vao_lam: string | null;
  ngay_nghi_viec: string | null;
  mien_cham_cong: boolean | null;
}

/**
 * Tải danh sách nhân viên cần hiển thị trong 1 tháng [start..end]:
 *  - Mọi NV đang làm việc.
 *  - NV "Đã nghỉ việc" NẾU: ngay_nghi_viec >= start (còn làm trong tháng) HOẶC có phát sinh
 *    bản ghi chấm công / nghỉ phép trong tháng (tránh mất dữ liệu khi chốt công/xuất Excel).
 * An toàn chịu lỗi nếu DB chưa chạy migration 0020 (fallback không đọc cột ngay_nghi_viec).
 */
export async function fetchEmployeesForMonth(
  admin: Admin,
  start: string,
  end: string,
  visibleDepts: string[] | null,
  excludeExempt = false,
): Promise<MonthEmployee[]> {
  let hasResignCol = true;
  let q = admin
    .from('chamcong_employees')
    .select('id, name, department, role, loai_ca, status, ngay_vao_lam, ngay_nghi_viec, mien_cham_cong');
  if (visibleDepts) q = q.in('department', visibleDepts);
  if (excludeExempt) q = q.not('mien_cham_cong', 'is', true);

  let res = await q;
  if (res.error) {
    // Fallback an toàn trước khi chạy migration 0020 (chưa có cột ngay_nghi_viec).
    hasResignCol = false;
    let q2 = admin
      .from('chamcong_employees')
      .select('id, name, department, role, loai_ca, status, ngay_vao_lam, mien_cham_cong');
    if (visibleDepts) q2 = q2.in('department', visibleDepts);
    if (excludeExempt) q2 = q2.not('mien_cham_cong', 'is', true);
    res = (await q2) as unknown as typeof res;
  }

  const all = ((res.data ?? []) as Partial<MonthEmployee>[]).map((e) => ({
    id: e.id as number,
    name: (e.name as string) || '',
    department: (e.department as string) || '',
    role: (e.role as string | null) ?? null,
    loai_ca: (e.loai_ca as string | null) ?? null,
    status: (e.status as string) || 'Đang làm việc',
    ngay_vao_lam: (e.ngay_vao_lam as string | null) ?? null,
    ngay_nghi_viec: hasResignCol ? ((e.ngay_nghi_viec as string | null) ?? null) : null,
    mien_cham_cong: e.mien_cham_cong ?? false,
  }));

  const active: MonthEmployee[] = [];
  const resignedCandidates: MonthEmployee[] = [];
  const resignedNeedCheck: number[] = [];

  for (const e of all) {
    if (e.status === 'Đang làm việc') {
      active.push(e);
      continue;
    }
    // NV đã nghỉ việc có khai ngay_nghi_viec: chỉ tính nếu nghỉ sau ngày đầu tháng (start).
    if (e.ngay_nghi_viec) {
      if (e.ngay_nghi_viec > start) resignedCandidates.push(e);
      // nếu ngay_nghi_viec <= start -> đã nghỉ trước tháng này, bỏ qua
    } else {
      // Chưa khai ngay_nghi_viec -> giữ lại nếu có dữ liệu chấm công/nghỉ phép trong tháng.
      resignedNeedCheck.push(e.id);
    }
  }

  if (resignedNeedCheck.length > 0) {
    const [recRes, leaveRes] = await Promise.all([
      admin
        .from('chamcong_attendance_records')
        .select('employee_id, date')
        .in('employee_id', resignedNeedCheck)
        .gte('date', start)
        .lte('date', end),
      admin
        .from('chamcong_nghi_phep_dong_bo')
        .select('employee_id, ngay')
        .in('employee_id', resignedNeedCheck)
        .gte('ngay', start)
        .lte('ngay', end),
    ]);
    // Với NV đã nghỉ chưa khai ngay_nghi_viec: ước lượng mốc cắt = ngày sau bản ghi cuối trong tháng
    // để không sinh ô ảo D,D,D,D chặn Ký & Khóa.
    const lastDateByEmp = new Map<number, string>();
    for (const r of recRes.data ?? []) {
      const id = r.employee_id as number;
      const dt = r.date as string;
      const cur = lastDateByEmp.get(id);
      if (!cur || dt > cur) lastDateByEmp.set(id, dt);
    }
    for (const l of leaveRes.data ?? []) {
      const id = l.employee_id as number;
      const dt = l.ngay as string;
      const cur = lastDateByEmp.get(id);
      if (!cur || dt > cur) lastDateByEmp.set(id, dt);
    }
    for (const e of all) {
      const lastDt = lastDateByEmp.get(e.id);
      if (lastDt) {
        // Ngày nghỉ việc ảo = ngày kế tiếp của ngày cuối có dữ liệu (so với điều kiện ymd >= ngay_nghi_viec).
        const [y, m, d] = lastDt.split('-').map(Number);
        const nextDt = new Date(Date.UTC(y, m - 1, d + 1)).toISOString().slice(0, 10);
        resignedCandidates.push({ ...e, ngay_nghi_viec: nextDt });
      }
    }
  }

  return [...active, ...resignedCandidates];
}

/** true nếu ngày ymd rơi vào thời gian nhân viên ĐÃ NGHỈ VIỆC (từ ngay_nghi_viec trở đi). */
export function isAfterResign(emp: { ngay_nghi_viec: string | null }, ymd: string): boolean {
  return !!emp.ngay_nghi_viec && ymd >= emp.ngay_nghi_viec;
}

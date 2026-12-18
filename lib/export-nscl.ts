import { createAdminClient } from '@/lib/supabase/admin';
import { fetchEmployeesForMonth, isAfterResign } from '@/lib/employee-scope';

// Tính dữ liệu Xuất Excel bảng công TOÀN CÔNG TY (port exportNsclExcel app cũ).
// GIỮ Y NGUYÊN công thức:
//   - Ngày công chuẩn  = số ngày thường (trừ T7/CN) từ ngày vào làm đến hết tháng (lễ vẫn tính chuẩn).
//   - Ngày lễ/tết -> cột "Nghỉ lễ tết".
//   - nscl_score (ưu tiên) hoặc overlay nghỉ phép đồng bộ (P/Ô/5 nếu ô trống):
//     P -> Nghỉ phép +1 ; Ô/N -> gộp cột Tổng ; số >5 -> thực tế +1 ; số <=5 -> thực tế +0.5 & phép +0.5.
//   - Cột Tổng = phép + lễ tết + ốm/chế độ (N gõ tay).
// Bắt buộc mọi phòng đã Ký & Khóa mới cho xuất.

const pad = (n: number) => String(n).padStart(2, '0');
const LEAVE_NSCL: Record<string, string> = { phep: 'P', om: 'Ô', viec_rieng: 'P' };

export interface ExportResult {
  unsigned?: string[]; // phòng chưa Ký & Khóa -> chặn xuất
  aoa?: (string | number)[][];
  cols?: { wch: number }[];
  count?: number;
}

export async function buildExportAoa(year: number, month: number): Promise<ExportResult> {
  const admin = createAdminClient();
  const start = `${year}-${pad(month)}-01`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const end = `${year}-${pad(month)}-${pad(daysInMonth)}`;

  const emps = await fetchEmployeesForMonth(admin, start, end, null);
  if (emps.length === 0) return { aoa: [], cols: [], count: 0 };

  const empIds = emps.map((e) => e.id);
  const [recRes, holRes, leaveRes, lockRes, modeRes] = await Promise.all([
    admin
      .from('chamcong_attendance_records')
      .select('employee_id, date, nscl_score')
      .in('employee_id', empIds)
      .gte('date', start)
      .lte('date', end),
    admin.from('chamcong_holidays').select('date').gte('date', start).lte('date', end),
    admin
      .from('chamcong_nghi_phep_dong_bo')
      .select('employee_id, ngay, buoi, loai')
      .in('employee_id', empIds)
      .gte('ngay', start)
      .lte('ngay', end),
    admin.from('chamcong_nscl_lock').select('department').eq('thang', month).eq('nam', year),
    admin.from('chamcong_system_config').select('value').eq('key', 'leave_symbol_mode').maybeSingle(),
  ]);

  const scoreMap = new Map<string, string>(
    (recRes.data ?? []).map((r) => [`${r.employee_id}_${r.date}`, (r.nscl_score as string) || '']),
  );
  const holidays = new Set<string>((holRes.data ?? []).map((h) => h.date as string));
  const leaveMap = new Map<string, { buoi: string; loai: string }>(
    ((leaveRes.data ?? []) as { employee_id: number; ngay: string; buoi: string; loai: string }[]).map((l) => [
      `${l.employee_id}_${l.ngay}`,
      { buoi: l.buoi, loai: l.loai },
    ]),
  );
  const lockedDepts = new Set<string>((lockRes.data ?? []).map((l) => l.department as string));
  const leaveMode = modeRes.data?.value === 'split' ? 'split' : 'merged';

  // Chặn nếu còn phòng chưa Ký & Khóa
  const depts = [...new Set(emps.map((e) => e.department).filter(Boolean))];
  const unsigned = depts.filter((d) => !lockedDepts.has(d)).sort((a, b) => a.localeCompare(b, 'vi'));
  if (unsigned.length > 0) return { unsigned };

  emps.sort(
    (a, b) => (a.department || '').localeCompare(b.department || '', 'vi') || (a.name || '').localeCompare(b.name || '', 'vi'),
  );

  const aoa: (string | number)[][] = [
    ['Họ tên', 'Phòng ban', 'Ngày công chuẩn', 'Ngày công thực tế', 'Nghỉ phép', 'Nghỉ lễ tết', 'Ngày nghỉ phép/Lễ tết/Chế độ'],
  ];
  const r1 = (v: number) => Math.round(v * 10) / 10;

  for (const emp of emps) {
    let chuan = 0;
    let thucTe = 0;
    let nghiPhep = 0;
    let nghiLe = 0;
    let nghiKhac = 0;

    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${year}-${pad(month)}-${pad(d)}`;
      const dow = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      if (emp.ngay_vao_lam && ymd < emp.ngay_vao_lam) continue;

      chuan++;
      // Đã nghỉ việc từ ngay_nghi_viec trở đi: vẫn giữ ngày công chuẩn tháng để chia lương, không tính công/lễ.
      if (isAfterResign(emp, ymd)) continue;

      if (holidays.has(ymd)) {
        nghiLe++;
        continue;
      }

      let val = (scoreMap.get(`${emp.id}_${ymd}`) || '').trim();
      const up = val.toUpperCase();
      if (up === 'P') val = 'P';
      else if (up === 'Ô' || up === 'O') val = 'Ô';
      else if (up === 'N') val = 'N';

      // Overlay nghỉ phép đồng bộ (khớp lib/nscl.ts): ô trống + có đơn nghỉ đồng bộ -> P/Ô/5.
      const leave = leaveMap.get(`${emp.id}_${ymd}`);
      if (!val && leave) {
        val = leave.buoi === 'ca_ngay' ? (leaveMode === 'split' ? LEAVE_NSCL[leave.loai] || 'P' : 'P') : '5';
      }

      if (val === 'P') {
        nghiPhep += 1;
        continue;
      }
      if (val === 'Ô' || val === 'N') {
        nghiKhac += 1;
        continue;
      }
      const num = parseFloat(val);
      if (!isNaN(num)) {
        if (num > 5) thucTe += 1;
        else {
          thucTe += 0.5;
          nghiPhep += 0.5;
        }
      }
    }

    aoa.push([
      emp.name,
      emp.department || '',
      chuan,
      r1(thucTe),
      r1(nghiPhep),
      r1(nghiLe),
      r1(nghiPhep + nghiLe + nghiKhac),
    ]);
  }

  const cols = [{ wch: 26 }, { wch: 20 }, { wch: 16 }, { wch: 18 }, { wch: 12 }, { wch: 12 }, { wch: 30 }];
  return { aoa, cols, count: aoa.length - 1 };
}

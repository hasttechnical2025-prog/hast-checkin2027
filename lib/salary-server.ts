import 'server-only';
import type { createAdminClient } from '@/lib/supabase/admin';
import { vnNow } from '@/lib/attendance';
import type { SalaryInputs } from '@/lib/salary';

// Tính số liệu công/điểm cho "Lương dự tính" của 1 NV/tháng (tới hôm nay).
// Ưu tiên nscl_score (TBP đã chấm); chưa chấm -> ƯỚC TÍNH 10 điểm/ngày công (nửa ngày 5).
// Gồm ngày lễ vào "nghiPhepLe" (được trả lương) — vì vậy phải tính ở server (có bảng holidays).

type Admin = ReturnType<typeof createAdminClient>;
const pad = (n: number) => String(n).padStart(2, '0');

function normNscl(raw: string | null): string {
  const v = (raw || '').trim();
  if (!v) return '';
  const up = v.toUpperCase();
  if (up === 'P') return 'P';
  if (up === 'Ô' || up === 'O') return 'Ô';
  if (up === 'N') return 'N';
  return v;
}

export interface SalaryRecLite {
  date: string;
  nscl_score?: string | null;
  nscl_adjust?: number | null;
  grades?: string | null;
  justification_type?: string | null;
  justification_buoi?: string | null;
  approve_status?: string | null;
}

/**
 * Hàm thuần tính SalaryInputs từ dữ liệu đã query sẵn (dùng chung cho buildMonthData
 * ở lib/month.ts để tránh truy vấn lặp 3 bảng 2 lần).
 */
export function computeSalaryInputsFromData(
  records: SalaryRecLite[],
  holidays: Set<string>,
  leaveMap: Map<string, string>,
  ngayVaoLam: string | null,
  year: number,
  month: number,
): SalaryInputs {
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const today = vnNow().dateStr;

  interface RecLite {
    score: string | null;
    adjust: number | null;
    grades: string | null;
    jtype: string | null;
    jbuoi: string | null;
    approve: string | null;
  }
  const recMap = new Map<string, RecLite>(
    records.map((r) => [
      r.date,
      {
        score: r.nscl_score ?? null,
        adjust: r.nscl_adjust ?? null,
        grades: r.grades ?? null,
        jtype: r.justification_type ?? null,
        jbuoi: r.justification_buoi ?? null,
        approve: r.approve_status ?? null,
      },
    ]),
  );

  let congChuan = 0;
  let congThucTe = 0;
  let nghiPhepLe = 0;
  let diem = 0;
  let elapsedWorkdays = 0;

  for (let d = 1; d <= daysInMonth; d++) {
    const ymd = `${year}-${pad(month)}-${pad(d)}`;
    const dow = new Date(Date.UTC(year, month - 1, d)).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    if (ngayVaoLam && ymd < ngayVaoLam) continue;
    congChuan++;
    if (ymd > today) continue; // ngày tương lai: đã tính công chuẩn, chưa tích lũy
    elapsedWorkdays++;
    if (holidays.has(ymd)) {
      nghiPhepLe += 1;
      continue;
    }
    const rec = recMap.get(ymd) ?? null;
    const buoi = leaveMap.get(ymd); // nghỉ phép ĐỒNG BỘ từ Sổ Công Tác
    const score = normNscl(rec?.score ?? null);
    const num = Number(score);
    const hasNum = score !== '' && Number.isFinite(num);

    // Nghỉ CẢ NGÀY (đồng bộ phép/ốm) hoặc TBP chấm P/Ô/N -> lương ngày nghỉ, 0 điểm.
    if (buoi === 'ca_ngay' || score === 'P' || score === 'Ô' || score === 'N') {
      nghiPhepLe += 1;
      continue;
    }
    // TBP đã chấm điểm số -> dùng ĐIỂM THẬT (nguồn chân lý khi đã chấm).
    // Khớp lib/nscl.ts: chỉ điểm 5 mới tính nửa ngày phép (chấm 0..4 không cộng phép hưởng lương).
    if (hasNum) {
      congThucTe += num > 5 ? 1 : 0.5;
      diem += num;
      if (num === 5) nghiPhepLe += 0.5;
      continue;
    }
    // Nghỉ NỬA ngày (phép/ốm đồng bộ) -> nửa ngày nghỉ + 5 điểm nửa còn lại.
    if (buoi === 'sang' || buoi === 'chieu') {
      nghiPhepLe += 0.5;
      congThucTe += 0.5;
      diem += 5;
      continue;
    }

    // Chưa chấm điểm + không đồng bộ nghỉ -> xét grades + GIẢI TRÌNH của CBNV.
    // (Mục tiêu: nhắc CBNV giải trình sớm — B/D chưa giải trình thì tạm 0 điểm.)
    const grades = (rec?.grades || '').split(',').map((g) => g.trim().toUpperCase());
    const isAAAA = grades.length === 4 && grades.every((g) => g === 'A');
    if (isAAAA) {
      congThucTe += 1;
      diem += 10; // đủ công A cả 4 ca -> 10, khỏi cần giải trình
      continue;
    }
    // Ngày có B/D: chỉ được điểm khi ĐÃ giải trình (chưa cần TBP duyệt; trừ khi bị Từ chối).
    const jtype = (rec?.jtype || '').trim();
    const hasJustif = jtype !== '' && rec?.approve !== 'Từ chối';
    if (hasJustif) {
      const isLeave = jtype === 'phep' || jtype === 'om';
      if (isLeave && (rec?.jbuoi === 'sang' || rec?.jbuoi === 'chieu')) {
        nghiPhepLe += 0.5; // phép/ốm nửa buổi -> 5 điểm nửa còn lại
        congThucTe += 0.5;
        diem += 5;
      } else if (isLeave) {
        nghiPhepLe += 1; // phép/ốm cả ngày -> lương ngày nghỉ, 0 điểm
      } else {
        congThucTe += 1; // giải trình lý do khác (đi làm/được chấp nhận) -> 10
        diem += 10;
      }
      continue;
    }
    // B/D CHƯA giải trình (hoặc bị TỪ CHỐI) -> tạm 0 điểm NSCL.
    // Vẫn tính ngày công (giữ lương cơ bản/vị trí như cũ) — chỉ điểm NSCL = 0.
    congThucTe += 1;
  }

  // Cộng điểm điều chỉnh tháng (+/- lưu ở ngày-01, khớp lib/nscl.ts).
  const adjRec = recMap.get(`${year}-${pad(month)}-01`);
  if (adjRec?.adjust != null && Number.isFinite(Number(adjRec.adjust))) {
    diem = Math.max(0, diem + Number(adjRec.adjust));
  }

  return { congChuan, congThucTe, nghiPhepLe, diem, elapsedWorkdays };
}

export async function buildSalaryInputs(
  admin: Admin,
  empId: number,
  ngayVaoLam: string | null,
  year: number,
  month: number,
): Promise<SalaryInputs> {
  const start = `${year}-${pad(month)}-01`;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const end = `${year}-${pad(month)}-${pad(daysInMonth)}`;

  const [recRes, holRes, leaveRes] = await Promise.all([
    admin
      .from('chamcong_attendance_records')
      .select('date, nscl_score, nscl_adjust, grades, justification_type, justification_buoi, approve_status')
      .eq('employee_id', empId)
      .gte('date', start)
      .lte('date', end),
    admin.from('chamcong_holidays').select('date').gte('date', start).lte('date', end),
    admin.from('chamcong_nghi_phep_dong_bo').select('ngay, buoi').eq('employee_id', empId).gte('ngay', start).lte('ngay', end),
  ]);

  const holidays = new Set<string>((holRes.data ?? []).map((h) => h.date as string));
  const leaveMap = new Map<string, string>((leaveRes.data ?? []).map((l) => [l.ngay as string, l.buoi as string]));
  return computeSalaryInputsFromData(
    (recRes.data ?? []) as SalaryRecLite[],
    holidays,
    leaveMap,
    ngayVaoLam,
    year,
    month,
  );
}

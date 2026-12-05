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
  const today = vnNow().dateStr;

  const [recRes, holRes, leaveRes] = await Promise.all([
    admin
      .from('chamcong_attendance_records')
      .select('date, grades, nscl_score')
      .eq('employee_id', empId)
      .gte('date', start)
      .lte('date', end),
    admin.from('chamcong_holidays').select('date').gte('date', start).lte('date', end),
    admin.from('chamcong_nghi_phep_dong_bo').select('ngay, buoi').eq('employee_id', empId).gte('ngay', start).lte('ngay', end),
  ]);

  const recMap = new Map<string, { grades: string | null; nscl_score: string | null }>(
    (recRes.data ?? []).map((r) => [r.date as string, { grades: r.grades as string | null, nscl_score: r.nscl_score as string | null }]),
  );
  const holidays = new Set<string>((holRes.data ?? []).map((h) => h.date as string));
  const leaveMap = new Map<string, string>((leaveRes.data ?? []).map((l) => [l.ngay as string, l.buoi as string]));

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
    const buoi = leaveMap.get(ymd);
    const rec = recMap.get(ymd);
    const score = normNscl(rec?.nscl_score ?? null);
    const grades = (rec?.grades || 'D,D,D,D').split(',').map((g) => g.trim());
    const worked = grades.some((g) => g === 'A' || g === 'B');
    const num = Number(score);
    const hasNum = score !== '' && Number.isFinite(num);

    if (buoi === 'ca_ngay') {
      nghiPhepLe += 1;
      continue;
    }
    if (score === 'P' || score === 'Ô' || score === 'N') {
      nghiPhepLe += 1;
      continue;
    }
    if (buoi === 'sang' || buoi === 'chieu') {
      // nửa ngày nghỉ phép; nửa còn lại nếu có làm thì tính
      nghiPhepLe += 0.5;
      if (hasNum) {
        congThucTe += 0.5;
        diem += num;
      } else if (worked) {
        congThucTe += 0.5;
        diem += 5;
      }
      continue;
    }
    if (hasNum) {
      congThucTe += num > 5 ? 1 : 0.5;
      diem += num;
      if (num <= 5) nghiPhepLe += 0.5;
    } else if (worked) {
      congThucTe += 1;
      diem += 10; // ước tính 10 điểm/ngày công khi TBP chưa chấm
    }
    // else: vắng (không công, không điểm)
  }

  return { congChuan, congThucTe, nghiPhepLe, diem, elapsedWorkdays };
}

import { unstable_cache } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { DEFAULT_LUNCH_EXEMPT, DEFAULT_SELF_DEDUCTION, DEFAULT_DEPENDENT_DEDUCTION } from '@/lib/salary';

export interface OfficeConfig {
  name: string;
  lat: number;
  lng: number;
  radius: number; // mét
}

export interface SystemConfig {
  office: OfficeConfig;
  maxDistance: number; // mét; 0 = không giới hạn
  allowHoliday: boolean;
  allowMultiple: boolean;
  requireMobile: boolean;
  enrollAutoApprove: boolean; // "Chế độ triển khai": tự duyệt thiết bị mới (rollout) — ĐÃ tính hết hạn
  enrollAutoApproveUntil: number | null; // mốc tự tắt (ms) hoặc null
  gpsExpireMs: number;
  companyName: string;
  companyAddress: string;
  salaryEstimateEnabled: boolean;  // công tắc "Lương dự tính" (CBNV)
  historyMinMonth: string | null;  // mốc SÀN "YYYY-MM" khóa lịch sử CBNV/TBP (go-live); null = không giới hạn
  viewCutoffDay: number;           // ngày cutoff "tháng mặc định": mở màn ngày <= day -> tháng trước; >= day+1 -> tháng này (1–28, mặc định 10)
  taxLunchExempt: number;          // miễn thuế ăn trưa/tháng
  taxSelfDeduction: number;        // giảm trừ bản thân
  taxDependentDeduction: number;   // giảm trừ / người phụ thuộc
}

/** Đọc cấu hình hệ thống từ chamcong_system_config (server, service role). */
export async function getSystemConfig(): Promise<SystemConfig> {
  const admin = createAdminClient();
  const { data } = await admin.from('chamcong_system_config').select('key, value');
  const m = new Map<string, string>((data ?? []).map((r) => [r.key, r.value]));
  const num = (k: string, d: number) => {
    const v = Number(m.get(k));
    return Number.isFinite(v) ? v : d;
  };
  // "Chế độ triển khai" TỰ HẾT HẠN: chỉ hiệu lực khi value='true' VÀ còn trong hạn (enroll_auto_approve_until).
  const enrollUntilMs = Date.parse(m.get('enroll_auto_approve_until') || '');
  const enrollUntil = Number.isFinite(enrollUntilMs) ? enrollUntilMs : null;
  const enrollOn = m.get('enroll_auto_approve') === 'true' && enrollUntil !== null && enrollUntil > Date.now();
  return {
    office: {
      name: m.get('office_name') || 'Văn phòng',
      lat: num('office_lat', 0),
      lng: num('office_lng', 0),
      radius: num('office_radius', 200),
    },
    maxDistance: num('max_distance', 15000),
    allowHoliday: m.get('allow_holiday') === 'true',
    allowMultiple: m.get('allow_multiple') === 'true',
    requireMobile: m.get('require_mobile') === 'true',
    enrollAutoApprove: enrollOn,
    enrollAutoApproveUntil: enrollUntil,
    gpsExpireMs: num('gps_expire_ms', 60000),
    companyName: m.get('company_name') || 'Chấm Công',
    companyAddress: m.get('company_address') || '',
    salaryEstimateEnabled: m.get('salary_estimate_enabled') === 'true',
    historyMinMonth: /^\d{4}-\d{2}$/.test(m.get('history_min_month') || '')
      ? (m.get('history_min_month') as string)
      : null,
    viewCutoffDay: (() => {
      // Rỗng/sai định dạng/<1 = mặc định 10 (lưu ý: Number('')=0 nên không dùng được `num`). Trần 28 chống gõ nhầm.
      const v = Number(m.get('view_cutoff_day'));
      return Number.isFinite(v) && v >= 1 ? Math.min(28, Math.round(v)) : 10;
    })(),
    taxLunchExempt: num('tax_lunch_exempt', DEFAULT_LUNCH_EXEMPT), // NĐ 253/2026/NĐ-CP (từ 1/7/2026)
    taxSelfDeduction: num('tax_self_deduction', DEFAULT_SELF_DEDUCTION), // NQ 110/2025/UBTVQH15 (từ 1/1/2026)
    taxDependentDeduction: num('tax_dependent_deduction', DEFAULT_DEPENDENT_DEDUCTION), // NQ 110/2025/UBTVQH15
  };
}

/**
 * Danh sách phòng (department) của NV đang làm việc — cho bộ chọn phòng ở header TBP
 * (vai Xem toàn công ty / Admin). Ít đổi nên CACHE; thêm/sửa NV -> trễ tối đa ~5 phút.
 */
export const getDepartments = unstable_cache(
  async (): Promise<string[]> => {
    const admin = createAdminClient();
    const { data } = await admin
      .from('chamcong_employees')
      .select('department')
      .eq('status', 'Đang làm việc');
    const set = new Set<string>();
    (data ?? []).forEach((r) => {
      const d = (r.department as string | null) || '';
      if (d) set.add(d);
    });
    return [...set].sort((a, b) => a.localeCompare(b, 'vi'));
  },
  ['cc-departments'],
  { revalidate: 300, tags: ['cc-config'] },
);

export interface GuideItem {
  id: string;
  title: string;
  content: string;
}

/**
 * Nội dung hướng dẫn (sheet Cài đặt CBNV) — gần như tĩnh nên CACHE (data cache) để
 * không query Supabase mỗi lần mở app. Admin sửa -> trễ tối đa ~5 phút là chấp nhận được.
 */
export const getGuideContent = unstable_cache(
  async (): Promise<GuideItem[]> => {
    const admin = createAdminClient();
    const { data } = await admin.from('chamcong_guide_content').select('id, title, content').order('id');
    return (data ?? []).map((g) => ({
      id: g.id as string,
      title: (g.title as string) || '',
      content: (g.content as string) || '',
    }));
  },
  ['cc-guide-content'],
  { revalidate: 300, tags: ['cc-config'] },
);

export interface ShiftRow {
  a_start: string | null;
  a_end: string | null;
  a_end2: string | null;
  b_end: string | null;
}

/**
 * Ngưỡng ca theo loai_ca (để client ĐOÁN công A/B cho giờ hiện tại) — cấu hình tĩnh,
 * Admin sửa trong /admin/ca. CACHE theo loai_ca để khỏi query mỗi lần mở app.
 */
export const getShiftConfig = unstable_cache(
  async (loaiCa: string): Promise<Record<string, ShiftRow>> => {
    const admin = createAdminClient();
    const { data } = await admin
      .from('chamcong_shift_config')
      .select('session, a_start, a_end, a_end2, b_end')
      .eq('shift_type', loaiCa);
    const out: Record<string, ShiftRow> = {};
    (data ?? []).forEach((r) => {
      out[r.session as string] = {
        a_start: (r.a_start as string) ?? null,
        a_end: (r.a_end as string) ?? null,
        a_end2: (r.a_end2 as string) ?? null,
        b_end: (r.b_end as string) ?? null,
      };
    });
    return out;
  },
  ['cc-shift-config'],
  { revalidate: 300, tags: ['cc-config'] },
);

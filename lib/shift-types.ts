import 'server-only';
import type { createAdminClient } from '@/lib/supabase/admin';

export interface ShiftType {
  key: string;
  label: string;
}

const DEFAULT_LABEL: Record<string, string> = {
  tieu_chuan: 'Tiêu chuẩn',
  ngoai_le_1: 'Ngoại lệ 1',
  ngoai_le_2: 'Ngoại lệ 2',
};

/**
 * Danh sách LOẠI CA (key + tên hiển thị) từ chamcong_shift_config.
 * CHỊU LỖI: cột `label` có thể CHƯA tồn tại nếu chưa chạy migration 0012 —
 * khi đó bỏ qua lỗi và fallback về DEFAULT_LABEL (không làm vỡ trang).
 * Tiêu chuẩn luôn đứng đầu.
 */
export async function listShiftTypes(admin: ReturnType<typeof createAdminClient>): Promise<ShiftType[]> {
  // Khóa shift_type luôn lấy được.
  const { data: keyData } = await admin.from('chamcong_shift_config').select('shift_type');
  const keys = [...new Set((keyData ?? []).map((r) => r.shift_type as string))];

  // Nhãn: tolerant với DB chưa có cột label.
  const labelMap = new Map<string, string>();
  const { data: labelData } = await admin.from('chamcong_shift_config').select('shift_type, label');
  (labelData ?? []).forEach((r) => {
    const k = r.shift_type as string;
    const l = (r as { label?: string | null }).label;
    if (l && !labelMap.has(k)) labelMap.set(k, l);
  });

  return keys
    .map((key) => ({ key, label: labelMap.get(key) || DEFAULT_LABEL[key] || key }))
    .sort((a, b) =>
      a.key === 'tieu_chuan' ? -1 : b.key === 'tieu_chuan' ? 1 : a.label.localeCompare(b.label, 'vi'),
    );
}

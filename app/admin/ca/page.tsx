import { createAdminClient } from '@/lib/supabase/admin';
import { listShiftTypes } from '@/lib/shift-types';
import ShiftAdmin, { type ShiftRow } from './shift-admin';

export const dynamic = 'force-dynamic';

const hm = (v: string | null) => (v ? String(v).slice(0, 5) : '');

export default async function CaPage() {
  const admin = createAdminClient();
  // Không select `label` ở đây (cột có thể chưa tồn tại nếu chưa chạy 0012) —
  // lấy nhãn riêng qua listShiftTypes (đã chịu lỗi).
  const { data } = await admin
    .from('chamcong_shift_config')
    .select('shift_type, session, a_start, a_end, a_end2, b_end')
    .order('shift_type')
    .order('session');

  const types = await listShiftTypes(admin);
  const labelMap = new Map(types.map((t) => [t.key, t.label]));

  const rows: ShiftRow[] = (data ?? []).map((r) => ({
    shift_type: r.shift_type as string,
    session: r.session as string,
    a_start: hm(r.a_start as string | null),
    a_end: hm(r.a_end as string | null),
    a_end2: hm(r.a_end2 as string | null),
    b_end: hm(r.b_end as string | null),
    label: labelMap.get(r.shift_type as string) ?? '',
  }));

  return <ShiftAdmin initial={rows} />;
}

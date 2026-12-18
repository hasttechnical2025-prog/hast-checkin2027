import { createAdminClient } from '@/lib/supabase/admin';
import DevicePanel, { type DeviceItem } from './device-panel';

export const dynamic = 'force-dynamic';

interface BindRow {
  id: string;
  device_id: string | null;
  device_label: string | null;
  approve_status: string | null;
  is_active: boolean;
  bound_at: string;
  chamcong_employees: { ma_nv: string; name: string; department: string } | null;
}

/** Duyệt thiết bị (chống chấm hộ) — CHỈ Admin. Khu /admin đã được middleware gác vai admin. */
export default async function ThietBiPage() {
  const admin = createAdminClient();

  const { data } = await admin
    .from('chamcong_device_bind')
    .select('id, device_id, device_label, approve_status, is_active, bound_at, chamcong_employees!inner(ma_nv, name, department)')
    .order('is_active', { ascending: false })
    .order('bound_at', { ascending: false });

  const items: DeviceItem[] = ((data ?? []) as unknown as BindRow[])
    .map((b) => ({
      id: b.id,
      deviceId: b.device_id || '',
      maNv: b.chamcong_employees?.ma_nv || '',
      name: b.chamcong_employees?.name || '—',
      dept: b.chamcong_employees?.department || '—',
      label: b.device_label || '',
      status: b.approve_status || 'Chờ',
      active: b.is_active,
      boundAt: b.bound_at,
      canApprove: true, // admin duyệt toàn công ty
    }))
    // Chờ lên đầu
    .sort((a, b) => (a.status === 'Chờ' ? 0 : 1) - (b.status === 'Chờ' ? 0 : 1));

  return <DevicePanel items={items} />;
}

import { createAdminClient } from '@/lib/supabase/admin';
import DowntimeAdmin, { type Downtime } from './downtime-admin';

export const dynamic = 'force-dynamic';

export default async function SuCoPage() {
  const admin = createAdminClient();
  const { data } = await admin
    .from('chamcong_system_downtime')
    .select('date, note')
    .order('date', { ascending: false });
  const items: Downtime[] = (data ?? []).map((h) => ({
    date: h.date as string,
    note: (h.note as string) || '',
  }));

  return <DowntimeAdmin initial={items} />;
}

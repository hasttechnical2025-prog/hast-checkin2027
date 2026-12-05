import { notFound } from 'next/navigation';
import { createAdminClient } from '@/lib/supabase/admin';
import { buildMonthData } from '@/lib/month';
import { vnNow } from '@/lib/attendance';
import { resolveViewMonth } from '@/lib/view-month';
import { getSystemConfig } from '@/lib/config';
import LichSu from './lich-su';

export const dynamic = 'force-dynamic';

export default async function LichSuPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ m?: string }>;
}) {
  const { token } = await params;
  const { m } = await searchParams;

  const admin = createAdminClient();
  const { data: emp } = await admin
    .from('chamcong_employees')
    .select('id, ma_nv, name, department, status, ngay_vao_lam')
    .eq('token', token)
    .maybeSingle();

  if (!emp || emp.status !== 'Đang làm việc') notFound();

  // Tháng đang xem: ?m=YYYY-MM. Chưa chọn -> mặc định theo resolveViewMonth:
  // ngày <= 10 lấy THÁNG TRƯỚC (còn đang chốt), >= 11 lấy tháng hiện tại. Không cho xem tương lai.
  const now = vnNow();
  const curY = Number(now.dateStr.slice(0, 4));
  const curM = Number(now.dateStr.slice(5, 7));
  const curDay = Number(now.dateStr.slice(8, 10));
  const { year, month, curIdx } = resolveViewMonth(m, curY, curM, curDay);

  const data = await buildMonthData(emp!.id, emp!.ngay_vao_lam ?? null, year, month);
  const cfg = await getSystemConfig();

  // maxIdx = tháng hiện tại (giờ VN) — client dùng để chặn sang tháng tương lai.
  const maxIdx = curIdx;

  return (
    <LichSu
      token={token}
      employee={{ name: emp!.name, maNv: emp!.ma_nv }}
      data={data}
      maxIdx={maxIdx}
      salaryEnabled={cfg.salaryEstimateEnabled}
    />
  );
}

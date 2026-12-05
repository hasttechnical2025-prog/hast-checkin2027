import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { buildMonthData } from '@/lib/month';
import { vnNow } from '@/lib/attendance';
import { getSystemConfig } from '@/lib/config';
import { monthToIdx } from '@/lib/view-month';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Dữ liệu 1 tháng cho màn Lịch sử CBNV (JSON) — để client chuyển tháng + prefetch
 * tháng liền kề mà KHÔNG phải điều hướng server mỗi lần (bấm ‹/› hiện gần như tức thì).
 * Định danh = token ở path (giống trang /c/[token]). Chặn xem tháng tương lai.
 */
export async function GET(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const m = req.nextUrl.searchParams.get('m') || '';

  const admin = createAdminClient();
  const { data: emp } = await admin
    .from('chamcong_employees')
    .select('id, status, ngay_vao_lam')
    .eq('token', token)
    .maybeSingle();
  if (!emp || emp.status !== 'Đang làm việc') {
    return NextResponse.json({ error: 'not_found' }, { status: 404 });
  }

  const now = vnNow();
  const curY = Number(now.dateStr.slice(0, 4));
  const curM = Number(now.dateStr.slice(5, 7));
  // Mốc SÀN khóa lịch sử (go-live): CBNV không được xem tháng trước mốc này (nguồn chân lý).
  const cfg = await getSystemConfig();
  const floorIdx = monthToIdx(cfg.historyMinMonth);
  let year = curY;
  let month = curM;
  if (/^\d{4}-\d{2}$/.test(m)) {
    const y = Number(m.slice(0, 4));
    const mo = Number(m.slice(5, 7));
    const cand = y * 12 + mo;
    if (mo < 1 || mo > 12 || cand > curY * 12 + curM) {
      return NextResponse.json({ error: 'out_of_range' }, { status: 400 });
    }
    if (floorIdx !== null && cand < floorIdx) {
      return NextResponse.json({ error: 'locked' }, { status: 403 });
    }
    year = y;
    month = mo;
  }

  const data = await buildMonthData(emp.id as number, emp.ngay_vao_lam ?? null, year, month);
  return NextResponse.json(data);
}

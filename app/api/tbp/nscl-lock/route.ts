import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getStaffSession } from '@/lib/auth';
import { fetchEmployeesForMonth, isAfterResign } from '@/lib/employee-scope';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Body {
  action: 'lock' | 'unlock';
  department: string;
  thang: number;
  nam: number;
}

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Đếm ô ngày làm (đã tới/đã qua) còn TRỐNG điểm hoặc BỊ CHẶN B/D chưa duyệt của 1 phòng/tháng
 * — để CHẶN Ký & Khóa. Loại trừ: T7/CN/lễ, trước ngày vào làm, sau ngày nghỉ việc, ngày nghỉ phép.
 */
async function countLockBlockers(
  admin: ReturnType<typeof createAdminClient>,
  dept: string,
  thang: number,
  nam: number,
): Promise<{ empty: number; blocked: number }> {
  const start = `${nam}-${pad(thang)}-01`;
  const daysInMonth = new Date(Date.UTC(nam, thang, 0)).getUTCDate();
  const end = `${nam}-${pad(thang)}-${pad(daysInMonth)}`;
  const today = new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

  const emps = await fetchEmployeesForMonth(admin, start, end, [dept]);
  if (emps.length === 0) return { empty: 0, blocked: 0 };
  const ids = emps.map((e) => e.id);

  const [recRes, holRes, leaveRes] = await Promise.all([
    admin
      .from('chamcong_attendance_records')
      .select('employee_id, date, grades, approve_status, nscl_score')
      .in('employee_id', ids)
      .gte('date', start)
      .lte('date', end),
    admin.from('chamcong_holidays').select('date').gte('date', start).lte('date', end),
    admin.from('chamcong_nghi_phep_dong_bo').select('employee_id, ngay').in('employee_id', ids).gte('ngay', start).lte('ngay', end),
  ]);
  const recMap = new Map<string, { grades: string | null; approve_status: string | null; nscl_score: string | null }>(
    (recRes.data ?? []).map((r) => [`${r.employee_id}_${r.date}`, r as never]),
  );
  const holidays = new Set<string>((holRes.data ?? []).map((h) => h.date as string));
  const leaveSet = new Set<string>((leaveRes.data ?? []).map((l) => `${l.employee_id}_${l.ngay}`));

  let empty = 0;
  let blocked = 0;
  for (const e of emps) {
    for (let d = 1; d <= daysInMonth; d++) {
      const ymd = `${nam}-${pad(thang)}-${pad(d)}`;
      if (ymd > today) continue; // ngày tương lai -> chưa cần chấm
      const dow = new Date(Date.UTC(nam, thang - 1, d)).getUTCDay();
      if (dow === 0 || dow === 6) continue;
      if (holidays.has(ymd)) continue;
      if (e.ngay_vao_lam && ymd < e.ngay_vao_lam) continue;
      if (isAfterResign(e, ymd)) continue;
      if (leaveSet.has(`${e.id}_${ymd}`)) continue; // nghỉ phép đã lấp ô
      const rec = recMap.get(`${e.id}_${ymd}`);
      const grades = (rec?.grades || 'D,D,D,D').split(',').map((g) => g.trim());
      const hasBD = grades.some((g) => g === 'B' || g === 'D');
      const isBlocked = !e.mien_cham_cong && hasBD && (rec?.approve_status || '') !== 'Đồng ý';
      if (isBlocked) {
        blocked++;
        continue;
      }
      if ((rec?.nscl_score || '').trim()) continue; // đã chấm
      empty++;
    }
  }
  return { empty, blocked };
}

/** Ký & Khóa (lock) / Mở khóa (unlock, chỉ admin) bảng điểm NSCL theo phòng + tháng. */
export async function POST(req: NextRequest) {
  const session = await getStaffSession();
  if (!session) return NextResponse.json({ error: 'Chưa đăng nhập.' }, { status: 401 });
  const isAdmin = session.role === 'admin';

  const body = (await req.json().catch(() => null)) as Body | null;
  if (!body || !body.department || !body.thang || !body.nam) {
    return NextResponse.json({ error: 'Thiếu dữ liệu.' }, { status: 400 });
  }

  if (body.action !== 'lock' && body.action !== 'unlock') {
    return NextResponse.json({ error: 'Hành động không hợp lệ.' }, { status: 400 });
  }

  // Chỉ admin hoặc TBP của chính phòng đó được thao tác.
  if (!isAdmin && session.department !== body.department) {
    return NextResponse.json({ error: 'Ngoài phạm vi phòng.' }, { status: 403 });
  }

  const admin = createAdminClient();

  if (body.action === 'unlock') {
    if (!isAdmin) {
      return NextResponse.json({ error: 'Chỉ Admin được mở khóa.' }, { status: 403 });
    }
    const { error } = await admin
      .from('chamcong_nscl_lock')
      .delete()
      .eq('department', body.department)
      .eq('thang', body.thang)
      .eq('nam', body.nam);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    return NextResponse.json({ ok: true });
  }

  // lock: chặn nếu còn ô B/D chưa duyệt hoặc ô ngày làm chưa chấm điểm (nguồn chân lý).
  const { empty, blocked } = await countLockBlockers(admin, body.department, body.thang, body.nam);
  if (empty > 0 || blocked > 0) {
    const parts: string[] = [];
    if (blocked > 0) parts.push(`${blocked} ô B/D chưa giải trình/chưa duyệt`);
    if (empty > 0) parts.push(`${empty} ô ngày làm chưa chấm điểm`);
    return NextResponse.json(
      { error: `Còn ${parts.join(' và ')} — hãy xử lý đủ rồi mới Ký & Khóa.` },
      { status: 409 },
    );
  }

  const { error } = await admin.from('chamcong_nscl_lock').upsert(
    {
      department: body.department,
      thang: body.thang,
      nam: body.nam,
      nguoi_ky: session.email || session.department || 'TBP',
      thoi_gian_ky: new Date().toISOString(),
    },
    { onConflict: 'department,thang,nam' },
  );
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ ok: true });
}

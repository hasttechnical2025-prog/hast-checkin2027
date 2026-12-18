import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { vnNow } from '@/lib/attendance';
import type { Session } from '@/lib/attendance';
import { sendTelegramMany } from '@/lib/telegram';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Nhãn nhắc theo ca (ngôn ngữ CBNV): Vào/Ra sáng · Vào/Ra chiều.
const REMIND_LABEL: Record<Session, string> = {
  morning_in: 'vào sáng',
  morning_out: 'ra sáng',
  afternoon_in: 'vào chiều',
  afternoon_out: 'ra chiều',
};
// Ca RA cần ca VÀO tương ứng: chỉ nhắc "ra" khi người đó đã "vào" mà chưa "ra".
const IN_OF: Partial<Record<Session, Session>> = {
  morning_out: 'morning_in',
  afternoon_out: 'afternoon_in',
};
const SESSIONS: Session[] = ['morning_in', 'morning_out', 'afternoon_in', 'afternoon_out'];

/**
 * Bot nhắc nhở chấm công (Vercel Cron gọi theo giờ). Nhắc NV đang làm, không miễn chấm,
 * có telegram, CHƯA chấm ca tương ứng hôm nay. Bỏ qua T7/CN/lễ.
 * Ca RA (morning_out/afternoon_out): chỉ nhắc người đã chấm ca VÀO mà chưa chấm ca RA.
 * Bảo vệ: Vercel Cron gửi Authorization: Bearer <CRON_SECRET>.
 */
export async function GET(req: NextRequest) {
  // Fail-CLOSED: thiếu CRON_SECRET hoặc sai -> chặn (tránh endpoint public spam Telegram).
  const auth = req.headers.get('authorization');
  if (!process.env.CRON_SECRET || auth !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: 'Unauthorized.' }, { status: 401 });
  }

  const { dateStr, hhmm, dow } = vnNow();
  if (dow === 0 || dow === 6) return NextResponse.json({ ok: true, skipped: 'weekend' });

  const admin = createAdminClient();
  const { data: hol } = await admin.from('chamcong_holidays').select('date').eq('date', dateStr).maybeSingle();
  if (hol) return NextResponse.json({ ok: true, skipped: 'holiday' });

  const url = new URL(req.url);
  let session = (url.searchParams.get('session') || '') as Session;
  if (!SESSIONS.includes(session)) {
    // Dự phòng theo giờ nếu thiếu/sai tham số (khớp mốc phân ca).
    session = hhmm <= 1000 ? 'morning_in' : hhmm <= 1245 ? 'morning_out' : hhmm <= 1500 ? 'afternoon_in' : 'afternoon_out';
  }
  const col = session;
  const inCol = IN_OF[session] ?? null;

  const { data: emps } = await admin
    .from('chamcong_employees')
    .select('id, name, telegram_chat_id, ngay_vao_lam')
    .eq('status', 'Đang làm việc')
    .or('mien_cham_cong.is.null,mien_cham_cong.eq.false')
    .not('telegram_chat_id', 'is', null);
  const list = ((emps ?? []) as { id: number; name: string; telegram_chat_id: number | null; ngay_vao_lam: string | null }[]).filter(
    (e) => !(e.ngay_vao_lam && dateStr < e.ngay_vao_lam),
  );
  const ids = list.map((e) => e.id);

  const selCols = inCol ? `employee_id, ${inCol}, ${col}` : `employee_id, ${col}`;
  const [recRes, leaveRes] = ids.length
    ? await Promise.all([
        admin.from('chamcong_attendance_records').select(selCols).eq('date', dateStr).in('employee_id', ids),
        admin.from('chamcong_nghi_phep_dong_bo').select('employee_id, buoi').eq('ngay', dateStr).in('employee_id', ids),
      ])
    : [{ data: [] as Record<string, unknown>[] }, { data: [] as { employee_id: number; buoi: string }[] }];

  const recMap = new Map<number, Record<string, unknown>>(
    ((recRes.data ?? []) as Record<string, unknown>[]).map((r) => [r.employee_id as number, r]),
  );

  // Nghỉ phép đồng bộ hôm nay (#13): không nhắc người nghỉ cả ngày hoặc nghỉ đúng buổi sáng/chiều tương ứng.
  const leaveBuois = new Map<number, Set<string>>();
  for (const l of (leaveRes.data ?? []) as { employee_id: number; buoi: string }[]) {
    let set = leaveBuois.get(l.employee_id);
    if (!set) {
      set = new Set<string>();
      leaveBuois.set(l.employee_id, set);
    }
    set.add(l.buoi);
  }
  const sessionBuoi = session === 'morning_in' || session === 'morning_out' ? 'sang' : 'chieu';
  const onLeaveThisSession = (empId: number) => {
    const s = leaveBuois.get(empId);
    return !!s && (s.has('ca_ngay') || s.has(sessionBuoi));
  };

  let targets: typeof list;
  if (inCol) {
    // Ca RA: đã chấm ca VÀO mà chưa chấm ca RA (và không nghỉ buổi này).
    targets = list.filter((e) => {
      if (onLeaveThisSession(e.id)) return false;
      const r = recMap.get(e.id);
      return !!r && !!r[inCol] && !r[col];
    });
  } else {
    // Ca VÀO: chưa chấm ca VÀO (và không nghỉ buổi này).
    targets = list.filter((e) => {
      if (onLeaveThisSession(e.id)) return false;
      const r = recMap.get(e.id);
      return !r || !r[col];
    });
  }

  await sendTelegramMany(
    targets.map((e) => e.telegram_chat_id),
    `⏰ Nhắc nhở: đừng quên <b>chấm công ${REMIND_LABEL[session]}</b> hôm nay nhé!`,
  );

  return NextResponse.json({ ok: true, session, reminded: targets.length });
}

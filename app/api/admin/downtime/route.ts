import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getStaffSession } from '@/lib/auth';
import { applyDowntime, removeDowntime } from '@/lib/downtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Body {
  op: 'add' | 'delete';
  date: string; // YYYY-MM-DD
  note?: string;
}

/**
 * Admin thêm/xóa "ngày sự cố hệ thống" (chamcong_system_downtime, date PK).
 *  - add: lưu ngày + tự điền giải trình "App lỗi" cho CBNV chưa chấm (applyDowntime).
 *  - delete: gỡ dòng auto còn 'Chờ' (removeDowntime) rồi xóa ngày khỏi danh mục.
 */
export async function POST(req: NextRequest) {
  const session = await getStaffSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Chỉ Admin.' }, { status: 403 });
  }
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b || !b.op || !b.date || !/^\d{4}-\d{2}-\d{2}$/.test(b.date)) {
    return NextResponse.json({ error: 'Thiếu/sai ngày.' }, { status: 400 });
  }
  const admin = createAdminClient();

  try {
    if (b.op === 'delete') {
      await removeDowntime(b.date);
      const { error } = await admin.from('chamcong_system_downtime').delete().eq('date', b.date);
      if (error) return NextResponse.json({ error: error.message }, { status: 500 });
      return NextResponse.json({ ok: true });
    }

    const { error } = await admin
      .from('chamcong_system_downtime')
      .upsert({ date: b.date, note: (b.note || '').trim() || null }, { onConflict: 'date' });
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });

    const created = await applyDowntime(b.date);
    return NextResponse.json({ ok: true, created });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : 'Lỗi xử lý ngày sự cố.' }, { status: 500 });
  }
}

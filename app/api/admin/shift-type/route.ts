import { NextResponse, type NextRequest } from 'next/server';
import { revalidateTag } from 'next/cache';
import { createAdminClient } from '@/lib/supabase/admin';
import { getStaffSession } from '@/lib/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SESSIONS = ['morning_in', 'morning_out', 'afternoon_in', 'afternoon_out'];

// Tên loại ca -> khóa shift_type ascii (bỏ dấu tiếng Việt).
function slugify(s: string): string {
  return s
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'd')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 40);
}

interface Body {
  op: 'add' | 'rename' | 'delete';
  key?: string;
  label?: string;
}

/** Admin thêm / đổi tên / xóa LOẠI CA (nhóm 4 ca trong chamcong_shift_config). */
export async function POST(req: NextRequest) {
  const session = await getStaffSession();
  if (!session || session.role !== 'admin') {
    return NextResponse.json({ error: 'Chỉ Admin.' }, { status: 403 });
  }
  const b = (await req.json().catch(() => null)) as Body | null;
  if (!b || !b.op) return NextResponse.json({ error: 'Thiếu dữ liệu.' }, { status: 400 });

  const admin = createAdminClient();

  // ----- THÊM -----
  if (b.op === 'add') {
    const label = (b.label || '').trim();
    if (!label) return NextResponse.json({ error: 'Nhập tên loại ca.' }, { status: 400 });

    const { data: existing } = await admin.from('chamcong_shift_config').select('shift_type, label');
    const keys = new Set((existing ?? []).map((r) => r.shift_type as string));
    const labels = new Set(
      (existing ?? []).map((r) => (r.label as string | null)?.trim().toLowerCase()).filter(Boolean),
    );
    if (labels.has(label.toLowerCase())) {
      return NextResponse.json({ error: 'Tên loại ca đã tồn tại.' }, { status: 400 });
    }

    let key = slugify(label) || 'loai_ca';
    if (keys.has(key)) {
      let i = 2;
      while (keys.has(`${key}_${i}`)) i++;
      key = `${key}_${i}`;
    }

    // Mẫu khởi tạo = Tiêu chuẩn.
    const { data: base } = await admin
      .from('chamcong_shift_config')
      .select('session, a_start, a_end, a_end2, b_end')
      .eq('shift_type', 'tieu_chuan');
    const baseMap = new Map((base ?? []).map((r) => [r.session as string, r]));

    const nowIso = new Date().toISOString();
    const rows = SESSIONS.map((se) => {
      const src = baseMap.get(se) as Record<string, string | null> | undefined;
      return {
        shift_type: key,
        session: se,
        label,
        a_start: src?.a_start ?? null,
        a_end: src?.a_end ?? null,
        a_end2: src?.a_end2 ?? null,
        b_end: src?.b_end ?? null,
        updated_at: nowIso,
        updated_by: session.email || 'admin',
      };
    });
    const { error } = await admin.from('chamcong_shift_config').insert(rows);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    revalidateTag('cc-config');
    return NextResponse.json({ ok: true, key, label });
  }

  // ----- ĐỔI TÊN -----
  if (b.op === 'rename') {
    const key = b.key || '';
    const label = (b.label || '').trim();
    if (!key || !label) return NextResponse.json({ error: 'Thiếu dữ liệu.' }, { status: 400 });
    const { error } = await admin.from('chamcong_shift_config').update({ label }).eq('shift_type', key);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    revalidateTag('cc-config');
    return NextResponse.json({ ok: true });
  }

  // ----- XÓA -----
  if (b.op === 'delete') {
    const key = b.key || '';
    if (!key) return NextResponse.json({ error: 'Thiếu loại ca.' }, { status: 400 });
    if (key === 'tieu_chuan') {
      return NextResponse.json({ error: 'Không thể xóa loại Tiêu chuẩn.' }, { status: 400 });
    }
    const { count } = await admin
      .from('chamcong_employees')
      .select('id', { count: 'exact', head: true })
      .eq('loai_ca', key);
    if ((count ?? 0) > 0) {
      return NextResponse.json(
        { error: `Còn ${count} nhân viên dùng loại ca này — chuyển họ sang loại khác trước khi xóa.` },
        { status: 400 },
      );
    }
    const { error } = await admin.from('chamcong_shift_config').delete().eq('shift_type', key);
    if (error) return NextResponse.json({ error: error.message }, { status: 500 });
    revalidateTag('cc-config');
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: 'Op không hợp lệ.' }, { status: 400 });
}

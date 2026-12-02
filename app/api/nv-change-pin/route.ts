import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Body {
  maNv: string;
  oldPin: string;
  newPin: string;
}

/**
 * CBNV tự đổi PIN (dùng cho "buộc đổi PIN lần đầu"). Cần PIN cũ đúng.
 * Server gọi RPC chamcong_change_pin (verify PIN cũ -> set PIN mới + tắt must_change_pin).
 */
export async function POST(req: NextRequest) {
  const body = (await req.json().catch(() => null)) as Body | null;
  const maNv = (body?.maNv || '').trim();
  const oldPin = (body?.oldPin || '').trim();
  const newPin = (body?.newPin || '').trim();

  if (!maNv || !oldPin || !newPin) {
    return NextResponse.json({ error: 'Thiếu dữ liệu.' }, { status: 400 });
  }
  if (!/^[0-9]{4}$/.test(newPin)) {
    return NextResponse.json({ error: 'PIN mới phải gồm 4 chữ số.' }, { status: 400 });
  }
  if (newPin === oldPin) {
    return NextResponse.json({ error: 'PIN mới phải khác PIN cũ.' }, { status: 400 });
  }

  const admin = createAdminClient();
  const { data, error } = await admin.rpc('chamcong_change_pin', {
    p_ma_nv: maNv,
    p_old: oldPin,
    p_new: newPin,
  });
  if (error) {
    return NextResponse.json({ error: 'Lỗi hệ thống. Thử lại.' }, { status: 500 });
  }
  if (data !== true) {
    return NextResponse.json({ error: 'Mã NV hoặc PIN cũ không đúng.' }, { status: 401 });
  }
  return NextResponse.json({ ok: true });
}

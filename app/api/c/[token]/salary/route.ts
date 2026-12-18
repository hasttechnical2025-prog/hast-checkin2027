import { NextResponse, type NextRequest } from 'next/server';
import { createAdminClient } from '@/lib/supabase/admin';
import { getSystemConfig } from '@/lib/config';
import { buildSalaryInputs } from '@/lib/salary-server';
import { resolveViewMonth, monthToIdx } from '@/lib/view-month';
import { vnNow } from '@/lib/attendance';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// "Lương dự tính" — RIÊNG TƯ: chỉ chính NV (qua token) đọc/ghi hồ sơ lương của mình.
// Service-role; bảng chamcong_salary_profile RLS deny-all nên TBP/Admin không chạm tới.

type Ctx = { params: Promise<{ token: string }> };

interface ProfileRow {
  luong_co_ban: number | null;
  luong_vi_tri: number | null;
  nscl_goc: number | null;
  ho_tro_dien_thoai: number | null;
  don_gia_an_trua: number | null;
  so_nguoi_phu_thuoc: number | null;
  hds: number | null;
}

function profToClient(p: ProfileRow | null) {
  return {
    luongCoBan: Number(p?.luong_co_ban) || 0,
    luongViTri: Number(p?.luong_vi_tri) || 0,
    nsclGoc: Number(p?.nscl_goc) || 0,
    hoTroDienThoai: Number(p?.ho_tro_dien_thoai) || 0,
    donGiaAnTrua: Number(p?.don_gia_an_trua) || 0,
    soNguoiPhuThuoc: Number(p?.so_nguoi_phu_thuoc) || 0,
    hds: p?.hds != null && Number(p.hds) > 0 ? Number(p.hds) : 1,
    hasData: !!p,
  };
}

async function resolveEmp(token: string) {
  const admin = createAdminClient();
  const { data } = await admin
    .from('chamcong_employees')
    .select('id, status, ngay_vao_lam')
    .eq('token', token)
    .maybeSingle();
  if (!data || data.status !== 'Đang làm việc') return null;
  return { id: data.id as number, ngayVaoLam: (data.ngay_vao_lam as string) ?? null };
}

export async function GET(req: NextRequest, ctx: Ctx) {
  const cfg = await getSystemConfig();
  if (!cfg.salaryEstimateEnabled) return NextResponse.json({ error: 'off' }, { status: 403 });
  const { token } = await ctx.params;
  const emp = await resolveEmp(token);
  if (!emp) return NextResponse.json({ error: 'Token không hợp lệ.' }, { status: 401 });

  const admin = createAdminClient();
  const m = new URL(req.url).searchParams.get('m');
  const now = vnNow();
  // Khóa lịch sử go-live (#4): đồng bộ với /api/c/[token]/month (nguồn chân lý trả 403).
  const floorIdx = monthToIdx(cfg.historyMinMonth);
  const candIdx = monthToIdx(m);
  if (floorIdx !== null && candIdx !== null && candIdx < floorIdx) {
    return NextResponse.json({ error: 'locked' }, { status: 403 });
  }
  const { year, month } = resolveViewMonth(
    m,
    Number(now.dateStr.slice(0, 4)),
    Number(now.dateStr.slice(5, 7)),
    Number(now.dateStr.slice(8, 10)),
    cfg.historyMinMonth,
    cfg.viewCutoffDay,
  );

  const inputs = await buildSalaryInputs(admin, emp.id, emp.ngayVaoLam, year, month);
  const { data: prof } = await admin
    .from('chamcong_salary_profile')
    .select('luong_co_ban, luong_vi_tri, nscl_goc, ho_tro_dien_thoai, don_gia_an_trua, so_nguoi_phu_thuoc, hds')
    .eq('employee_id', emp.id)
    .maybeSingle();

  return NextResponse.json({
    inputs,
    profile: profToClient(prof as ProfileRow | null),
    tax: {
      lunchExempt: cfg.taxLunchExempt,
      selfDeduction: cfg.taxSelfDeduction,
      dependentDeduction: cfg.taxDependentDeduction,
    },
    year,
    month,
  });
}

export async function POST(req: NextRequest, ctx: Ctx) {
  const cfg = await getSystemConfig();
  if (!cfg.salaryEstimateEnabled) return NextResponse.json({ error: 'off' }, { status: 403 });
  const { token } = await ctx.params;
  const emp = await resolveEmp(token);
  if (!emp) return NextResponse.json({ error: 'Token không hợp lệ.' }, { status: 401 });

  const b = (await req.json().catch(() => null)) as Record<string, unknown> | null;
  if (!b) return NextResponse.json({ error: 'Thiếu dữ liệu.' }, { status: 400 });

  const nn = (x: unknown) => {
    const n = Number(x);
    return Number.isFinite(n) && n >= 0 ? n : 0;
  };
  // HDS = hệ số tháng, luôn quanh 0,9–1,0 -> kẹp [0,5; 1,5] chống gõ nhầm (vd 9 thay 0,9 làm lương ×10).
  const clampHds = (x: unknown) => {
    const n = Number(x);
    if (!Number.isFinite(n)) return 1;
    return Math.min(1.5, Math.max(0.5, n));
  };
  const row = {
    employee_id: emp.id,
    luong_co_ban: nn(b.luongCoBan),
    luong_vi_tri: nn(b.luongViTri),
    nscl_goc: nn(b.nsclGoc),
    ho_tro_dien_thoai: nn(b.hoTroDienThoai),
    don_gia_an_trua: nn(b.donGiaAnTrua),
    so_nguoi_phu_thuoc: Math.round(nn(b.soNguoiPhuThuoc)),
    hds: clampHds(b.hds),
    updated_at: new Date().toISOString(),
  };

  const admin = createAdminClient();
  const { error } = await admin.from('chamcong_salary_profile').upsert(row, { onConflict: 'employee_id' });
  if (error) return NextResponse.json({ error: 'Lỗi lưu: ' + error.message }, { status: 500 });
  return NextResponse.json({ ok: true, profile: profToClient(row as ProfileRow) });
}

// "Lương dự tính" (THAM KHẢO) — hàm THUẦN, dùng được cả server lẫn client.
// KHÔNG import service-role/supabase ở đây (để client import an toàn).

export interface SalaryProfile {
  luongCoBan: number;
  luongViTri: number;
  nsclGoc: number;
  hoTroDienThoai: number;
  donGiaAnTrua: number;
  soNguoiPhuThuoc: number;
  hds: number;
}
export interface SalaryTax {
  lunchExempt: number;
  selfDeduction: number;
  dependentDeduction: number;
}
// Số liệu công/điểm tính ở server (tới hôm nay).
export interface SalaryInputs {
  congChuan: number;
  congThucTe: number;
  nghiPhepLe: number; // ngày nghỉ phép/ốm/lễ (được trả lương)
  diem: number; // điểm NSCL (thực hoặc ước tính 10/ngày)
  elapsedWorkdays: number; // số ngày công chuẩn đã trôi qua tới hôm nay
}
export interface SalaryResult {
  luongBHXH: number;
  nghiPhepLe: number;
  coBan: number;
  viTri: number;
  nscl: number;
  anTrua: number;
  dienThoai: number;
  gross: number;
  bh: number;
  thue: number;
  net: number;
  ratio: number;
  congChuan: number;
  congThucTe: number;
  elapsedWorkdays: number;
}

export const EMPTY_PROFILE: SalaryProfile = {
  luongCoBan: 0,
  luongViTri: 0,
  nsclGoc: 0,
  hoTroDienThoai: 0,
  donGiaAnTrua: 0,
  soNguoiPhuThuoc: 0,
  hds: 1,
};

// Thuế TNCN tháng — biểu lũy tiến 7 bậc (công thức rút gọn). Nếu luật đổi bậc, sửa ở đây.
export function pitMonthly(taxable: number): number {
  const t = Math.max(0, taxable);
  if (t <= 0) return 0;
  if (t <= 5_000_000) return t * 0.05;
  if (t <= 10_000_000) return t * 0.1 - 250_000;
  if (t <= 18_000_000) return t * 0.15 - 750_000;
  if (t <= 32_000_000) return t * 0.2 - 1_650_000;
  if (t <= 52_000_000) return t * 0.25 - 3_250_000;
  if (t <= 80_000_000) return t * 0.3 - 5_850_000;
  return t * 0.35 - 9_850_000;
}

// Tính lương dự tính tới hôm nay. Khoản theo công dùng công thực tế; khoản cố định
// + khấu trừ BH/thuế prorate theo tiến độ ngày công (ratio) -> "lũy tiến tới hôm nay".
export function computeSalary(p: SalaryProfile, tax: SalaryTax, i: SalaryInputs): SalaryResult {
  const CC = i.congChuan;
  const CTT = i.congThucTe;
  const ratio = CC > 0 ? Math.min(1, i.elapsedWorkdays / CC) : 0;
  const congR = CC > 0 ? CTT / CC : 0;
  const diemChuan = 10 * CC;

  const luongBHXH = p.luongCoBan + p.luongViTri;
  const nghiPhepLe = CC > 0 ? (luongBHXH / CC) * i.nghiPhepLe : 0;
  const coBan = p.luongCoBan * congR;
  const viTri = p.luongViTri * congR;
  const nscl = diemChuan > 0 ? p.nsclGoc * (i.diem / diemChuan) * p.hds : 0;
  const anTrua = p.donGiaAnTrua * CTT;
  const dienThoai = p.hoTroDienThoai * ratio;
  const gross = nghiPhepLe + coBan + viTri + nscl + anTrua + dienThoai;

  const bh = luongBHXH * 0.105 * ratio;
  const lunchExempt = tax.lunchExempt * ratio;
  const anTruaChiuThue = Math.max(0, anTrua - lunchExempt);
  const giamTru = (tax.selfDeduction + tax.dependentDeduction * p.soNguoiPhuThuoc) * ratio;
  const taxable = gross - anTrua + anTruaChiuThue - bh - giamTru;
  const thue = pitMonthly(taxable);
  const net = gross - bh - thue;

  return {
    luongBHXH,
    nghiPhepLe,
    coBan,
    viTri,
    nscl,
    anTrua,
    dienThoai,
    gross,
    bh,
    thue,
    net,
    ratio,
    congChuan: CC,
    congThucTe: CTT,
    elapsedWorkdays: i.elapsedWorkdays,
  };
}

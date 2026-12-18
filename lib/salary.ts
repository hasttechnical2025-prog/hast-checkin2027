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
  diem: number; // điểm NSCL lũy tiến tới hôm nay
  diemChuan: number; // điểm chuẩn cả tháng (10 × công chuẩn)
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

// ====== BIỂU THUẾ TNCN (theo tháng) — NGUỒN CHÂN LÝ DUY NHẤT ======
// Dùng cho cả hàm tính (pitMonthly) lẫn bảng hiển thị trong app -> không bao giờ lệch.
// LUẬT ĐỔI BẬC: chỉ sửa PIT_BRACKETS + PIT_LABEL ở đây rồi deploy.
// Hiện hành: biểu 5 bậc, kỳ tính thuế 2026 (Luật Thuế TNCN 109/2025/QH15 — rút 7 bậc còn 5,
// bỏ mức 15% và 25%). sub = số trừ rút gọn của lũy tiến từng phần.
export interface PitBracket {
  upTo: number | null; // trần TN tính thuế/tháng (đồng); null = bậc cao nhất
  rate: number; // thuế suất
  sub: number; // số trừ rút gọn
}
export const PIT_BRACKETS: PitBracket[] = [
  { upTo: 10_000_000, rate: 0.05, sub: 0 },
  { upTo: 30_000_000, rate: 0.1, sub: 500_000 },
  { upTo: 60_000_000, rate: 0.2, sub: 3_500_000 },
  { upTo: 100_000_000, rate: 0.3, sub: 9_500_000 },
  { upTo: null, rate: 0.35, sub: 14_500_000 },
];
export const PIT_LABEL = 'Biểu 5 bậc — kỳ tính thuế 2026 (Luật 109/2025/QH15)';

// ====== NHÃN CĂN CỨ PHÁP LÝ (chỉ là chữ hiển thị) — GOM 1 CHỖ ======
// LUẬT ĐỔI: sửa đúng các hằng dưới đây rồi deploy; số tiền mặc định đổi ở DEFAULT_* + config DB.
export const LAW_LUNCH = 'Nghị định 253/2026/NĐ-CP (từ 1/7/2026)'; // trần miễn thuế ăn trưa/giữa ca
export const LAW_DEDUCT = 'Nghị quyết 110/2025/UBTVQH15 (từ 1/1/2026)'; // giảm trừ gia cảnh
// Mức miễn ăn trưa hiện hành (fallback khi DB chưa có config).
export const DEFAULT_LUNCH_EXEMPT = 1_200_000;
export const DEFAULT_SELF_DEDUCTION = 15_500_000;
export const DEFAULT_DEPENDENT_DEDUCTION = 6_200_000;

// Thuế TNCN tháng — lũy tiến từng phần, tính từ PIT_BRACKETS (công thức rút gọn).
export function pitMonthly(taxable: number): number {
  const t = Math.max(0, taxable);
  if (t <= 0) return 0;
  for (const b of PIT_BRACKETS) {
    if (b.upTo === null || t <= b.upTo) return t * b.rate - b.sub;
  }
  return 0; // không tới được (bậc cuối upTo=null đã bắt mọi giá trị)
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
  // Giữa tháng (0 < ratio < 1): quy đổi thu nhập tính thuế lên mức cả tháng để áp đúng bậc lũy tiến,
  // rồi nhân lại ratio -> ước tính thuế bậc 2+ sát hơn (cuối tháng ratio = 1 giữ nguyên công thức).
  const thue = ratio > 0 && ratio < 1 ? pitMonthly(taxable / ratio) * ratio : pitMonthly(taxable);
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
    diem: i.diem,
    diemChuan,
  };
}

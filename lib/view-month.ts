/** "YYYY-MM" -> idx (year*12+month); rỗng/sai định dạng -> null. */
export function monthToIdx(m: string | undefined | null): number | null {
  if (!m || !/^\d{4}-\d{2}$/.test(m)) return null;
  const y = Number(m.slice(0, 4));
  const mo = Number(m.slice(5, 7));
  if (mo < 1 || mo > 12) return null;
  return y * 12 + mo;
}

/**
 * Tính tháng HIỂN THỊ mặc định cho CBNV/TBP/Admin + clamp theo `?m`.
 * Pure (không import server-only) -> dùng được cả Server Component lẫn Client.
 *
 * Nghiệp vụ: những ngày đầu tháng (ngày <= cutoffDay) vẫn đang CHỐT tháng trước,
 * nên mặc định (khi chưa có ?m) hiển thị THÁNG TRƯỚC. Từ ngày cutoffDay+1 -> tháng hiện tại.
 * Người dùng vẫn bấm ‹ › được tới tối đa là tháng hiện tại.
 *
 * `minM` = mốc SÀN "YYYY-MM" (khóa lịch sử khi go-live): không cho lùi trước mốc này.
 * Rỗng/null = không giới hạn (đang test). Admin truyền null để xem thoải mái.
 * Trả về `minIdx` để client biết khi nào mờ nút ‹ (0 = không có sàn).
 *
 * `cutoffDay` = ngày cutoff (Admin → Cấu hình, key `view_cutoff_day`); mặc định 10. CHỈ đổi
 * tháng MỞ MẶC ĐỊNH, không đụng dữ liệu/điểm/lương.
 */
export function resolveViewMonth(
  m: string | undefined | null,
  curY: number,
  curM: number,
  curDay: number,
  minM?: string | null,
  cutoffDay: number = 10,
): { year: number; month: number; idx: number; curIdx: number; minIdx: number } {
  const curIdx = curY * 12 + curM;
  // Sàn: clamp không vượt quá tháng hiện tại (phòng cấu hình sai mốc tương lai).
  let floorIdx = monthToIdx(minM);
  if (floorIdx !== null && floorIdx > curIdx) floorIdx = curIdx;

  let idx = curIdx - (curDay <= cutoffDay ? 1 : 0);
  if (floorIdx !== null && idx < floorIdx) idx = floorIdx; // mặc định không rơi dưới sàn
  const cand = monthToIdx(m);
  if (cand !== null && cand <= curIdx && (floorIdx === null || cand >= floorIdx)) {
    idx = cand; // ?m hợp lệ: không vượt trần, không dưới sàn
  }
  return {
    year: Math.floor((idx - 1) / 12),
    month: ((idx - 1) % 12) + 1,
    idx,
    curIdx,
    minIdx: floorIdx ?? 0,
  };
}

-- =====================================================================
-- 0018_history_min_month.sql — Khóa lịch sử go-live (CBNV + TBP)
--
-- Seed key `history_min_month` = '' (RỖNG = không giới hạn, dùng khi còn test).
-- Go-live 1/1/2027: Admin vào Cấu hình đổi thành '2027-01' -> CBNV & TBP không
-- xem/cuộn được các tháng trước mốc này (Admin xem thoải mái).
-- Giá trị đọc ở lib/config.ts (historyMinMonth); sai định dạng YYYY-MM = bỏ qua.
--
-- Idempotent. Chạy trên SQL Editor Supabase (thứ tự sau 0017).
-- =====================================================================

INSERT INTO chamcong_system_config (key, value) VALUES
  ('history_min_month', '')
ON CONFLICT (key) DO NOTHING;

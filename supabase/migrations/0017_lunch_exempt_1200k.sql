-- =====================================================================
-- 0017_lunch_exempt_1200k.sql — Nâng mức miễn thuế ăn trưa/giữa ca
--
-- Nghị định 253/2026/NĐ-CP: trần miễn thuế TNCN tiền ăn giữa ca/ăn trưa
-- nâng 730.000 -> 1.200.000đ/người/tháng, hiệu lực từ 1/7/2026.
--
-- Các bản đã seed trước đó giữ 730000 -> migration này UPDATE thẳng.
-- Idempotent. Chạy trên SQL Editor Supabase SAU 0016.
-- =====================================================================

-- Chỉ cập nhật nếu đang là giá trị cũ (không đè số admin đã tự chỉnh khác).
UPDATE chamcong_system_config SET value = '1200000'
  WHERE key = 'tax_lunch_exempt' AND value = '730000';

-- Phòng trường hợp chưa có key: seed đúng số mới.
INSERT INTO chamcong_system_config (key, value) VALUES
  ('tax_lunch_exempt', '1200000')
ON CONFLICT (key) DO NOTHING;

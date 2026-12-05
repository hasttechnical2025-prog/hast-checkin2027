-- =====================================================================
-- 0016_pit_2026.sql — Cập nhật thuế TNCN theo luật mới (kỳ tính thuế 2026)
--
-- - Giảm trừ gia cảnh: bản thân 11tr -> 15,5tr; phụ thuộc 4,4tr -> 6,2tr
--   (Nghị quyết 110/2025/UBTVQH15, áp dụng từ 1/1/2026).
-- - Biểu thuế 5 bậc (Luật TNCN 109/2025/QH15) nằm trong code (lib/salary.ts),
--   KHÔNG lưu DB nên không cần migrate ở đây.
-- - Mốc miễn ăn trưa 730.000 giữ nguyên (1/1/2027 admin tự nâng 1.200.000).
--
-- Vì 0015 seed bằng ON CONFLICT DO NOTHING nên các bản đã chạy vẫn giữ số cũ
-- -> migration này UPDATE thẳng. Idempotent. Chạy trên SQL Editor Supabase SAU 0015.
-- =====================================================================

-- Chỉ cập nhật nếu đang là giá trị cũ (không đè lên số admin đã tự chỉnh khác).
UPDATE chamcong_system_config SET value = '15500000'
  WHERE key = 'tax_self_deduction' AND value = '11000000';

UPDATE chamcong_system_config SET value = '6200000'
  WHERE key = 'tax_dependent_deduction' AND value = '4400000';

-- Phòng trường hợp chưa có key (install mới chưa chạy 0015): seed đúng số mới.
INSERT INTO chamcong_system_config (key, value) VALUES
  ('tax_self_deduction',      '15500000'),
  ('tax_dependent_deduction', '6200000')
ON CONFLICT (key) DO NOTHING;

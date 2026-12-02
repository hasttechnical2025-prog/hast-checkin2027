-- =====================================================================
-- 0012_them_loai_ca.sql — Cho phép Admin THÊM loại ca (vd Ngoại lệ 3, 4...)
--
-- (1) Thêm cột `label` (tên hiển thị) cho chamcong_shift_config.
-- (2) Backfill tên cho 3 loại sẵn có.
-- (3) BỎ CHECK whitelist loai_ca ở chamcong_employees — để gán loại ca mới.
--     (App chỉ cho chọn loại ca đang tồn tại trong shift_config.)
--
-- An toàn: không đổi dữ liệu grade, không đổi logic chấm.
-- Chạy trong SQL Editor (vai postgres). Idempotent.
-- =====================================================================

ALTER TABLE chamcong_shift_config ADD COLUMN IF NOT EXISTS label text;

UPDATE chamcong_shift_config SET label = 'Tiêu chuẩn' WHERE shift_type = 'tieu_chuan' AND label IS NULL;
UPDATE chamcong_shift_config SET label = 'Ngoại lệ 1' WHERE shift_type = 'ngoai_le_1' AND label IS NULL;
UPDATE chamcong_shift_config SET label = 'Ngoại lệ 2' WHERE shift_type = 'ngoai_le_2' AND label IS NULL;

ALTER TABLE chamcong_employees DROP CONSTRAINT IF EXISTS chamcong_employees_loai_ca_chk;

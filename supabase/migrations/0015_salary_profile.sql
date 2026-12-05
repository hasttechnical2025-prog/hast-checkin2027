-- =====================================================================
-- 0015_salary_profile.sql — "Lương dự tính" (CBNV tự nhập, RIÊNG TƯ)
--
-- Bảng thông số lương do CHÍNH nhân viên tự nhập. CHỈ service-role đọc/ghi
-- (qua token CBNV ở server). TBP/Admin KHÔNG có đường đọc:
--   - ENABLE RLS + KHÔNG policy nào -> authenticated không select được dòng;
--   - REVOKE GRANT mặc định (0008 cấp SELECT cho authenticated trên bảng mới).
-- + seed system_config: công tắc bật/tắt + 3 hằng số thuế (admin chỉnh ở PC).
-- Idempotent. Chạy trên SQL Editor Supabase SAU 0014.
-- =====================================================================

CREATE TABLE IF NOT EXISTS chamcong_salary_profile (
  employee_id        int PRIMARY KEY REFERENCES chamcong_employees(id) ON DELETE CASCADE,
  luong_co_ban       numeric NOT NULL DEFAULT 0,
  luong_vi_tri       numeric NOT NULL DEFAULT 0,
  nscl_goc           numeric NOT NULL DEFAULT 0,
  ho_tro_dien_thoai  numeric NOT NULL DEFAULT 0,
  don_gia_an_trua    numeric NOT NULL DEFAULT 0,
  so_nguoi_phu_thuoc int     NOT NULL DEFAULT 0,
  hds                numeric NOT NULL DEFAULT 1.0,
  updated_at         timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE chamcong_salary_profile ENABLE ROW LEVEL SECURITY;
-- KHÔNG tạo policy -> authenticated (TBP/Admin đã đăng nhập) không đọc được 1 dòng nào.
-- Thu hồi GRANT cấp-bảng mặc định cho chắc (0008 cấp SELECT cho authenticated).
REVOKE ALL ON chamcong_salary_profile FROM anon, authenticated;
GRANT ALL ON chamcong_salary_profile TO service_role;

-- Công tắc chức năng + hằng số thuế (admin chỉnh ở /admin/cau-hinh)
INSERT INTO chamcong_system_config (key, value) VALUES
  ('salary_estimate_enabled', 'false'),      -- mặc định TẮT; admin bật khi sẵn sàng
  ('tax_lunch_exempt',        '730000'),     -- miễn thuế ăn trưa (1/1/2027: lên 1.200.000)
  ('tax_self_deduction',      '11000000'),   -- giảm trừ bản thân
  ('tax_dependent_deduction', '4400000')     -- giảm trừ / người phụ thuộc
ON CONFLICT (key) DO NOTHING;

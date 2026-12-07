-- =====================================================================
-- 0019_system_downtime.sql — "Ngày sự cố hệ thống" (tự điền giải trình "App lỗi")
--
-- Khi hệ thống chết diện rộng (Supabase bảo trì/hết egress, Vercel lỗi, đứt cáp…)
-- CBNV không chấm công được. Admin khai ngày đó -> server tự điền giải trình
-- loại "Khác" = "App lỗi" (approve_status='Chờ') cho CBNV chưa chấm ngày đó;
-- quyết định cuối vẫn của TBP (duyệt/từ chối). Xem lib/downtime.ts.
--
--  1) Bảng chamcong_system_downtime: danh mục ngày sự cố (date PK + ghi chú).
--     RLS deny-public (chỉ service-role đọc/ghi, như chamcong_salary_profile).
--  2) Cột chamcong_attendance_records.auto_downtime: DẤU dòng do app tự điền
--     -> gỡ ngày sự cố thì chỉ xóa dòng auto còn 'Chờ' (ngày TBP đã chốt giữ lại).
--
-- Idempotent. Chạy trên SQL Editor Supabase SAU 0018.
-- =====================================================================

CREATE TABLE IF NOT EXISTS chamcong_system_downtime (
  date       date PRIMARY KEY,
  note       text,
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE chamcong_system_downtime ENABLE ROW LEVEL SECURITY;
-- KHÔNG policy -> authenticated không đọc trực tiếp; mọi truy cập qua service-role.
REVOKE ALL ON chamcong_system_downtime FROM anon, authenticated;
GRANT ALL ON chamcong_system_downtime TO service_role;

-- Dấu dòng record do "ngày sự cố" tự sinh (để dọn an toàn khi gỡ ngày).
ALTER TABLE chamcong_attendance_records
  ADD COLUMN IF NOT EXISTS auto_downtime boolean NOT NULL DEFAULT false;

-- =====================================================================
-- 0020_security_ngay_nghi_viec.sql
--   1) Siết RLS/GRANT (#1): thu hồi SELECT trên chamcong_employees &
--      chamcong_device_bind khỏi authenticated (tránh TBP/KTHC đọc trực tiếp
--      token / pin_hash / device_id qua PostgREST; app chỉ đọc qua service_role,
--      giữ nguyên chamcong_app_roles cho middleware & lib/auth.ts).
--   2) Nâng bcrypt cost gen_salt('bf', 10) cho PIN mới/đổi (hash cũ vẫn khớp).
--   3) Thêm cột ngay_nghi_viec cho chamcong_employees (#3 Phương án B) để giữ
--      nhân viên nghỉ giữa tháng trong bảng công/NSCL/Excel mà không sinh D/D.
--   4) Thêm index hiệu năng (employee_id, ngay) trên chamcong_nghi_phep_dong_bo (#14).
--
-- Idempotent. Chạy trên SQL Editor Supabase SAU 0019.
-- =====================================================================

-- 1) Thu hồi quyền SELECT trực tiếp của authenticated trên bảng chứa thông tin định danh nhạy cảm
DROP POLICY IF EXISTS emp_read    ON chamcong_employees;
DROP POLICY IF EXISTS device_read ON chamcong_device_bind;
REVOKE SELECT ON chamcong_employees   FROM authenticated;
REVOKE SELECT ON chamcong_device_bind FROM authenticated;

-- 2) Thêm cột ngày nghỉ việc (từ ngày này trở đi không tính công / không sinh D,D,D,D)
ALTER TABLE chamcong_employees
  ADD COLUMN IF NOT EXISTS ngay_nghi_viec date;

-- 3) Index hiệu năng cho các truy vấn nghỉ phép đồng bộ theo employee_id + khoảng ngày
CREATE INDEX IF NOT EXISTS idx_npdb_emp_ngay
  ON chamcong_nghi_phep_dong_bo (employee_id, ngay);

-- 4) Nâng bcrypt cost lên 10 cho các RPC tạo/đặt lại/đổi PIN (giữ nguyên chữ ký + throttle 0014)
CREATE OR REPLACE FUNCTION chamcong_create_employee(
  p_ma_nv        text,
  p_name         text,
  p_department   text,
  p_pin          text,
  p_role         text DEFAULT 'CBNV',
  p_loai_ca      text DEFAULT 'tieu_chuan',
  p_telegram     bigint DEFAULT NULL,
  p_email        text DEFAULT NULL,
  p_ngay_vao_lam date DEFAULT NULL,
  p_mien_cham    boolean DEFAULT false
) RETURNS TABLE (id int, ma_nv text, token uuid)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
BEGIN
  RETURN QUERY
  INSERT INTO chamcong_employees
    (ma_nv, name, department, role, loai_ca, telegram_chat_id, email, ngay_vao_lam, mien_cham_cong, pin_hash, must_change_pin)
  VALUES
    (p_ma_nv, p_name, p_department, p_role, p_loai_ca, p_telegram, p_email, p_ngay_vao_lam, p_mien_cham,
     crypt(p_pin, gen_salt('bf', 10)), true)
  RETURNING chamcong_employees.id, chamcong_employees.ma_nv, chamcong_employees.token;
END;
$$;

CREATE OR REPLACE FUNCTION chamcong_reset_pin(p_employee_id int, p_pin text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
BEGIN
  UPDATE chamcong_employees
     SET pin_hash         = crypt(p_pin, gen_salt('bf', 10)),
         must_change_pin  = true,
         pin_fail_count   = 0,
         pin_locked_until = null
   WHERE id = p_employee_id;
  RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION chamcong_change_pin(p_ma_nv text, p_old text, p_new text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE e chamcong_employees%ROWTYPE;
BEGIN
  SELECT * INTO e
    FROM chamcong_employees ee
   WHERE ee.ma_nv = p_ma_nv AND ee.status = 'Đang làm việc'
   FOR UPDATE;

  IF NOT FOUND THEN
    RETURN false;
  END IF;

  IF e.pin_locked_until IS NOT NULL AND e.pin_locked_until > now() THEN
    RETURN false;
  END IF;

  IF e.pin_hash IS NOT NULL AND e.pin_hash = crypt(p_old, e.pin_hash) THEN
    UPDATE chamcong_employees
       SET pin_hash         = crypt(p_new, gen_salt('bf', 10)),
           must_change_pin  = false,
           pin_fail_count   = 0,
           pin_locked_until = null
     WHERE id = e.id;
    RETURN true;
  END IF;

  IF e.pin_fail_count + 1 >= 5 THEN
    UPDATE chamcong_employees
       SET pin_fail_count = 0, pin_locked_until = now() + interval '15 minutes'
     WHERE id = e.id;
  ELSE
    UPDATE chamcong_employees
       SET pin_fail_count = e.pin_fail_count + 1
     WHERE id = e.id;
  END IF;
  RETURN false;
END;
$$;

REVOKE ALL ON FUNCTION chamcong_create_employee(text,text,text,text,text,text,bigint,text,date,boolean) FROM public;
REVOKE ALL ON FUNCTION chamcong_reset_pin(int,text) FROM public;
REVOKE ALL ON FUNCTION chamcong_change_pin(text,text,text) FROM public;
GRANT EXECUTE ON FUNCTION chamcong_create_employee(text,text,text,text,text,text,bigint,text,date,boolean) TO service_role;
GRANT EXECUTE ON FUNCTION chamcong_reset_pin(int,text) TO service_role;
GRANT EXECUTE ON FUNCTION chamcong_change_pin(text,text,text) TO service_role;

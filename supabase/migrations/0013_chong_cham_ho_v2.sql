-- =====================================================================
-- 0013_chong_cham_ho_v2.sql — SIẾT CHỐNG CHẤM HỘ v2
--   • Buộc đổi PIN lần đầu (must_change_pin)
--   • Chống dò PIN: khóa tạm sau 5 lần sai / 15 phút (pin_fail_count, pin_locked_until)
--   • RPC login_attempt (verify + throttle) & change_pin (tự đổi PIN)
--   • Công tắc "Chế độ triển khai" (enroll_auto_approve) để rollout nhanh
-- An toàn chạy lại: ADD COLUMN IF NOT EXISTS + CREATE OR REPLACE + ON CONFLICT.
-- Chạy trên SQL Editor Supabase SAU các migration 0001..0012.
-- =====================================================================

-- 1) Cột mới trên nhân viên
ALTER TABLE chamcong_employees
  ADD COLUMN IF NOT EXISTS must_change_pin  boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS pin_fail_count   int     NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS pin_locked_until timestamptz;

-- 2) Tạo nhân viên: NV mới BUỘC đổi PIN lần đầu.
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
     crypt(p_pin, gen_salt('bf')), true)
  RETURNING chamcong_employees.id, chamcong_employees.ma_nv, chamcong_employees.token;
END;
$$;

-- 3) Cấp lại PIN (admin): buộc đổi lại + gỡ khóa tạm.
CREATE OR REPLACE FUNCTION chamcong_reset_pin(p_employee_id int, p_pin text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
BEGIN
  UPDATE chamcong_employees
     SET pin_hash         = crypt(p_pin, gen_salt('bf')),
         must_change_pin  = true,
         pin_fail_count   = 0,
         pin_locked_until = null
   WHERE id = p_employee_id;
  RETURN FOUND;
END;
$$;

-- 4) Đăng nhập CBNV: verify PIN + chống dò (khóa tạm). Thay cho verify_pin cũ.
--    Trả 1 dòng: ok/locked + (nếu ok) danh tính + must_change_pin.
--    Ngưỡng: 5 lần sai liên tiếp -> khóa 15 phút (hardcode).
CREATE OR REPLACE FUNCTION chamcong_login_attempt(p_ma_nv text, p_pin text)
RETURNS TABLE (
  ok              boolean,
  locked          boolean,
  locked_seconds  int,
  id              int,
  ma_nv           text,
  name            text,
  department      text,
  role            text,
  token           uuid,
  must_change_pin boolean
)
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE
  e chamcong_employees%ROWTYPE;
BEGIN
  SELECT * INTO e
    FROM chamcong_employees ee
   WHERE ee.ma_nv = p_ma_nv AND ee.status = 'Đang làm việc'
   FOR UPDATE;

  IF NOT FOUND THEN
    -- Không lộ NV có tồn tại hay không.
    RETURN QUERY SELECT false, false, 0,
      NULL::int, NULL::text, NULL::text, NULL::text, NULL::text, NULL::uuid, false;
    RETURN;
  END IF;

  -- Đang bị khóa tạm?
  IF e.pin_locked_until IS NOT NULL AND e.pin_locked_until > now() THEN
    RETURN QUERY SELECT false, true,
      CEIL(EXTRACT(EPOCH FROM (e.pin_locked_until - now())))::int,
      NULL::int, NULL::text, NULL::text, NULL::text, NULL::text, NULL::uuid, false;
    RETURN;
  END IF;

  IF e.pin_hash IS NOT NULL AND e.pin_hash = crypt(p_pin, e.pin_hash) THEN
    UPDATE chamcong_employees SET pin_fail_count = 0, pin_locked_until = null WHERE chamcong_employees.id = e.id;
    RETURN QUERY SELECT true, false, 0,
      e.id, e.ma_nv, e.name, e.department, e.role, e.token, e.must_change_pin;
    RETURN;
  END IF;

  -- Sai PIN: tăng đếm; đạt 5 -> khóa 15 phút.
  IF e.pin_fail_count + 1 >= 5 THEN
    UPDATE chamcong_employees
       SET pin_fail_count = 0, pin_locked_until = now() + interval '15 minutes'
     WHERE chamcong_employees.id = e.id;
    RETURN QUERY SELECT false, true, 15 * 60,
      NULL::int, NULL::text, NULL::text, NULL::text, NULL::text, NULL::uuid, false;
  ELSE
    UPDATE chamcong_employees
       SET pin_fail_count = e.pin_fail_count + 1
     WHERE chamcong_employees.id = e.id;
    RETURN QUERY SELECT false, false, 0,
      NULL::int, NULL::text, NULL::text, NULL::text, NULL::text, NULL::uuid, false;
  END IF;
END;
$$;

-- 5) Nhân viên tự đổi PIN (cần PIN cũ). Dùng cho "buộc đổi lần đầu".
CREATE OR REPLACE FUNCTION chamcong_change_pin(p_ma_nv text, p_old text, p_new text)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, extensions
AS $$
DECLARE v_id int;
BEGIN
  SELECT e.id INTO v_id
    FROM chamcong_employees e
   WHERE e.ma_nv = p_ma_nv AND e.status = 'Đang làm việc'
     AND e.pin_hash IS NOT NULL AND e.pin_hash = crypt(p_old, e.pin_hash);
  IF NOT FOUND THEN
    RETURN false;
  END IF;
  UPDATE chamcong_employees
     SET pin_hash         = crypt(p_new, gen_salt('bf')),
         must_change_pin  = false,
         pin_fail_count   = 0,
         pin_locked_until = null
   WHERE id = v_id;
  RETURN true;
END;
$$;

-- 6) Công tắc "Chế độ triển khai" (auto-duyệt thiết bị mới). Mặc định TẮT.
INSERT INTO chamcong_system_config (key, value)
VALUES ('enroll_auto_approve', 'false')
ON CONFLICT (key) DO NOTHING;

-- 7) Quyền thực thi (RPC chỉ gọi từ server bằng service role).
REVOKE ALL ON FUNCTION chamcong_login_attempt(text, text)        FROM public;
REVOKE ALL ON FUNCTION chamcong_change_pin(text, text, text)      FROM public;
GRANT EXECUTE ON FUNCTION chamcong_login_attempt(text, text)      TO service_role;
GRANT EXECUTE ON FUNCTION chamcong_change_pin(text, text, text)   TO service_role;

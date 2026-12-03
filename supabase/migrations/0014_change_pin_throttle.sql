-- =====================================================================
-- 0014_change_pin_throttle.sql — VÁ F1: đổi PIN cũng chịu KHÓA TẠM
--
-- Vấn đề: chamcong_change_pin (0013) chỉ verify PIN cũ, KHÔNG kiểm
--   pin_locked_until và KHÔNG tăng pin_fail_count -> /api/nv-change-pin
--   trở thành đường DÒ PIN né cơ chế khóa 5-lần/15-phút của đăng nhập
--   (login_attempt). Kẻ biết Mã NV có thể dò oldPin 4 số không giới hạn
--   rồi ĐẶT PIN mới (khóa người thật + chấm hộ).
--
-- Vá: dùng CHUNG bộ đếm (pin_fail_count, pin_locked_until) với login_attempt:
--   - đang khóa -> false (không cho dò tiếp)
--   - PIN cũ đúng -> đổi PIN + reset đếm/khóa + tắt must_change_pin
--   - PIN cũ sai -> pin_fail_count++; đạt 5 -> khóa 15' (hardcode như 0013)
--
-- Idempotent: CREATE OR REPLACE. Chạy trên SQL Editor Supabase SAU 0013.
-- =====================================================================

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

  -- Đang bị khóa tạm -> từ chối (giống login_attempt), KHÔNG cho dò tiếp.
  IF e.pin_locked_until IS NOT NULL AND e.pin_locked_until > now() THEN
    RETURN false;
  END IF;

  -- PIN cũ ĐÚNG -> đổi PIN mới + reset đếm/khóa + tắt must_change_pin.
  IF e.pin_hash IS NOT NULL AND e.pin_hash = crypt(p_old, e.pin_hash) THEN
    UPDATE chamcong_employees
       SET pin_hash         = crypt(p_new, gen_salt('bf')),
           must_change_pin  = false,
           pin_fail_count   = 0,
           pin_locked_until = null
     WHERE id = e.id;
    RETURN true;
  END IF;

  -- PIN cũ SAI -> tăng đếm; đạt 5 -> khóa 15 phút (chung bộ đếm với đăng nhập).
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

-- RPC chỉ gọi từ server (service role).
REVOKE ALL ON FUNCTION chamcong_change_pin(text, text, text) FROM public;
GRANT EXECUTE ON FUNCTION chamcong_change_pin(text, text, text) TO service_role;

# Rà soát tổng thể — App Chấm Công HSTC 2027
**Ngày:** 2026-12-03 · **Phạm vi:** Bảo mật · Nghiệp vụ · Checklist go-live
**Kết luận nhanh:** Nền tảng bảo mật & nghiệp vụ **vững**. Có **1 lỗ hổng cần vá trước go-live** (đổi PIN né throttle) và **1 điểm cấu hình cần siết** (cron fail-open). Các điểm còn lại là rủi ro thấp / đã biết.

---

## 1. Lỗ hổng & rủi ro bảo mật

### 🔴 F1 — `/api/nv-change-pin` né cơ chế khóa tạm (CẦN VÁ)
**Mức độ:** Trung bình-cao · **Tác động:** chấm hộ + khóa người thật ra ngoài.

`chamcong_change_pin` ([0013](supabase/migrations/0013_chong_cham_ho_v2.sql):124) chỉ verify PIN cũ, **KHÔNG** kiểm `pin_locked_until`, **KHÔNG** tăng `pin_fail_count`. Trong khi đăng nhập ([0013](supabase/migrations/0013_chong_cham_ho_v2.sql):61) khóa 5 lần sai / 15 phút, thì endpoint đổi PIN **không bị giới hạn**.

→ Kẻ tấn công biết Mã NV (ST001–ST999, dễ đoán) có thể gọi `/api/nv-change-pin` dò `oldPin` 4 số (tối đa 10.000) **không bị khóa**; khi trúng thì **đặt PIN mới** → (a) khóa nhân viên thật ra ngoài, (b) đăng nhập + chấm hộ.

**Khắc phục (migration mới, chạy tay):** trong `chamcong_change_pin` thêm đúng logic như `login_attempt`: nếu đang khóa → false; PIN cũ sai → `pin_fail_count++`, đạt 5 → khóa 15'; đúng → reset đếm/khóa. (Mình viết sẵn `0014_*.sql` nếu bạn đồng ý.)

### 🟠 F2 — Cron reminder "fail-open" nếu thiếu `CRON_SECRET`
**Mức độ:** Thấp-trung bình.

[cron/reminder](app/api/cron/reminder/route.ts):31 — `if (process.env.CRON_SECRET && auth !== Bearer…)`. Nếu **chưa set** `CRON_SECRET` thì điều kiện sai → **bỏ qua kiểm tra** → endpoint public, ai cũng gọi được (spam Telegram nhắc nhở).

**Khắc phục:** đổi thành fail-closed (thiếu `CRON_SECRET` → chặn), **và** đảm bảo đã set `CRON_SECRET` trên Vercel. (Webhook `sync/nghi-phep` đã fail-closed đúng — nên làm tương tự.)

### 🟡 F3 — Token cá nhân "bearer" + Chế độ triển khai (đã biết/chấp nhận)
Trong lúc **bật** "Chế độ triển khai", ai có token (`/c/<token>`) trên **máy mới** có thể auto-bind + chấm trước khi NV thật enroll. Giảm thiểu sẵn có: triển khai là tạm; mỗi người chỉ 1 máy active; máy active chặn máy khác.
**Khuyến nghị vận hành:** TẮT triển khai ngay sau rollout; soát bảng Thiết bị (mỗi NV đúng 1 máy, từ chối dòng lạ).

### 🟡 F4 — GPS `accuracy` không dùng trong gating (đã biết)
`accuracy` được lưu nhưng không tham gia chặn ([checkin](app/api/checkin/route.ts):163). Vị trí Wi-Fi/4G sai số lớn → inside/outside nhầm. Đã thống nhất "để vậy". Nếu sau này cần: cảnh báo khi `accuracy` quá lớn (vd > bán kính).

### 🟡 F5 — `requireMobile` dựa User-Agent (đã biết)
Khóa PC qua UA ([checkin](app/api/checkin/route.ts):132) có thể bị giả UA mobile. Là lớp **tiện lợi**, không phải biên bảo mật — chấp nhận được, chỉ cần không ỷ lại.

### 🟡 F6 — Không rate-limit theo IP ở endpoint đăng nhập
Lockout theo Mã NV (5/15'); không chặn theo IP nên có thể rải qua nhiều Mã NV. Với PIN 4 số + lockout, brute 1 tài khoản rất lâu → chấp nhận cho app nội bộ. (Lỗ hổng thực sự là F1.)

### ✅ Điểm bảo mật LÀM TỐT
- **RLS deny-public** + chỉ `SELECT` cho `authenticated`; mọi GHI qua **service-role** ([0006](supabase/migrations/0006_rls.sql), [0008](supabase/migrations/0008_grants.sql)).
- **Mọi** route `admin/*` & `tbp/*` kiểm `session` + vai nhất quán.
- `service_role` chỉ ở server (`server-only` + env không `NEXT_PUBLIC_`) ([admin.ts](lib/supabase/admin.ts)).
- `login_attempt`: không lộ NV tồn tại, `FOR UPDATE` chống race, bcrypt.
- Device binding: 1 máy active/người; máy mới mặc định 'Chờ' khi tắt triển khai.
- `sync/nghi-phep`: fail-closed + idempotent + một chiều.
- Cookie thiết bị `httpOnly`/`secure`/`sameSite=lax`.
- Telegram/Nominatim chạy **nền** (`after`), lỗi không chặn chấm công.

---

## 2. Nghiệp vụ — đã đối chiếu, ĐÚNG

| Hạng mục | Kết quả |
|---|---|
| Ngưỡng phân ca | Server ([0011](supabase/migrations/0011_moc_phan_ca_sang_in.sql)) = Client ([cham-cong](app/c/[token]/cham-cong.tsx):179): **≤10:00 / ≤12:45 / ≤15:00** — KHỚP |
| Chấm A/B/D | Data-driven từ `shift_config`; OUT chiều có chấm = A/B, **không bao giờ D** ([0004](supabase/migrations/0004_grade_trigger.sql)) |
| Smart-pick | IN sớm nhất, OUT muộn nhất + `FOR UPDATE` chống chấm dồn |
| Mốc ngày vào làm | Loại trừ trước join ở **cả 6 lớp** (lịch/NSCL tính+ghi/bảng công/giải trình/Excel) |
| Chặn ngày nghỉ | T7/CN + `holidays`, trừ `allow_holiday` |
| GPS | inside ≤ radius; > max_distance chặn; ngoài phạm vi vẫn ghi (cảnh báo) |
| `resolveViewMonth` | ≤10 lấy tháng trước; áp nhất quán |
| NSCL | beforeJoin ô trống; Ký & Khóa; overlay nghỉ phép một chiều |
| Record ảo D | Tính trên-đọc cho ngày làm đã qua chưa chấm; không ghi thừa trước join |

---

## 3. Checklist go-live (cần người vận hành xác nhận)

- [ ] Đối chiếu ngưỡng `shift_config` ([0007_seed](supabase/migrations/0007_seed.sql)) với bảng LIVE hệ cũ.
- [ ] Biến môi trường Vercel (Prod + Preview): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SYNC_SECRET`, **`CRON_SECRET`** (liên quan F2), Telegram bot token. + điền `telegram_chat_id` từng NV.
- [ ] `public/letterhead.png` + `public/chuky/<ten_khong_dau>.png` cho in NSCL.
- [ ] Verify runtime TBP/Admin (cần login) + CBNV trên thiết bị thật (token + GPS).
- [ ] App Sổ Công tác POST `/api/sync/nghi-phep` kèm `ma_nv` + header `x-sync-secret`.

---

## 4. Ưu tiên hành động
1. **F1** — vá throttle cho `change_pin` (migration `0014`, bạn chạy tay). ⟵ *làm trước go-live*
2. **F2** — cron fail-closed + set `CRON_SECRET` trên Vercel.
3. Hoàn tất checklist mục 3.
4. (Tùy) cân nhắc F4 (cảnh báo accuracy) sau.

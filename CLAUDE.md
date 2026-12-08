# CLAUDE.md — App Chấm Công HSTC 2027

Hướng dẫn cho Claude Code khi làm việc trong repo này (Next.js 15 + Vercel + Supabase mới).
Người mới xem [ONBOARDING.md](ONBOARDING.md); trạng thái + migration xem [README.md](README.md).

> Bản dựng lại 2027, chạy **song song, độc lập** app 2026 cũ (`D:\Claude Code\_github\hast_chamcong`). **Không migrate dữ liệu 2026.** Khi không chắc một quyết định nghiệp vụ: **giữ nguyên hành vi** và để `// TODO: confirm with DK`.

## Kiến trúc (tóm tắt)

- **1 app, 3 vai theo route:** CBNV `/c/[token]`, TBP `/tbp`, Admin `/admin/*`.
- **GHI** đi qua **Route Handlers** (`app/api/*`) dùng **service role** (`lib/supabase/admin.ts`, `server-only`). **ĐỌC** qua Server Components.
- **Định danh:** CBNV = token-path + PIN (xử lý ở server, client không gõ tên). TBP/Admin = Supabase Auth, phân vai qua `chamcong_app_roles` (`middleware.ts`).
- **Đăng nhập TBP/Admin** có checkbox **"Ghi nhớ đăng nhập"** (mặc định bật): `login-form.tsx` lưu `cc_remember`/`cc_email` (localStorage); `RememberGuard` (ở layout TBP + admin) dùng **heartbeat `localStorage['cc_seen']`** (mở tab mới KHÔNG bị out oan), đăng xuất khi ĐÓNG trình duyệt nếu tắt ghi nhớ — vì `@supabase/ssr` ép cookie phiên 400 ngày.
- **TBP = 2 tab theo ROUTE** (`/tbp` ↔ `/tbp/nscl`), không phải tab client → KHÔNG dùng Radix Tabs. Khung chung ở `app/tbp/layout.tsx` (identity + tab + tháng, bọc `StickyTop` sticky), tháng lưu ở `?m`, mỗi route có `loading.tsx`. Chi tiết: ONBOARDING.md §4b.
- **Khu Admin**: sidebar 3 nhóm + `AdminTabs` (sub-tab theo route), khuôn dashboard (KPI/pill/nút 3 cấp), **Bảng công tháng** thay "Sửa công ngày", nền canvas teal `#d8eae6`. ⏳ **KHÔNG đại tu admin UI khi chưa hỏi.** Quyết định đã chốt (2026-12-02): hệ **nút 3 cấp + toolbar** (lọc trái/hành động phải, Excel=nút phụ) **đã đạt chuẩn §4–5 → giữ nguyên**; **KHÔNG** làm (đừng tự đề xuất lại): dashboard trang chủ admin · card-mobile cho các bảng (giữ cuộn ngang + nhắc dùng PC) · bottom-tab-bar cho TBP (giữ tab trên) · công thức cột NSCL Trực/Ô/B/C/D/E/Y (để `-`).
- Cấu trúc thư mục chi tiết: xem ONBOARDING.md §4.

## Lệnh

```bash
npm run dev        # cổng 3100
npx tsc --noEmit   # kiểm kiểu (KHÔNG build khi đang dev)
```

> ⚠️ **Không `next build` khi đang `next dev`** — chung `.next` → hỏng CSS/500. Dừng dev trước khi build.

## Quy ước code

1. TypeScript; mỗi file một trách nhiệm; không biến toàn cục ngầm.
2. Mọi `await supabase/fetch` bọc `try/catch`. **Telegram & Nominatim lỗi → bỏ qua, KHÔNG chặn luồng chấm công.**
3. Gom magic string trạng thái thành hằng: `'Chờ' | 'Đồng ý' | 'Từ chối'`, `'✓ Hợp lệ' | '✗ Ngoài phạm vi'`.
4. CSS biến `:root` cho màu (`--accent` #2563eb, `--ok`, `--warn`, `--err`). Chỉ Light mode. **Font/giao diện theo [DESIGN_SYSTEM_SPEC.md](DESIGN_SYSTEM_SPEC.md)**: Inter + Geist Mono, root 14px; thang cỡ chữ theo vai trò `--fs-t1` 12.25px (chính/td) · `--fs-t2` 10.5px (phụ/th) · `--fs-t3` 10px (meta/badge) · `--fs-time` 8px (chip giờ); weight 400/500/600/700. Áp cho /tbp + /admin (scope `.tbp-page`/`.admin-content`), **không đụng CBNV `.cc-*`**.
5. **TUYỆT ĐỐI không** đưa `service_role` key / Telegram token / secret vào file client hay `localStorage`. Secret chỉ ở `process.env` phía server (không tiền tố `NEXT_PUBLIC_`).
6. CORS GitHub Pages/webhook → Supabase phải kèm `Content-Type: application/json`.
7. **Icon = inline SVG** qua `app/_components/icons.tsx` (`<Icon name size />`, viewBox 24, stroke currentColor) — hạn chế emoji trong UI mới (admin còn vài chỗ emoji = nợ kỹ thuật). Nút hành động nên có **chữ** trên PC, không chỉ icon.
8. **Hộp thoại in-app** thay cho `alert()`/`confirm()` trình duyệt: TBP dùng overlay `.cc-dlg`; admin có `lib/confirm.tsx` (`useConfirm`). Thao tác quan trọng (Ký & Khóa, từ chối, xoá) phải xác nhận; từ chối giải trình **bắt buộc nhập lý do**.
9. Dùng `useSearchParams`/`useLinkStatus` (client) thì **bọc `<Suspense>`** (nếu không `next build` lỗi; `tsc` không bắt).

## KHÔNG được đổi (nghiệp vụ)

- **Ngưỡng phân ca** hardcode trong trigger: Vào sáng **≤10:00** (sửa ở `0011`, trước là 9:00) · Ra sáng ≤12:45 · Vào chiều ≤15:00 · còn lại Ra chiều. **Smart-pick:** IN sớm nhất, OUT muộn nhất.
- **Luật chấm A/B/D** theo `chamcong_shift_config` (data-driven, Admin sửa). OUT chiều: có chấm = A/B, **không bao giờ D**.
- **GPS bắt buộc**; trong `radius` = hợp lệ; ngoài `radius` nhưng ≤ `max_distance` = vẫn ghi (cảnh báo); vượt `max_distance` = chặn; GPS hết hạn sau `gpsExpireMs`.
- **Chặn ngày nghỉ** (T7/CN + `chamcong_holidays`); **cảnh báo chấm trùng ca** (cần `confirm`).
- **Record ảo** `grades='D,D,D,D'` cho ngày làm việc đã qua chưa chấm (để hiển thị + giải trình).
- **Ngày sự cố hệ thống** (`chamcong_system_downtime`, Admin khai ở `/admin/su-co`): lỗi diện rộng (Supabase/Vercel/mạng) khiến CBNV không chấm được → `lib/downtime.ts` **tự điền giải trình loại Khác = "App lỗi"**, `approve_status='Chờ'`, `auto_downtime=true` cho CBNV **chưa chấm** ngày đó (bỏ NV miễn chấm công / đã có record / đang nghỉ phép / cuối tuần / ngày lễ / trước ngay_vao_lam). **Không sửa luồng đọc** — giải trình 'khac' chảy qua month/giaitrinh/salary-server/approve sẵn có (chờ = đã tính điểm, TBP quyết cuối). Gỡ ngày → chỉ xóa dòng auto còn 'Chờ'.
- **Tháng hiển thị mặc định** (`resolveViewMonth`, `lib/view-month.ts`): CBNV/TBP/Admin mở màn chưa chọn `?m` → ngày **≤ cutoff lấy tháng trước**, **> cutoff lấy tháng hiện tại** (những ngày đầu còn đang chốt tháng trước). Cutoff = `view_cutoff_day` (Admin → Cấu hình, **mặc định 10**, clamp 1–28); CHỈ đổi tháng mở mặc định, không đụng dữ liệu/điểm/lương. Áp: CBNV lịch sử + lương · giải trình · NSCL · Bảng công · Log (7 call site đều truyền `cfg.viewCutoffDay`; `tbp-header` client nhận qua prop). Clamp tối đa = tháng hiện tại.
- **Khóa lịch sử (go-live)** (`history_min_month` = "YYYY-MM"; rỗng/sai = không giới hạn): CBNV + TBP **không xem/cuộn tháng trước mốc** này; **Admin thoải mái** (truyền `null` vào `resolveViewMonth`). Áp: CBNV (`lich-su` nav + `/api/c/[token]/month` **nguồn chân lý trả 403**) · TBP (`tbp-header` mờ nút ‹ + 2 page clamp theo vai). `resolveViewMonth(..., minM)` trả thêm `minIdx` để client mờ nút. Go-live điền `2027-01`.
- **Overlay nghỉ phép** (`chamcong_nghi_phep_dong_bo`): chỉ ĐỌC + overlay (cả ngày → P/Ô theo `leave_symbol_mode`, nửa buổi → 5). Webhook `/api/sync/nghi-phep` MỘT CHIỀU, khóa `ma_nv`.
- **4 sự kiện Telegram:** xác nhận chấm công (CBNV) · báo TBP có giải trình · báo CBNV kết quả duyệt (TBP) · **bot nhắc nhở (cron)** — 4 mốc giờ VN, T2–T6: **08:00 vào sáng · 12:15 ra sáng · 13:00 vào chiều · 17:15 ra chiều** (`vercel.json` + `app/api/cron/reminder/route.ts`; ca RA chỉ nhắc người đã chấm ca VÀO mà chưa RA). Dùng chung bot `HAST_CHECKIN_BOT` với app cũ; mỗi NV phải **bấm Start bot** 1 lần thì mới nhận được tin.
- **Ký & Khóa NSCL** (`chamcong_nscl_lock` theo phòng+tháng): TBP khóa phòng mình, **mở khóa chỉ Admin**; Admin sửa phòng đã khóa = ký đè. **Chặn Ký & Khóa khi còn ô ngày làm chưa chấm điểm** (client disable nút + server `/api/tbp/nscl-lock` trả 409 — nguồn chân lý). Lưu điểm `/api/tbp/nscl` **chốt 1 tháng** (bỏ ô khác tháng); `nscl_adjust` (điểm +/- tháng) chỉ nhận ở **ngày-01**.
- **Xuất Excel NSCL (#35):** chỉ KTHC (`view_all`)/Admin; **chặn xuất khi còn phòng chưa Ký & Khóa**. Giữ y cơ chế ghi đè **1 file đích cố định** qua File System Access (`lib/fs-export.ts`) — KHÔNG thay bằng "tải về" thường (sẽ ra `(1).xlsx` làm đứt link Power Query của file lương). App KHÔNG đụng file lương. `isSafeTarget` **fail-closed** (chỉ ghi khi file rỗng / đúng 1 sheet do app tạo; đọc lỗi → từ chối). Tên sheet **lọc ký tự cấm** `[ ] : * ? / \` (`sanitizeSheet`). xlsx ghi chuỗi (string cell) nên **không dính formula injection**.
- **Lương dự tính (CBNV)** (`chamcong_salary_profile`): CBNV tự nhập, **RIÊNG TƯ** — chỉ chính NV xem/sửa (TBP/Admin KHÔNG xem, không quản). Công thức thuần ở `lib/salary.ts` (import được cả server lẫn client). **Nguồn chân lý thuế TNCN ở `lib/salary.ts`** — luật đổi chỉ sửa ở đây rồi deploy: `PIT_BRACKETS`+`PIT_LABEL` (biểu bậc), `LAW_LUNCH`/`LAW_DEDUCT` (nhãn căn cứ), `DEFAULT_LUNCH_EXEMPT`/`DEFAULT_SELF_DEDUCTION`/`DEFAULT_DEPENDENT_DEDUCTION` (số mặc định = fallback khi DB chưa có config). Số tiền thực tế đọc từ `system_config` (admin chỉnh ở PC), fallback mới dùng hằng. **Hiện hành:** ăn trưa 1,2tr (NĐ 253/2026, từ 1/7/2026), giảm trừ 15,5tr/6,2tr (NQ 110/2025), biểu 5 bậc (Luật 109/2025). HDS = hệ số tháng, **slider 0,5–1,5** (chống gõ nhầm `9` thay `0,9` → ×10) + server clamp.

## Bảo mật & RLS

- **RLS deny-public:** không có policy INSERT/UPDATE/DELETE cho bảng nào — mọi GHI qua service role. SELECT chỉ cho TBP/Admin đã đăng nhập (theo phòng); CBNV đọc gián tiếp qua server.
- PIN băm bcrypt (pgcrypto, `search_path = public, extensions`); token thu hồi được. **Chống dò PIN: khóa tạm 5 lần/15' DÙNG CHUNG** cho cả `chamcong_login_attempt` lẫn `chamcong_change_pin` (migration `0014` — đừng để change_pin bỏ qua khóa). NV mới `must_change_pin` buộc đổi PIN lần đầu.
- Chống chấm hộ: token-path + bind thiết bị (1 thiết bị active/người, Admin duyệt). **"Chế độ triển khai"** (`enroll_auto_approve`) tự duyệt máy mới nhưng **TỰ TẮT sau 30'** qua mốc `enroll_auto_approve_until` (TTL đọc trong `getSystemConfig`; không cần cron).
- **Webhook/cron fail-closed bằng secret header**: `/api/sync/nghi-phep` (`SYNC_SECRET`), `/api/cron/reminder` (`CRON_SECRET`) — **thiếu env = CHẶN**, nên phải set đủ trên Vercel (cron thiếu secret sẽ ngừng nhắc).

## Dữ liệu (prefix `chamcong_`)

`employees` (ma_nv ST001–ST999, token, pin_hash, loai_ca, telegram_chat_id, `must_change_pin`/`pin_fail_count`/`pin_locked_until`, ngay_vao_lam, mien_cham_cong) · `attendance_logs` (log thô) · `attendance_records` (ngày, grades CSV, approve_status, nscl_*, `auto_downtime` = dòng do ngày sự cố tự điền) · `shift_config` (ngưỡng A/B/D) · `holidays` · `system_downtime` (ngày sự cố hệ thống) · `guide_content` · `system_config` (key/value; gồm `enroll_auto_approve`+`enroll_auto_approve_until`, `require_mobile`, `allow_holiday`, `allow_multiple`, `leave_symbol_mode`, `salary_estimate_enabled`, `tax_lunch_exempt`/`tax_self_deduction`/`tax_dependent_deduction`, `history_min_month`, `view_cutoff_day` (ngày chuyển tháng mặc định, 1–28, mặc định 10), GPS/office…) · `salary_profile` (thông số lương CBNV tự nhập, **RIÊNG TƯ** — RLS không policy, chỉ service-role đọc/ghi qua token) · `nscl_print_config` · `nscl_lock` · `device_bind` · `nghi_phep_dong_bo` · `app_roles`.

## Checklist trước go-live

- [ ] Đối chiếu ngưỡng `shift_config` (`0007_seed.sql`) với bảng LIVE hệ thống cũ.
- [x] Chạy migration `0014_change_pin_throttle.sql` trên Supabase (vá dò PIN qua change_pin) — **đã chạy 2026-12-04**.
- [ ] Chạy migration `0016_pit_2026.sql` + `0017_lunch_exempt_1200k.sql` + `0018_history_min_month.sql` trên Supabase: giảm trừ gia cảnh 15,5tr/6,2tr (NQ 110/2025) + miễn thuế ăn trưa 1,2tr (NĐ 253/2026) + seed khóa lịch sử. **Chưa chạy** — tới khi chạy, DB vẫn giữ 11tr/4,4tr/730k (hoặc sửa tay ở Admin → Cấu hình).
- [ ] Chạy migration `0019_system_downtime.sql` trên Supabase: bảng `system_downtime` + cột `attendance_records.auto_downtime` (ngày sự cố hệ thống → tự điền giải trình "App lỗi"). **Chưa chạy** — tới khi chạy, trang Admin → Ngày sự cố sẽ lỗi.
- [ ] **Go-live 1/1/2027:** Admin → Cấu hình → "Khóa lịch sử trước tháng" điền **`2027-01`** (ẩn các tháng test 2026 với CBNV + TBP; Admin vẫn xem được). Để trống khi còn test.
- [x] Biến môi trường Vercel (Prod + Preview): Supabase URL/anon/`service_role`, `SYNC_SECRET`, `CRON_SECRET`, Telegram bot token — **đủ 6 biến**. ⏳ còn điền `telegram_chat_id` từng NV.
- [ ] `public/letterhead.png` + `public/chuky/<ten_khong_dau>.png` cho mẫu in NSCL.
- [ ] Verify runtime toàn bộ TBP/Admin (cần đăng nhập) + CBNV trên thiết bị thật (token + GPS).
- [ ] Sửa app Sổ Công tác POST webhook `/api/sync/nghi-phep` + thêm `ma_nv`.

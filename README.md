# App Chấm Công HSTC — 2027

Bản dựng lại (Next.js + Vercel + Supabase mới) của app Chấm Công Siêu Thanh Hà Nội.
Chạy **song song, độc lập** với app 2026 cũ (`D:\Claude Code\_github\hast_chamcong`) — không migrate dữ liệu 2026.

- **Người mới vào dự án:** đọc [ONBOARDING.md](ONBOARDING.md) (setup, chạy local, kiến trúc, bẫy hay gặp).
- **Quy ước code + nghiệp vụ bất biến:** [CLAUDE.md](CLAUDE.md).
- Tài liệu phương án: artifact **Phương Án Final 2027** (`U465vUT6dhjTCRN6DPXrV4`).
- Kiến trúc: 1 app Next.js, 3 vai theo route — CBNV `/c/[token]`, TBP `/tbp`, Admin `/admin/*`.
- Ghi qua Route Handlers (service role chỉ ở server); đọc qua Server Components + cache.

## Trạng thái

> Toàn bộ 7 bước **đã code xong** + đã **triển khai prod** (checkin.hasttech.app). Làm thêm (2026-12):
> rà soát bảo mật tổng thể — vá **F1** (dò PIN qua `change_pin` = migration `0014` **đã chạy**), **F2** (cron fail-closed),
> **F3** ("Chế độ triển khai" tự tắt sau 30'); rà **NSCL/Excel** (N1–N5); design pass CBNV/TBP/Admin.
> **Env Vercel đã đủ 6 biến** (Prod+Preview). Còn lại chủ yếu: **đối chiếu `shift_config` hệ cũ + verify thiết bị thật**.
> Báo cáo rà soát: [`RA_SOAT_TONG_THE_2026-12-03.md`](RA_SOAT_TONG_THE_2026-12-03.md).

| Bước | Nội dung | Trạng thái |
|---|---|---|
| **1** | Supabase mới + schema sạch (`supabase/migrations/` — `0001`→`0020`) | ✅ `0001`→`0019` đã chạy · ⏳ `0020` (siết RLS/bcrypt + `ngay_nghi_viec` + index nghỉ phép) **cần chạy tay** |
| 2 | Khung Next.js 15 (App Router) + `middleware.ts` phân vai TBP/Admin | ✅ Đã làm |
| 3 | CBNV `/c/[token]` (Hướng C): chấm công GPS, dữ liệu tháng (`/lich-su`), giải trình | ✅ Đã làm |
| 4 | Định danh: login Mã NV/PIN (`/api/nv-login` + bcrypt RPC) + bind thiết bị (TBP/Admin duyệt) | ✅ Đã làm |
| 5 | TBP: duyệt giải trình + lưới NSCL + Ký&Khóa + Xuất Excel (`xlsx`) | ✅ Đã làm |
| 6 | Admin: nhân viên/QR, log, lễ, ca, cấu hình, tài khoản, hướng dẫn, **Bảng công tháng** (thay "Sửa công ngày") | ✅ Đã làm |
| 7 | Vercel Cron nhắc nhở (`vercel.json` + `/api/cron/reminder`) + 4 Telegram + sync nghỉ phép (`/api/sync/nghi-phep`) | ✅ Đã làm |

> **Lưu ý khi dev:** đừng chạy `next build` khi đang `next dev` (chung thư mục `.next` → hỏng CSS / lỗi 500). Dừng dev trước khi build, hoặc chỉ dùng `tsc` để kiểm kiểu.

### Tinh chỉnh sau code-complete (UI/UX + nghiệp vụ nhỏ, đang tiếp diễn)
Ngoài 7 bước trên (xem git log để biết mới nhất). Đã làm:
- **Đăng nhập TBP/Admin:** redesign login + **"Ghi nhớ đăng nhập"** — `RememberGuard` dùng **heartbeat `localStorage['cc_seen']`** (mở tab mới KHÔNG bị đăng xuất oan).
- **Khu TBP:** khung chung `app/tbp/layout.tsx` + `tbp-header.tsx` (tab + chọn Tháng/Phòng, giữ `?m`/`?dept`), `loading.tsx`, **sticky** cả khối đầu trang (`StickyTop`), chuẩn hoá nghiệp vụ duyệt (chưa lý do → khoá 2 nút; bắt lý do từ chối; xác nhận Ký&Khóa), tách cột Ngày/Thứ, nút "Đồng ý/Từ chối tất cả" hiện mờ nhất quán PC/mobile.
- **Khu Admin:** sidebar gom **3 nhóm** + sub-tab theo route (`AdminTabs`); **Bảng công tháng** (`admin/bang-cong`, ma trận NV×ngày, bấm ô sửa công inline) **thay "Sửa công ngày"**; khuôn dashboard: KPI cards, chip pill, nút 3 cấp, menu "⋯" (PIN/Token), bỏ emoji/`alert()`.
- **Nghiệp vụ tháng mặc định:** `lib/view-month.ts` (`resolveViewMonth`) — mở màn (chưa chọn `?m`) ngày **≤ cutoff → tháng trước**, **> cutoff → tháng hiện tại**; cutoff = `view_cutoff_day` (Admin → Cấu hình, mặc định **10**, clamp 1–28). Áp: CBNV lịch sử + lương, TBP giải trình, NSCL, Admin Bảng công, Log.
- **Nền canvas** `/tbp` + `/admin`: teal nhạt `#d8eae6`.

> **✅ Giao diện đã chốt (2026-12):** khu Admin dùng **sidebar cobalt/accent + toolbar nút 3 cấp** (đã đạt chuẩn → **giữ nguyên**, xem CLAUDE.md); TBP/CBNV đã qua design pass (gộp xanh cobalt, D dịu, gom form Sửa, đồng nhất form Thêm/Sửa). **Đừng tự ý đại tu UI; hỏi trước khi đổi lớn.**

Chi tiết pattern: ONBOARDING.md §4b; quy ước: CLAUDE.md.

## Bước 1 — chạy migration

Thứ tự **bắt buộc** `0001 → 0020`:

| File | Nội dung |
|---|---|
| `0001_danh_muc.sql` | extension + bảng danh mục (employees, shift_config, holidays, guide, system_config, nscl_print_config) |
| `0002_van_hanh.sql` | logs, records, nscl_lock, device_bind, nghi_phep_dong_bo |
| `0003_chi_muc.sql` | index |
| `0004_grade_trigger.sql` | hàm chấm A/B/D + trigger tổng hợp (Smart-pick) |
| `0005_auth_roles.sql` | app_roles + helper RLS + RPC PIN/token |
| `0006_rls.sql` | bật RLS deny-public + policy SELECT |
| `0007_seed.sql` | seed shift_config, system_config, guide, cấu hình in |
| `0008_grants.sql` | cấp quyền cấp-bảng cho service_role/authenticated (BẮT BUỘC, nếu không API báo "permission denied") |
| `0009_fix_pin_searchpath.sql` | vá `search_path` cho RPC PIN/token (crypt/gen_salt ở schema `extensions`) |
| `0010_admin_set_day.sql` | RPC Admin sửa công 1 ngày (ghi đè giờ/điểm record) |
| `0011_moc_phan_ca_sang_in.sql` | đổi mốc **phân ca** "Vào sáng" `≤09:00` → `≤10:00` (chỉ 1 dòng, trigger `CREATE OR REPLACE`) |
| `0012_them_loai_ca.sql` | thêm loại ca (ngoại lệ) vào `shift_config` |
| `0013_chong_cham_ho_v2.sql` | siết chống chấm hộ: `must_change_pin` + throttle PIN (`pin_fail_count`/`pin_locked_until`), RPC `login_attempt`+`change_pin`, công tắc `enroll_auto_approve` |
| `0014_change_pin_throttle.sql` | vá `change_pin` **dùng chung throttle** với login (chống dò PIN né khóa tạm) — **đã chạy 2026-12-04** |
| `0015_salary_profile.sql` | "Lương dự tính": bảng `salary_profile` (CBNV tự nhập, RIÊNG TƯ — RLS không policy, chỉ service-role) + seed `system_config` công tắc + 3 hằng số thuế |
| `0016_pit_2026.sql` | UPDATE giảm trừ gia cảnh trong DB: bản thân 11tr→**15,5tr**, phụ thuộc 4,4tr→**6,2tr** (NQ 110/2025, từ 1/1/2026). Biểu 5 bậc (Luật 109/2025) nằm trong code `lib/salary.ts` |
| `0017_lunch_exempt_1200k.sql` | UPDATE miễn thuế ăn trưa trong DB: 730k→**1,2tr/tháng** (NĐ 253/2026/NĐ-CP, từ 1/7/2026) |
| `0018_history_min_month.sql` | seed `history_min_month` = '' (khóa lịch sử go-live). Go-live đổi `2027-01` ở Admin → CBNV+TBP không xem tháng trước mốc (Admin thoải mái) |
| `0019_system_downtime.sql` | bảng `system_downtime` (ngày sự cố hệ thống, RLS không policy) + cột `attendance_records.auto_downtime`. Admin khai ngày lỗi → tự điền giải trình "App lỗi" (chờ TBP duyệt) cho CBNV chưa chấm |
| `0020_security_ngay_nghi_viec.sql` | siết RLS/GRANT thu hồi `SELECT` trên `employees`/`device_bind` khỏi `authenticated` + nâng bcrypt cost 10 + cột `employees.ngay_nghi_viec` + index `(employee_id, ngay)` cho `nghi_phep_dong_bo` |

**Cách chạy** (1 trong 2):
- **Dashboard**: Supabase project mới → SQL Editor → dán & chạy từng file theo thứ tự.
- **CLI**: `supabase link` tới project mới rồi `supabase db push`.

**Sau khi chạy SQL:**
1. Authentication → Users → tạo tài khoản admin + TBP; rồi `INSERT INTO chamcong_app_roles ...` (xem cuối `0007_seed.sql`).
2. (DEV) tạo nhân viên test: `SELECT * FROM chamcong_create_employee('ST001','Nhân Viên Mẫu','Kinh doanh','1234');`

## ⚠️ Cần đối chiếu trước go-live
- **Ngưỡng `shift_config`** trong `0007_seed.sql` lấy từ `context/business_rules.md` của app cũ. Phải so lại với bảng `chamcong_shift_config` **LIVE** trên Supabase cũ phòng khi KTHC đã chỉnh.
- Ngưỡng **phân ca** (Vào sáng ≤10:00 sau `0011` / ≤12:45 / ≤15:00) và **Smart-pick** hardcode trong trigger — giữ nguyên.

## Quyết định đã chốt (Bước 1)
- Khóa nội bộ `employee_id`; `ma_nv` ST001–ST999 (Admin gán tay); `employee_name` denorm để hiển thị/Excel.
- PIN **4 số** ngẫu nhiên (bcrypt); `token` thu hồi được; `device_id` token/thiết-bị do server cấp.
- TBP/Admin dùng Supabase Auth; CBNV định danh token-path + PIN (xử lý ở server).
- RLS deny-public: mọi GHI qua service role; không migrate dữ liệu 2026.

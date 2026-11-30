# Thiết kế nút (thực tế trong code) — App Chấm Công 2027

> Ghi lại hệ nút ĐANG dùng trong `app/globals.css` để **đồng bộ hóa admin PC** theo đúng chuẩn đã chốt ở trang TBP. Khác với [DESIGN_SYSTEM_SPEC.md](../DESIGN_SYSTEM_SPEC.md) (bản portable, mô tả hệ cva lý tưởng) — file này là **hiện trạng CSS class thật**.

## 1. Phân cấp theo NGỮ CẢNH (không theo tên class)

| Cấp | Dùng ở | Chiều cao | Font | Ghi chú |
|---|---|---|---|---|
| **Ngoài bảng** (toolbar, standalone, dialog) | Thêm tài khoản/nhân viên, Lưu, Hủy dialog, Quản trị… | **34px** | 13px | CHUẨN. `padding 0 12–14px`, `radius 8px` |
| **Trong bảng** (ô `td`) | Vai/Mật khẩu/Xóa/Sửa/QR · Đồng ý/Từ chối/Hủy · Duyệt thiết bị | **28px** (PC) | 12.5px → **11.5px nếu kiểu mềm** | `radius 8px`. **Mobile giữ nút to** (thẻ TBP 38px full-width) |
| **Micro trong bảng** | Bảng công tháng | **26px** | — | class `.bc-cellbtn` — để riêng |
| **Điều hướng** | Chuyển tháng | **36px** | — | class `.ls-navbtn` — dùng chung CBNV, để riêng |

Rule thu nhỏ nút trong bảng (đã có):
```css
.admin-content .ls-table td button,
.tbp-page .ls-table td button { height: 28px; padding: 0 10px; font-size: 12.5px; }
```

## 2. Kiểu MỀM cho nút hành động TRONG BẢNG (chuẩn đã chốt ở TBP)

Nút hành động trong bảng = **chip mềm**: nền `*-weak` + chữ màu + viền nhạt (hài hòa với badge "Chờ"), KHÔNG tô đặc rực. `font 11.5px · weight 400 (normal — đỡ nặng) · icon 14px · height 28px (PC)`.

| Hành động | Nền | Chữ | Viền | Hover |
|---|---|---|---|---|
| **Đồng ý / xác nhận** (ok) | `--good-weak` `#e3f3e8` | `--ok` `#16a34a` | `#bfe3cd` | `#d4ecdd` |
| **Từ chối / Xóa** (danger) | `--bad-weak` `#fbe5e3` | `--err` `#ef4444` | `#f2c7c4` | `#f8d7d4` |
| **Trung tính** (Hủy/Sửa/Vai/QR…) | `#eef1f5` | `--muted` | `--border` | `#e4e8ee` |

Mẫu đã làm cho TBP (`app/globals.css`, scope `.tbp-page .ls-table td.tbp-act`):
```css
.tbp-page .ls-table td.tbp-act .btn-approve,
.tbp-page .ls-table td.tbp-act .btn-reject {
  font-size: 11.5px; font-weight: 400;
  background: var(--good-weak, #e3f3e8); color: var(--ok); border: 1px solid #bfe3cd;
}
.tbp-page .ls-table td.tbp-act .btn-reject { background: var(--bad-weak, #fbe5e3); color: var(--err); border-color: #f2c7c4; }
.tbp-page .ls-table td.tbp-act .btn-undo   { background: #eef1f5; color: var(--muted); border: 1px solid var(--border); }
/* + :hover tương ứng; svg -> width/height 14px */
```

## 3. Nút ĐẶC (solid) giữ nguyên — KHÔNG đổi sang mềm

- `.btn` / `.btn-pri` — **chính, accent xanh đặc** (Thêm…, Lưu, nút chính dialog). 34px.
- Nút **batch** "Đồng ý/Từ chối tất cả" (`.tbp-batch`) — giữ tô đặc để nổi là CTA chính.
- CBNV `.cc-*` — **tuyệt đối không đụng**.

## 4. TODO — Đồng bộ ADMIN PC (việc kế tiếp)

Admin bảng hiện dùng **class dùng chung** nhưng CHƯA có kiểu mềm:
- `.btn-undo` → Vai · Mật khẩu · Sửa · QR · ⋯ (trung tính)
- `.btn-reject-ol` → Xóa (danger)
- `.btn-approve` / `.btn-reject` → Duyệt thiết bị Đồng ý/Từ chối (ok/danger)

**Cần làm:** thêm rule song song, **scope `.admin-content .ls-table td`** (như TBP scope `.tbp-page … td.tbp-act`), map:
- Trung tính (btn-undo) → chip xám `#eef1f5`.
- Danger (btn-reject-ol, btn-reject) → chip đỏ nhạt.
- OK (btn-approve) → chip xanh nhạt.
- `font 11.5 · icon 14`, **giữ height** (mobile card không bị thu nhỏ).

**Lưu ý quan trọng:**
- `.btn-undo/.btn-reject-ol/.btn-approve/.btn-reject` **dùng chung TBP + admin + ngoài bảng** → **chỉ override trong scope bảng admin**, KHÔNG sửa class gốc (sẽ ảnh hưởng nút ngoài bảng như "In tất cả QR", toolbar).
- Giữ `.btn-pri` ("+ Thêm…") đặc.
- CLAUDE.md: *"KHÔNG đại tu admin UI khi chưa hỏi"* — việc này **đã được chủ dự án yêu cầu** (đồng bộ nút), chỉ làm đúng phạm vi nút, không đổi layout.

## 5. Tham chiếu mã màu (`:root` trong globals.css)
`--ok #16a34a` · `--ok-weak/good-weak #dcfce7/#e3f3e8` · `--err #ef4444` · `--err-weak/bad-weak #fee2e2/#fbe5e3` · `--warn #b45309` · `--accent #2563eb` · `--border` (slate-200) · `--muted` (slate).

'use client';

import { useCallback, useEffect, useState } from 'react';
import { Icon } from '@/app/_components/icons';
import {
  computeSalary,
  PIT_BRACKETS,
  PIT_LABEL,
  LAW_LUNCH,
  LAW_DEDUCT,
  DEFAULT_LUNCH_EXEMPT,
  DEFAULT_SELF_DEDUCTION,
  DEFAULT_DEPENDENT_DEDUCTION,
  type SalaryInputs,
  type SalaryTax,
} from '@/lib/salary';

const pad = (n: number) => String(n).padStart(2, '0');
// `|| 0` chuẩn hóa -0 -> 0 để không bao giờ hiện "-0đ".
const vnd = (n: number) => (Math.round(n) || 0).toLocaleString('vi-VN') + 'đ';
// Số ngày công: tối đa 1 chữ số thập phân, dấu phẩy kiểu VN (13,5 · 23).
const fmtCong = (n: number) => {
  const r = Math.round(n * 10) / 10;
  return (Number.isInteger(r) ? String(r) : r.toFixed(1)).replace('.', ',');
};
// Nhóm ngăn nghìn (#.###) cho ô nhập tiền.
const groupInt = (s: string) => {
  const d = (s || '').replace(/\D/g, '');
  return d ? Number(d).toLocaleString('vi-VN') : '';
};

// HDS = hệ số tháng (quanh 0,9–1,0). Dùng thanh trượt 0,5–1,5 bước 0,05 -> KHÔNG thể gõ nhầm 9 thay 0,9.
const HDS_MIN = 0.5;
const HDS_MAX = 1.5;
const HDS_STEP = 0.05;
const clampHds = (n: number) => {
  if (!Number.isFinite(n)) return 1;
  const stepped = Math.round(n / HDS_STEP) * HDS_STEP;
  return Number(Math.min(HDS_MAX, Math.max(HDS_MIN, stepped)).toFixed(2));
};

// Nhãn khoảng thu nhập của từng bậc thuế, render từ PIT_BRACKETS (nguồn chân lý).
const trieu = (n: number) => (n / 1_000_000).toLocaleString('vi-VN');
const bracketLabel = (i: number) => {
  const b = PIT_BRACKETS[i];
  const prev = i > 0 ? PIT_BRACKETS[i - 1].upTo : 0;
  if (i === 0 && b.upTo != null) return `Đến ${trieu(b.upTo)} triệu`;
  if (b.upTo == null) return `Trên ${trieu(prev ?? 0)} triệu`;
  return `Trên ${trieu(prev ?? 0)} – ${trieu(b.upTo)} triệu`;
};

// Khuyến cáo A — vàng cảnh báo, đủ răn đe (dùng SVG icon đồng bộ, không emoji).
const DISCLAIMER = (
  <>
    <Icon name="alert" size={15} className="cc-salary-warn-ic" />
    <span>
      Số liệu <b>tạm tính, chỉ để tham khảo</b> từ dữ liệu bạn tự kê khai.{' '}
      <b>Không phải bảng lương chính thức</b> và không có giá trị pháp lý, khiếu nại.
    </span>
  </>
);

interface ClientProfile {
  luongCoBan: number;
  luongViTri: number;
  nsclGoc: number;
  hoTroDienThoai: number;
  donGiaAnTrua: number;
  soNguoiPhuThuoc: number;
  hds: number;
  hasData: boolean;
}
interface ApiData {
  inputs: SalaryInputs;
  profile: ClientProfile;
  tax: SalaryTax;
}

type Kind = 'money' | 'int' | 'decimal';
const FIELDS: { key: keyof ClientProfile; label: string; kind: Kind; hint?: string }[] = [
  { key: 'luongCoBan', label: 'Lương cơ bản (tháng)', kind: 'money' },
  { key: 'luongViTri', label: 'Lương vị trí (tháng)', kind: 'money' },
  { key: 'nsclGoc', label: 'Lương NSCL gốc (tháng)', kind: 'money' },
  { key: 'hoTroDienThoai', label: 'Hỗ trợ điện thoại', kind: 'money' },
  { key: 'donGiaAnTrua', label: 'Đơn giá ăn trưa / ngày', kind: 'money' },
  { key: 'soNguoiPhuThuoc', label: 'Số người phụ thuộc', kind: 'int' },
  { key: 'hds', label: 'HDS công ty', kind: 'decimal', hint: 'mặc định 1,0' },
];

export default function SalaryCard({
  token,
  year,
  month,
  open,
  onToggle,
}: {
  token: string;
  year: number;
  month: number;
  open: boolean;
  onToggle: () => void;
}) {
  const [data, setData] = useState<ApiData | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [taxModalOpen, setTaxModalOpen] = useState(false); // khối "Thuế TNCN được tính thế nào?" (modal)
  const [bhxhNoteOpen, setBhxhNoteOpen] = useState(false); // chú thích luật BHXH (xổ dưới dòng)
  const [progNoteOpen, setProgNoteOpen] = useState(true); // chú thích cách tính điểm lũy tiến — MẶC ĐỊNH XỔ để CBNV đọc ngay (bấm (i) để thu lại)

  const load = useCallback(async () => {
    setLoading(true);
    setErr(null);
    try {
      const res = await fetch(`/api/c/${token}/salary?m=${year}-${pad(month)}`);
      if (!res.ok) {
        setErr('Chưa tải được dữ liệu lương.');
        return;
      }
      setData((await res.json()) as ApiData);
    } catch {
      setErr('Lỗi mạng.');
    } finally {
      setLoading(false);
    }
  }, [token, year, month]);

  // Tải khi mở (lazy) và khi đổi tháng lúc đang mở.
  useEffect(() => {
    if (open) load();
  }, [open, load]);

  // Mỗi lần MỞ lại card -> xổ lại ghi chú điểm (thân card unmount khi thu gọn,
  // nhưng state ở cha vẫn sống; reset để CBNV luôn đọc ghi chú khi mở lại).
  useEffect(() => {
    if (open) setProgNoteOpen(true);
  }, [open]);

  function openForm() {
    if (!data) return;
    const p = data.profile;
    setForm({
      luongCoBan: groupInt(String(p.luongCoBan || '')),
      luongViTri: groupInt(String(p.luongViTri || '')),
      nsclGoc: groupInt(String(p.nsclGoc || '')),
      hoTroDienThoai: groupInt(String(p.hoTroDienThoai || '')),
      donGiaAnTrua: groupInt(String(p.donGiaAnTrua || '')),
      soNguoiPhuThuoc: String(p.soNguoiPhuThuoc || 0),
      hds: String(p.hds || 1),
    });
    setErr(null);
    setFormOpen(true);
  }

  function onField(kind: Kind, key: string, v: string) {
    const nv = kind === 'money' ? groupInt(v) : kind === 'int' ? v.replace(/\D/g, '') : v.replace(/[^\d.,]/g, '');
    setForm((s) => ({ ...s, [key]: nv }));
  }

  async function save() {
    setSaving(true);
    setErr(null);
    const num = (s: string) => Number((s || '').replace(/\./g, '').replace(',', '.').replace(/[^\d.]/g, '')) || 0;
    const payload = {
      luongCoBan: num(form.luongCoBan),
      luongViTri: num(form.luongViTri),
      nsclGoc: num(form.nsclGoc),
      hoTroDienThoai: num(form.hoTroDienThoai),
      donGiaAnTrua: num(form.donGiaAnTrua),
      soNguoiPhuThuoc: num(form.soNguoiPhuThuoc),
      // HDS là thập phân -> KHÔNG dùng num() (num() bỏ dấu "." sẽ biến 0.9 thành 9). Dùng slider nên luôn hợp lệ.
      hds: clampHds(Number(String(form.hds ?? '1').replace(',', '.'))),
    };
    try {
      const res = await fetch(`/api/c/${token}/salary`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || j?.error) {
        setErr(j?.error || 'Lưu thất bại.');
        return;
      }
      setData((prev) => (prev ? { ...prev, profile: j.profile as ClientProfile } : prev));
      setFormOpen(false);
    } catch {
      setErr('Lỗi mạng khi lưu.');
    } finally {
      setSaving(false);
    }
  }

  const hdsNum = clampHds(Number(String(form.hds ?? '1').replace(',', '.')));
  const setHds = (n: number) => setForm((s) => ({ ...s, hds: String(clampHds(n)) }));

  const hasSalaryData =
    !!data?.profile.hasData &&
    (data.profile.luongCoBan > 0 ||
      data.profile.luongViTri > 0 ||
      data.profile.nsclGoc > 0 ||
      data.profile.hoTroDienThoai > 0 ||
      data.profile.donGiaAnTrua > 0);

  const r =
    data && hasSalaryData
      ? computeSalary(
          {
            luongCoBan: data.profile.luongCoBan,
            luongViTri: data.profile.luongViTri,
            nsclGoc: data.profile.nsclGoc,
            hoTroDienThoai: data.profile.hoTroDienThoai,
            donGiaAnTrua: data.profile.donGiaAnTrua,
            soNguoiPhuThuoc: data.profile.soNguoiPhuThuoc,
            hds: data.profile.hds,
          },
          data.tax,
          data.inputs,
        )
      : null;

  return (
    <div className="cc-salary">
      <button type="button" className="cc-salary-toggle" onClick={onToggle} aria-expanded={open}>
        <span className="cc-salary-title">
          <Icon name="sheet" size={16} /> Lương dự tính
        </span>
        <span className="cc-salary-chev">
          {open ? 'Thu gọn' : 'Xem'} <Icon name={open ? 'chevUp' : 'chevDown'} size={18} />
        </span>
      </button>

      {open && (
        <div className="cc-salary-body">
          <div className="cc-salary-monthrow">
            <span className="muted">Tháng {month}/{year}</span>
            {data && (
              <button type="button" className="cc-salary-edit" onClick={openForm}>
                <Icon name="pencil" size={14} /> {hasSalaryData ? 'Sửa' : 'Nhập'} thông tin
              </button>
            )}
          </div>

          <div className="cc-salary-warn">{DISCLAIMER}</div>

          {loading ? (
            <p className="muted" style={{ textAlign: 'center', padding: '8px 0' }}>Đang tính…</p>
          ) : err ? (
            <p className="cc-salary-err">{err}</p>
          ) : !hasSalaryData ? (
            <div className="cc-salary-empty">
              <Icon name="info" size={15} className="cc-salary-empty-ic" />
              <span>
                Chưa có số liệu lương để tính. Bấm <b>“Nhập thông tin”</b> ở góc trên để tự kê khai và xem lương dự tính
                (dữ liệu riêng tư, chỉ mình bạn xem được).
              </span>
            </div>
          ) : r ? (
            <>
              <div className="cc-salary-prog">
                Công tính lương: <b>{fmtCong(r.congThucTe)}</b> / {r.congChuan}{' '}
                {r.ratio < 1 && <span>(lũy tiến tới hôm nay)</span>}
              </div>
              <div className="cc-salary-rows">
                <div className="cc-salary-row">
                  <span className="cc-salary-row-l">
                    Điểm NSCL
                    <button
                      type="button"
                      className="cc-salary-i"
                      onClick={() => setProgNoteOpen((o) => !o)}
                      aria-label="Cách tính điểm lũy tiến"
                      aria-expanded={progNoteOpen}
                    >
                      <Icon name="info" size={14} />
                    </button>
                  </span>
                  <span>
                    {r.diem.toLocaleString('vi-VN')} / {r.diemChuan.toLocaleString('vi-VN')}
                  </span>
                </div>
                {progNoteOpen && (
                  <p className="cc-salary-note">
                    Lương lũy tiến tạm tính theo ngày <b>đủ công</b> (A cả 4 ca) hoặc ngày có B/D <b>đã giải trình</b>{' '}
                    (chưa cần TBP duyệt). Ngày có B/D <b>chưa giải trình tạm tính 0 điểm</b> — hãy giải trình sớm để số
                    liệu sát thực tế.
                  </p>
                )}
                <Row l="Lương cơ bản" v={r.coBan} />
                <Row l="Lương vị trí" v={r.viTri} />
                <Row l="Lương NSCL" v={r.nscl} />
                <Row l="Lương ngày nghỉ phép/lễ" v={r.nghiPhepLe} />
                <Row l="Hỗ trợ ăn trưa" v={r.anTrua} />
                <Row l="Hỗ trợ điện thoại" v={r.dienThoai} />
                <Row l="Tổng lương (gộp)" v={r.gross} strong />
                <Row
                  l="Trừ BHXH/BHYT/BHTN (10,5%)"
                  v={-r.bh}
                  onInfo={() => setBhxhNoteOpen((o) => !o)}
                  infoOpen={bhxhNoteOpen}
                />
                {bhxhNoteOpen && (
                  <p className="cc-salary-note">
                    Theo Luật Bảo hiểm xã hội 2024 (hiệu lực từ 01/7/2025), người lao động thuộc diện đóng BHXH bắt buộc
                    không phải đóng BHXH tháng đó nếu không làm việc và không hưởng tiền lương từ 14 ngày làm việc trở lên
                    trong tháng.
                  </p>
                )}
                <Row l="Thuế TNCN (ước tính)" v={-r.thue} onInfo={() => setTaxModalOpen(true)} />
              </div>
              <div className="cc-salary-net">
                <span>Còn nhận (dự tính)</span>
                <b>{vnd(r.net)}</b>
              </div>
            </>
          ) : null}
        </div>
      )}

      {formOpen && (
        <div className="cc-dlg-overlay">
          <div className="cc-dlg" style={{ textAlign: 'left', maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Thông tin lương của tôi</h3>
            <div className="cc-salary-warn" style={{ marginBottom: 10 }}>{DISCLAIMER}</div>
            <div className="cc-salary-form">
              {FIELDS.filter((f) => f.key !== 'hds').map((f) => (
                <label key={f.key}>
                  {f.label} {f.hint && <span className="muted">({f.hint})</span>}
                  <input
                    className="field"
                    type="text"
                    inputMode={f.kind === 'decimal' ? 'decimal' : 'numeric'}
                    value={form[f.key] ?? ''}
                    onChange={(e) => onField(f.kind, f.key, e.target.value)}
                  />
                </label>
              ))}
              <label>
                HDS công ty <span className="muted">(hệ số tháng, 0,5–1,5)</span>
                <div className="cc-hds-ctrl">
                  <button
                    type="button"
                    className="cc-hds-btn"
                    aria-label="Giảm HDS"
                    onClick={() => setHds(hdsNum - HDS_STEP)}
                  >
                    −
                  </button>
                  <input
                    type="range"
                    className="cc-hds-range"
                    min={HDS_MIN}
                    max={HDS_MAX}
                    step={HDS_STEP}
                    value={hdsNum}
                    onChange={(e) => setHds(Number(e.target.value))}
                  />
                  <button
                    type="button"
                    className="cc-hds-btn"
                    aria-label="Tăng HDS"
                    onClick={() => setHds(hdsNum + HDS_STEP)}
                  >
                    +
                  </button>
                  <span className="cc-hds-val">{hdsNum.toLocaleString('vi-VN')}</span>
                </div>
              </label>
            </div>

            {err && <p className="cc-salary-err">{err}</p>}
            <div className="cc-dlg-btns">
              <button className="btn" disabled={saving} onClick={save}>
                {saving ? 'Đang lưu…' : 'Lưu'}
              </button>
              <button className="btn cc-btn-ghost" disabled={saving} onClick={() => setFormOpen(false)}>
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}

      {taxModalOpen && (
        <div className="cc-dlg-overlay" onClick={() => setTaxModalOpen(false)}>
          <div className="cc-dlg" style={{ textAlign: 'left', maxWidth: 380 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0, display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Icon name="info" size={16} /> Thuế TNCN được tính thế nào?
            </h3>
            <div className="cc-tax-body" style={{ border: 0, padding: 0 }}>
              <ul className="cc-tax-list">
                <li>
                  Thu nhập chịu thuế = tổng lương − BHXH/BHYT/BHTN (10,5%) − phần ăn trưa được miễn (tối đa{' '}
                  {vnd(data?.tax.lunchExempt ?? DEFAULT_LUNCH_EXEMPT)}/tháng theo {LAW_LUNCH}).
                </li>
                <li>
                  Trừ giảm trừ gia cảnh: bản thân {vnd(data?.tax.selfDeduction ?? DEFAULT_SELF_DEDUCTION)} + mỗi người phụ
                  thuộc {vnd(data?.tax.dependentDeduction ?? DEFAULT_DEPENDENT_DEDUCTION)} ({LAW_DEDUCT}).
                </li>
                <li>Phần còn lại áp biểu thuế lũy tiến bên dưới.</li>
                <li>
                  App ước tính dựa trên số liệu bạn đã nhập; thu nhập khác ngoài bảng lương (thưởng, phụ cấp…) hoặc cách
                  tính lũy kế cả năm sẽ làm mức thuế thực tế thay đổi.
                </li>
              </ul>
              <div className="cc-tax-bracket-label">{PIT_LABEL}</div>
              <table className="cc-tax-table">
                <tbody>
                  {PIT_BRACKETS.map((b, i) => (
                    <tr key={i}>
                      <td>{bracketLabel(i)}</td>
                      <td>{Math.round(b.rate * 100)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="cc-tax-note">
                * “Lũy tiến từng phần”: mỗi bậc chỉ tính trên phần thu nhập rơi vào bậc đó, không phải cả số nhân một thuế
                suất.
              </p>
              <p className="cc-tax-note">* Biểu thuế có thể thay đổi theo quy định hiện hành.</p>
            </div>
            <div className="cc-dlg-btns">
              <button className="btn cc-btn-ghost" onClick={() => setTaxModalOpen(false)}>
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({
  l,
  v,
  strong,
  onInfo,
  infoOpen,
}: {
  l: string;
  v: number;
  strong?: boolean;
  onInfo?: () => void;
  infoOpen?: boolean;
}) {
  return (
    <div className={`cc-salary-row${strong ? ' is-strong' : ''}`}>
      <span className="cc-salary-row-l">
        {l}
        {onInfo && (
          <button
            type="button"
            className="cc-salary-i"
            onClick={onInfo}
            aria-label="Giải thích"
            aria-expanded={infoOpen}
          >
            <Icon name="info" size={14} />
          </button>
        )}
      </span>
      <span>{vnd(v)}</span>
    </div>
  );
}

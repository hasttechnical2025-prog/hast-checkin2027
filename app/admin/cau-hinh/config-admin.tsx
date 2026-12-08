'use client';

import PcHint from '@/app/admin/_components/pc-hint';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/app/_components/icons';

// Nhóm nghìn kiểu VN cho ô nhập số tiền (hiển thị "1.200.000"); state giữ SỐ THUẦN.
const groupVn = (s: string | undefined) => {
  const d = String(s ?? '').replace(/\D/g, '');
  return d ? Number(d).toLocaleString('vi-VN') : '';
};

const DEFAULT_PRINT = {
  fontName: 11,
  fontData: 11,
  rowHeight: 30,
  colorSat: '#BFBFBF',
  colorSun: '#A6A6A6',
  colorHoliday: '#D9D9D9',
};

export default function ConfigAdmin({
  config,
  printConfig,
}: {
  config: Record<string, string>;
  printConfig: Record<string, string | number>;
}) {
  const router = useRouter();
  const [c, setC] = useState<Record<string, string>>(() => {
    const init = { ...config };
    // Chế độ triển khai đã hết hạn -> coi như TẮT (khỏi lưu lại vô tình bật lại).
    const untilMs = Date.parse(init.enroll_auto_approve_until || '');
    if (init.enroll_auto_approve === 'true' && !(Number.isFinite(untilMs) && untilMs > Date.now())) {
      init.enroll_auto_approve = 'false';
    }
    return init;
  });
  const [p, setP] = useState<Record<string, string | number>>({ ...DEFAULT_PRINT, ...printConfig });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const set = (k: string, v: string) => setC((prev) => ({ ...prev, [k]: v }));
  const setP2 = (k: string, v: string | number) => setP((prev) => ({ ...prev, [k]: v }));
  const bool = (k: string) => c[k] === 'true';

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ config: c, printConfig: p }),
      });
      const j = await res.json();
      setMsg(!res.ok || j.error ? { ok: false, text: j.error || 'Lỗi' } : { ok: true, text: 'Đã lưu cấu hình.' });
      if (res.ok && !j.error) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PcHint />
      <div className="card hide-mobile" style={{ marginBottom: 14 }}>
        <h3 style={{ marginTop: 0 }}>Công ty</h3>
        <label>Tên công ty (banner CBNV)
          <input className="field" value={c.company_name || ''} onChange={(e) => set('company_name', e.target.value)} />
        </label>
        <label style={{ display: 'block', marginTop: 8 }}>Tên văn phòng
          <input className="field" value={c.office_name || ''} onChange={(e) => set('office_name', e.target.value)} />
        </label>
        <label style={{ display: 'block', marginTop: 8 }}>Địa chỉ
          <input className="field" value={c.company_address || ''} onChange={(e) => set('company_address', e.target.value)} />
        </label>
      </div>

      <div className="card hide-mobile" style={{ marginBottom: 14 }}>
        <h3 style={{ marginTop: 0 }}>GPS &amp; phạm vi</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <label>Vĩ độ (lat)
            <input className="field" value={c.office_lat || ''} onChange={(e) => set('office_lat', e.target.value)} />
          </label>
          <label>Kinh độ (lng)
            <input className="field" value={c.office_lng || ''} onChange={(e) => set('office_lng', e.target.value)} />
          </label>
          <label>Bán kính hợp lệ (m)
            <input className="field" type="number" value={c.office_radius || ''} onChange={(e) => set('office_radius', e.target.value)} />
          </label>
          <label>Khoảng cách tối đa (m)
            <input className="field" type="number" value={c.max_distance || ''} onChange={(e) => set('max_distance', e.target.value)} />
          </label>
          <label>GPS hết hạn (ms)
            <input className="field" type="number" value={c.gps_expire_ms || ''} onChange={(e) => set('gps_expire_ms', e.target.value)} />
          </label>
        </div>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3 style={{ marginTop: 0 }}>Công tắc</h3>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <input type="checkbox" checked={bool('allow_holiday')} onChange={(e) => set('allow_holiday', e.target.checked ? 'true' : 'false')} />
          Cho phép chấm công ngày nghỉ (T7/CN/lễ)
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
          <input type="checkbox" checked={bool('allow_multiple')} onChange={(e) => set('allow_multiple', e.target.checked ? 'true' : 'false')} />
          Cho phép chấm trùng ca (bỏ cảnh báo)
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
          <input type="checkbox" checked={(c.leave_symbol_mode || 'merged') !== 'split'} onChange={(e) => set('leave_symbol_mode', e.target.checked ? 'merged' : 'split')} />
          Gộp nghỉ ốm vào phép (ký hiệu P; bỏ tick = tách Ô)
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
          <input type="checkbox" checked={bool('require_mobile')} onChange={(e) => set('require_mobile', e.target.checked ? 'true' : 'false')} />
          Chỉ cho chấm công trên điện thoại (khóa PC)
        </label>
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
          <input type="checkbox" checked={bool('enroll_auto_approve')} onChange={(e) => set('enroll_auto_approve', e.target.checked ? 'true' : 'false')} />
          Chế độ triển khai — tự duyệt mọi thiết bị mới
        </label>
        {bool('enroll_auto_approve') && (
          <p className="err" style={{ marginTop: 6 }}>
            ⚠️ Đang BẬT: mọi thiết bị đăng nhập sẽ tự được duyệt (tạm bỏ chống chấm hộ). <b>Tự động TẮT sau 30 phút</b> kể từ lúc bấm Lưu (phòng khi quên tắt). CHỈ bật khi đang đăng ký máy cho nhân viên.
          </p>
        )}
        <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
          <input type="checkbox" checked={bool('salary_estimate_enabled')} onChange={(e) => set('salary_estimate_enabled', e.target.checked ? 'true' : 'false')} />
          Bật chức năng “Lương dự tính” (CBNV tự tính tham khảo)
        </label>

        <label style={{ display: 'block', marginTop: 12 }}>Khóa lịch sử trước tháng (YYYY-MM)
          <input
            className="field"
            value={c.history_min_month || ''}
            onChange={(e) => set('history_min_month', e.target.value.trim())}
            placeholder="để trống = không giới hạn (đang test)"
          />
        </label>
        <p className="muted" style={{ marginTop: 6 }}>
          CBNV &amp; TBP không xem/cuộn được các tháng <b>trước</b> mốc này (Admin xem thoải mái). Go-live điền <b>2027-01</b>;
          để trống khi còn test. Sai định dạng (khác <code>YYYY-MM</code>) sẽ bị bỏ qua = không giới hạn.
        </p>

        <label style={{ display: 'block', marginTop: 12 }}>Ngày chuyển sang tháng mới (mặc định)
          <input
            className="field"
            type="number"
            min={1}
            max={28}
            value={c.view_cutoff_day ?? ''}
            onChange={(e) => set('view_cutoff_day', e.target.value)}
            placeholder="10"
            style={{ maxWidth: 120 }}
          />
        </label>
        <p className="muted" style={{ marginTop: 6 }}>
          Mở màn (chưa chọn tháng): ngày <b>≤ số này</b> → mặc định hiện <b>tháng trước</b> (còn đang chốt); từ <b>ngày sau đó</b> → tháng hiện tại.
          Chỉ đổi tháng mở mặc định — <b>không</b> ảnh hưởng dữ liệu/điểm/lương; vẫn bấm ‹ › xem tháng khác. Mặc định <b>10</b>; hợp lệ 1–28 (hạ thấp dễ khiến quên chốt tháng cũ).
        </p>
      </div>

      <div className="card" style={{ marginBottom: 14 }}>
        <h3 style={{ marginTop: 0 }}>Thuế TNCN — tham số “Lương dự tính”</h3>
        <div className="admin-tax-grid">
          <label>Miễn thuế ăn trưa / tháng
            <input className="field" type="text" inputMode="numeric" value={groupVn(c.tax_lunch_exempt)} onChange={(e) => set('tax_lunch_exempt', e.target.value.replace(/\D/g, ''))} placeholder="1.200.000" />
          </label>
          <label>Giảm trừ bản thân
            <input className="field" type="text" inputMode="numeric" value={groupVn(c.tax_self_deduction)} onChange={(e) => set('tax_self_deduction', e.target.value.replace(/\D/g, ''))} placeholder="15.500.000" />
          </label>
          <label>Giảm trừ / người phụ thuộc
            <input className="field" type="text" inputMode="numeric" value={groupVn(c.tax_dependent_deduction)} onChange={(e) => set('tax_dependent_deduction', e.target.value.replace(/\D/g, ''))} placeholder="6.200.000" />
          </label>
        </div>
        <p className="muted" style={{ marginTop: 8 }}>Miễn thuế ăn trưa 1.200.000đ/tháng (NĐ 253/2026/NĐ-CP, từ 1/7/2026). Giảm trừ gia cảnh 15.500.000đ bản thân + 6.200.000đ/người phụ thuộc (NQ 110/2025, từ 1/1/2026). Biểu thuế 5 bậc (Luật 109/2025).</p>
      </div>

      <div className="card hide-mobile" style={{ marginBottom: 14 }}>
        <h3 style={{ marginTop: 0 }}>Bản in NSCL</h3>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 10 }}>
          <label>Cỡ chữ tên
            <input className="field" type="number" value={p.fontName} onChange={(e) => setP2('fontName', Number(e.target.value))} />
          </label>
          <label>Cỡ chữ điểm
            <input className="field" type="number" value={p.fontData} onChange={(e) => setP2('fontData', Number(e.target.value))} />
          </label>
          <label>Cao dòng (px)
            <input className="field" type="number" value={p.rowHeight} onChange={(e) => setP2('rowHeight', Number(e.target.value))} />
          </label>
          <label>Màu Thứ 7
            <input className="field" type="color" value={String(p.colorSat)} onChange={(e) => setP2('colorSat', e.target.value)} />
          </label>
          <label>Màu Chủ nhật
            <input className="field" type="color" value={String(p.colorSun)} onChange={(e) => setP2('colorSun', e.target.value)} />
          </label>
          <label>Màu ngày lễ
            <input className="field" type="color" value={String(p.colorHoliday)} onChange={(e) => setP2('colorHoliday', e.target.value)} />
          </label>
        </div>
      </div>

      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <button className="btn" disabled={busy} onClick={save}>{busy ? 'Đang lưu…' : 'Lưu cấu hình'}</button>
        {msg && (
          <span className={`badge ${msg.ok ? 'badge-ok' : 'badge-no'}`}>
            <Icon name={msg.ok ? 'check' : 'x'} size={13} /> {msg.text}
          </span>
        )}
      </div>
    </>
  );
}

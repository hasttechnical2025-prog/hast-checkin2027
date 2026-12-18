'use client';

import PcHint from '@/app/admin/_components/pc-hint';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import QrCode from '@/app/_components/QrCode';
import DateField from '@/app/_components/DateField';
import { useConfirm } from '@/lib/confirm';
import { Icon } from '@/app/_components/icons';

export interface Emp {
  id: number;
  maNv: string;
  name: string;
  department: string;
  role: string;
  loaiCa: string;
  status: string;
  email: string;
  telegram: string;
  ngayVaoLam: string;
  ngayNghiViec: string;
  mienChamCong: boolean;
  token: string;
}

const LOAI_CA: Record<string, string> = {
  tieu_chuan: 'Tiêu chuẩn',
  ngoai_le_1: 'Ngoại lệ 1',
  ngoai_le_2: 'Ngoại lệ 2',
};

type FormState = Omit<Emp, 'token' | 'id'> & { id: number | null };

const EMPTY: FormState = {
  id: null,
  maNv: '',
  name: '',
  department: '',
  role: 'CBNV',
  loaiCa: 'tieu_chuan',
  status: 'Đang làm việc',
  email: '',
  telegram: '',
  ngayVaoLam: '',
  ngayNghiViec: '',
  mienChamCong: false,
};

export default function EmployeesAdmin({
  initial,
  departments,
  shiftTypes,
}: {
  initial: Emp[];
  departments: string[];
  shiftTypes: { key: string; label: string }[];
}) {
  const router = useRouter();
  const loaiCaLabel = (k: string) => shiftTypes.find((t) => t.key === k)?.label || LOAI_CA[k] || k;
  const confirm = useConfirm();
  const [q, setQ] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [qrEmp, setQrEmp] = useState<Emp | null>(null);
  const [actionEmp, setActionEmp] = useState<Emp | null>(null);
  const [result, setResult] = useState<{ title: string; lines: string[] } | null>(null);
  const [genericQr, setGenericQr] = useState(false);

  const shown = initial.filter(
    (e) => !q || e.name.toLowerCase().includes(q.toLowerCase()) || e.maNv.toLowerCase().includes(q.toLowerCase()),
  );

  const kTong = initial.length;
  const kLam = initial.filter((e) => e.status === 'Đang làm việc').length;
  const kNghi = kTong - kLam;

  function origin() {
    return typeof window !== 'undefined' ? window.location.origin : '';
  }

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/admin/employee', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await res.json();
    if (!res.ok || j.error) throw new Error(j.error || 'Lỗi');
    return j;
  }

  async function submit() {
    if (!form) return;
    setErr(null);
    setBusy(true);
    try {
      if (form.id == null) {
        const j = await post({
          op: 'create',
          ma_nv: form.maNv.trim().toUpperCase(),
          name: form.name.trim(),
          department: form.department.trim(),
          role: form.role,
          loai_ca: form.loaiCa,
          email: form.email,
          telegram: form.telegram,
          ngay_vao_lam: form.ngayVaoLam || null,
          ngay_nghi_viec: form.ngayNghiViec || null,
          mien_cham_cong: form.mienChamCong,
        });
        setForm(null);
        setResult({
          title: `Đã tạo ${j.ma_nv}`,
          lines: [
            `PIN tạm: ${j.pin}  (báo cho nhân viên, chỉ hiện 1 lần)`,
            `NV đăng nhập bằng Mã NV + PIN (QR chung) và sẽ PHẢI đổi PIN lần đầu.`,
            `Link cá nhân: ${origin()}/c/${j.token}`,
          ],
        });
      } else {
        await post({
          op: 'update',
          id: form.id,
          ma_nv: form.maNv.trim().toUpperCase(),
          name: form.name.trim(),
          department: form.department.trim(),
          role: form.role,
          loai_ca: form.loaiCa,
          status: form.status,
          email: form.email,
          telegram: form.telegram,
          ngay_vao_lam: form.ngayVaoLam || null,
          ngay_nghi_viec: form.ngayNghiViec || null,
          mien_cham_cong: form.mienChamCong,
        });
        setForm(null);
      }
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function resetPin(e: Emp) {
    if (!(await confirm({ message: `Cấp lại PIN cho ${e.name}?`, okText: 'Cấp lại' }))) return;
    try {
      const j = await post({ op: 'reset_pin', id: e.id });
      setResult({ title: `PIN mới của ${e.maNv}`, lines: [`PIN: ${j.pin}  (báo cho nhân viên)`] });
    } catch (err) {
      setResult({ title: 'Có lỗi', lines: [(err as Error).message] });
    }
  }

  async function revokeToken(e: Emp) {
    if (!(await confirm({ message: `Thu hồi & cấp QR mới cho ${e.name}? QR cũ sẽ không dùng được.`, danger: true, okText: 'Thu hồi' }))) return;
    try {
      await post({ op: 'revoke_token', id: e.id });
      router.refresh();
      setResult({ title: `Đã cấp QR mới cho ${e.maNv}`, lines: ['QR cũ đã vô hiệu. Mở lại QR để in bản mới.'] });
    } catch (err) {
      setResult({ title: 'Có lỗi', lines: [(err as Error).message] });
    }
  }

  async function toggleStatus(e: Emp) {
    const next = e.status === 'Đang làm việc' ? 'Đã nghỉ việc' : 'Đang làm việc';
    if (!(await confirm({ message: `Đổi trạng thái ${e.name} → ${next}?` }))) return;
    try {
      await post({ op: 'set_status', id: e.id, status: next });
      router.refresh();
    } catch (err) {
      setResult({ title: 'Có lỗi', lines: [(err as Error).message] });
    }
  }

  async function printOne(e: Emp) {
    await printCards([e]);
  }

  async function printCards(list: Emp[]) {
    if (list.length === 0) return;
    const QR = await import('qrcode');
    const cards = await Promise.all(
      list.map(async (e) => {
        const url = `${origin()}/c/${e.token}`;
        const data = await QR.toDataURL(url, { margin: 1, width: 240 });
        return `<div class="qr-card"><div class="qr-name">${e.name}</div><div class="qr-manv">${e.maNv} · ${e.department}</div><img src="${data}"><div class="qr-hint">Quét để chấm công</div></div>`;
      }),
    );
    const html = `<html><head><meta charset="utf-8"><title>QR nhân viên</title><style>
      body{font-family:Arial,sans-serif;margin:0;padding:8mm;display:flex;flex-wrap:wrap;gap:8mm;}
      .qr-card{border:1px solid #999;border-radius:10px;padding:10px 14px;width:62mm;text-align:center;page-break-inside:avoid;}
      .qr-name{font-weight:700;font-size:15px;}
      .qr-manv{color:#555;font-size:12px;margin:2px 0 6px;}
      .qr-card img{width:150px;height:150px;}
      .qr-hint{font-size:11px;color:#777;margin-top:4px;}
      @page{size:A4;margin:8mm;}
    </style></head><body>${cards.join('')}</body></html>`;
    let iframe = document.getElementById('qr-print') as HTMLIFrameElement | null;
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = 'qr-print';
      iframe.style.cssText = 'position:absolute;width:0;height:0;border:none;';
      document.body.appendChild(iframe);
    }
    const doc = iframe.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe!.contentWindow?.focus();
      iframe!.contentWindow?.print();
    }, 200);
  }

  // QR CHUNG: trỏ trang chủ "/" (đăng nhập Mã NV + PIN) — dùng khi triển khai cho mọi NV.
  async function printGenericQr() {
    const QR = await import('qrcode');
    const url = `${origin()}/`;
    const data = await QR.toDataURL(url, { margin: 1, width: 300 });
    const html = `<html><head><meta charset="utf-8"><title>QR đăng nhập chấm công</title><style>
      body{font-family:Arial,sans-serif;margin:0;padding:12mm;display:flex;justify-content:center;}
      .qr-card{border:1px solid #999;border-radius:12px;padding:18px 22px;width:95mm;text-align:center;page-break-inside:avoid;}
      .qr-title{font-weight:700;font-size:18px;}
      .qr-sub{color:#555;font-size:13px;margin:4px 0 10px;}
      .qr-card img{width:220px;height:220px;}
      .qr-hint{font-size:12px;color:#777;margin-top:8px;}
      @page{size:A4;margin:10mm;}
    </style></head><body><div class="qr-card"><div class="qr-title">CHẤM CÔNG CBNV</div><div class="qr-sub">Quét để đăng nhập (Mã NV + PIN)</div><img src="${data}"><div class="qr-hint">Dùng chung cho mọi nhân viên · Sau khi đăng nhập hãy Cài vào màn hình chính</div></div></body></html>`;
    let iframe = document.getElementById('qr-print') as HTMLIFrameElement | null;
    if (!iframe) {
      iframe = document.createElement('iframe');
      iframe.id = 'qr-print';
      iframe.style.cssText = 'position:absolute;width:0;height:0;border:none;';
      document.body.appendChild(iframe);
    }
    const doc = iframe.contentWindow?.document;
    if (!doc) return;
    doc.open();
    doc.write(html);
    doc.close();
    setTimeout(() => {
      iframe!.contentWindow?.focus();
      iframe!.contentWindow?.print();
    }, 200);
  }

  function openEdit(e: Emp) {
    setErr(null);
    setForm({
      id: e.id,
      maNv: e.maNv,
      name: e.name,
      department: e.department,
      role: e.role,
      loaiCa: e.loaiCa,
      status: e.status,
      email: e.email,
      telegram: e.telegram,
      ngayVaoLam: e.ngayVaoLam,
      ngayNghiViec: e.ngayNghiViec,
      mienChamCong: e.mienChamCong,
    });
  }

  return (
    <>
      <PcHint />
      <div className="ac-kpis">
        <div className="ac-kpi">
          <div className="ac-kpi-l"><Icon name="user" size={15} /> Tổng nhân viên</div>
          <div className="ac-kpi-v">{kTong}</div>
        </div>
        <div className="ac-kpi">
          <div className="ac-kpi-l"><Icon name="check" size={15} /> Đang làm việc</div>
          <div className="ac-kpi-v">{kLam}</div>
        </div>
        <div className="ac-kpi">
          <div className="ac-kpi-l"><Icon name="x" size={15} /> Đã nghỉ việc</div>
          <div className="ac-kpi-v">{kNghi}</div>
        </div>
      </div>
      <div className="tbp-bar">
        <input className="tbp-select" placeholder="Tìm tên / mã…" value={q} onChange={(e) => setQ(e.target.value)} style={{ minWidth: 180 }} />
        <span className="muted">{shown.length} nhân viên</span>
        <div style={{ marginLeft: 'auto', display: 'flex', gap: 6 }}>
          <button className="btn-undo hide-mobile" onClick={() => setGenericQr(true)}><Icon name="printer" size={15} /> QR chung</button>
          <button className="btn-pri" onClick={() => { setErr(null); setForm({ ...EMPTY }); }}>+ Thêm nhân viên</button>
        </div>
      </div>

      <div className="ls-table-wrap">
        <table className="ls-table m-cards">
          <thead>
            <tr>
              <th>Mã</th>
              <th style={{ textAlign: 'left' }}>Họ tên</th>
              <th style={{ textAlign: 'left' }}>Phòng</th>
              <th>Chức danh</th>
              <th>Ca</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((e) => (
              <tr key={e.id} className={e.status !== 'Đang làm việc' ? 'r-weekend' : ''}>
                <td data-label="Mã">{e.maNv}</td>
                <td className="m-cards-name" data-label="Họ tên" style={{ textAlign: 'left' }}>
                  {e.name}
                  {e.mienChamCong && <span className="badge badge-wait" style={{ marginLeft: 6 }}>miễn chấm</span>}
                </td>
                <td data-label="Phòng" style={{ textAlign: 'left' }}>{e.department}</td>
                <td data-label="Chức danh">{e.role}</td>
                <td data-label="Ca">{loaiCaLabel(e.loaiCa)}</td>
                <td data-label="Trạng thái">
                  {e.status === 'Đang làm việc' ? (
                    <span className="badge badge-ok">Đang làm</span>
                  ) : (
                    <span className="badge badge-no">Nghỉ</span>
                  )}
                </td>
                <td className="tbp-act" style={{ flexWrap: 'wrap' }}>
                  <button className="btn-undo" onClick={() => openEdit(e)}>Sửa</button>
                  <button className="btn-undo" onClick={() => setActionEmp(e)} aria-label="Thêm thao tác" title="Trạng thái / QR / PIN / Token">⋯</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Form thêm/sửa */}
      {form && (
        <div className="cc-dlg-overlay">
          <div className="cc-dlg" style={{ textAlign: 'left', maxWidth: 460 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{form.id == null ? 'Thêm nhân viên' : 'Sửa nhân viên'}</h3>
            <div className="emp-form-grid">
              <label>Mã NV
                <input className="field" value={form.maNv} onChange={(e) => setForm({ ...form, maNv: e.target.value })} placeholder="ST001" />
              </label>
              <label>Họ tên
                <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              </label>
              <label>Phòng ban
                <input className="field" list="dept-list" value={form.department} onChange={(e) => setForm({ ...form, department: e.target.value })} />
                <datalist id="dept-list">{departments.map((d) => <option key={d} value={d} />)}</datalist>
              </label>
              <label>Chức danh
                <select className="field" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
                  <option value="CBNV">CBNV</option>
                  <option value="TBP">TBP</option>
                </select>
              </label>
              <label>Loại ca
                <select className="field" value={form.loaiCa} onChange={(e) => setForm({ ...form, loaiCa: e.target.value })}>
                  {shiftTypes.map((t) => (
                    <option key={t.key} value={t.key}>
                      {t.label}
                    </option>
                  ))}
                </select>
              </label>
              <label>Ngày vào làm
                <DateField value={form.ngayVaoLam} onChange={(v) => setForm({ ...form, ngayVaoLam: v })} />
              </label>
              <label>Telegram chat id
                <input className="field" value={form.telegram} onChange={(e) => setForm({ ...form, telegram: e.target.value.replace(/[^0-9-]/g, '') })} />
              </label>
              {form.id != null && (
                <>
                  <label>Trạng thái
                    <select className="field" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value })}>
                      <option value="Đang làm việc">Đang làm việc</option>
                      <option value="Đã nghỉ việc">Đã nghỉ việc</option>
                    </select>
                  </label>
                  <label title="Từ ngày này trở đi không tính công / không sinh giải trình D,D">Ngày nghỉ việc
                    <DateField value={form.ngayNghiViec} onChange={(v) => setForm({ ...form, ngayNghiViec: v })} />
                  </label>
                </>
              )}
              <label style={{ display: 'flex', alignItems: 'center', gap: 8, gridColumn: '1 / -1', marginTop: 4 }}>
                <input type="checkbox" checked={form.mienChamCong} onChange={(e) => setForm({ ...form, mienChamCong: e.target.checked })} />
                Miễn chấm công
              </label>
            </div>
            {err && <p className="err">{err}</p>}
            <div className="cc-dlg-btns">
              <button className="btn" disabled={busy} onClick={submit}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
              <button className="btn cc-btn-ghost" disabled={busy} onClick={() => setForm(null)}>Hủy</button>
            </div>
          </div>
        </div>
      )}

      {/* Menu thao tác phụ (PIN/Token) */}
      {actionEmp && (
        <div className="cc-dlg-overlay" onClick={() => setActionEmp(null)}>
          <div className="cc-dlg" style={{ textAlign: 'left', maxWidth: 320 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{actionEmp.name}</h3>
            <p className="muted" style={{ marginTop: -4 }}>{actionEmp.maNv} · {actionEmp.department}</p>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 8, marginTop: 10 }}>
              <button
                className={actionEmp.status === 'Đang làm việc' ? 'btn-reject-ol' : 'btn-undo'}
                onClick={() => { const t = actionEmp; setActionEmp(null); toggleStatus(t); }}
              >
                <Icon name={actionEmp.status === 'Đang làm việc' ? 'x' : 'check'} size={15} /> {actionEmp.status === 'Đang làm việc' ? 'Nghỉ việc' : 'Kích hoạt'}
              </button>
              <button className="btn-undo" onClick={() => { const t = actionEmp; setActionEmp(null); setQrEmp(t); }}>
                <Icon name="phone" size={15} /> QR cá nhân (link token)
              </button>
              <button className="btn-undo" onClick={() => { const t = actionEmp; setActionEmp(null); resetPin(t); }}>
                <Icon name="refresh" size={15} /> Cấp lại PIN
              </button>
              <button className="btn-undo" onClick={() => { const t = actionEmp; setActionEmp(null); revokeToken(t); }}>
                <Icon name="refresh" size={15} /> Cấp QR mới (thu hồi token)
              </button>
            </div>
            <div className="cc-dlg-btns">
              <button className="btn cc-btn-ghost" onClick={() => setActionEmp(null)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* QR modal */}
      {qrEmp && (
        <div className="cc-dlg-overlay" onClick={() => setQrEmp(null)}>
          <div className="cc-dlg" style={{ maxWidth: 320 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{qrEmp.name}</h3>
            <p className="muted" style={{ marginTop: -4 }}>{qrEmp.maNv} · {qrEmp.department}</p>
            <div style={{ display: 'grid', placeItems: 'center', padding: 8 }}>
              <QrCode text={`${origin()}/c/${qrEmp.token}`} size={200} />
            </div>
            <div className="cc-dlg-btns">
              <button className="btn" onClick={() => printOne(qrEmp)}><Icon name="printer" size={15} /> In QR</button>
              <button className="btn cc-btn-ghost" onClick={() => setQrEmp(null)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* QR CHUNG (đăng nhập) */}
      {genericQr && (
        <div className="cc-dlg-overlay" onClick={() => setGenericQr(false)}>
          <div className="cc-dlg" style={{ maxWidth: 340 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>QR chung — Đăng nhập chấm công</h3>
            <p className="muted" style={{ marginTop: -4 }}>Mọi nhân viên quét QR này rồi nhập Mã NV + PIN (không cần QR riêng).</p>
            <div style={{ display: 'grid', placeItems: 'center', padding: 8 }}>
              <QrCode text={`${origin()}/`} size={200} />
            </div>
            <div className="cc-dlg-btns">
              <button className="btn" onClick={printGenericQr}><Icon name="printer" size={15} /> In QR</button>
              <button className="btn cc-btn-ghost" onClick={() => setGenericQr(false)}>Đóng</button>
            </div>
          </div>
        </div>
      )}

      {/* Kết quả (PIN/token) */}
      {result && (
        <div className="cc-dlg-overlay" onClick={() => setResult(null)}>
          <div className="cc-dlg" style={{ textAlign: 'left', maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>{result.title}</h3>
            {result.lines.map((l, i) => (
              <p key={i} style={{ wordBreak: 'break-all' }}>{l}</p>
            ))}
            <div className="cc-dlg-btns">
              <button className="btn" onClick={() => setResult(null)}>Đóng</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

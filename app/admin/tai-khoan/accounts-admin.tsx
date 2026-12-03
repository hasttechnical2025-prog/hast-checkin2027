'use client';

import PcHint from '@/app/admin/_components/pc-hint';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/lib/confirm';
import { Icon } from '@/app/_components/icons';

export interface Account {
  userId: string;
  email: string;
  role: string;
  department: string;
  viewAll: boolean;
}

export default function AccountsAdmin({ accounts, departments }: { accounts: Account[]; departments: string[] }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const [createOpen, setCreateOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState('TBP');
  const [dept, setDept] = useState('');
  const [viewAll, setViewAll] = useState(false);

  const [edit, setEdit] = useState<Account | null>(null);
  const [origEmail, setOrigEmail] = useState('');
  const [wantPw, setWantPw] = useState(false);
  const [editPwd, setEditPwd] = useState('');
  const [showNewPw, setShowNewPw] = useState(false);
  const [showEditPw, setShowEditPw] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function flash(msg: string) {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }

  const kTong = accounts.length;
  const kAdmin = accounts.filter((a) => a.role === 'admin').length;
  const kTbp = accounts.filter((a) => a.role === 'TBP').length;

  async function post(body: Record<string, unknown>) {
    const res = await fetch('/api/admin/account', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const j = await res.json();
    if (!res.ok || j.error) throw new Error(j.error || 'Lỗi');
    return j;
  }

  async function create() {
    setErr(null);
    setBusy(true);
    try {
      await post({ op: 'create', email: email.trim(), password, role, department: dept, viewAll });
      setCreateOpen(false);
      setEmail(''); setPassword(''); setRole('TBP'); setDept(''); setViewAll(false);
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function openEdit(a: Account) {
    setErr(null);
    setEdit({ ...a, role: a.role || 'TBP' });
    setOrigEmail(a.email);
    setWantPw(false);
    setEditPwd('');
    setShowEditPw(false);
  }

  async function saveEdit() {
    if (!edit) return;
    const email = edit.email.trim();
    if (!email) { setErr('Email không được trống.'); return; }
    if (wantPw && editPwd.length < 6) { setErr('Mật khẩu tối thiểu 6 ký tự.'); return; }
    setErr(null);
    setBusy(true);
    try {
      await post({
        op: 'edit',
        userId: edit.userId,
        role: edit.role || 'TBP',
        department: edit.department,
        viewAll: edit.viewAll,
        email: email !== origEmail ? email : undefined, // chỉ gửi khi đổi
        password: wantPw ? editPwd : undefined,
      });
      setEdit(null);
      flash('Đã lưu.');
      router.refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function del(a: Account) {
    if (!(await confirm({ message: `Xóa tài khoản ${a.email}? (không hoàn tác)`, danger: true, okText: 'Xóa' }))) return;
    try {
      await post({ op: 'delete', userId: a.userId });
      router.refresh();
    } catch (e) {
      flash((e as Error).message);
    }
  }

  return (
    <>
      <PcHint />
      <div className="ac-kpis">
        <div className="ac-kpi">
          <div className="ac-kpi-l"><Icon name="user" size={15} /> Tổng tài khoản</div>
          <div className="ac-kpi-v">{kTong}</div>
        </div>
        <div className="ac-kpi">
          <div className="ac-kpi-l"><Icon name="lock" size={15} /> Admin</div>
          <div className="ac-kpi-v">{kAdmin}</div>
        </div>
        <div className="ac-kpi">
          <div className="ac-kpi-l"><Icon name="checks" size={15} /> TBP</div>
          <div className="ac-kpi-v">{kTbp}</div>
        </div>
      </div>
      <div className="tbp-bar">
        <span className="muted">{accounts.length} tài khoản</span>
        {toast && <span className="badge badge-ok">{toast}</span>}
        <button className="btn-pri" style={{ marginLeft: 'auto' }} onClick={() => { setErr(null); setCreateOpen(true); }}>
          + Thêm tài khoản
        </button>
      </div>

      <div className="ls-table-wrap">
        <table className="ls-table">
          <thead>
            <tr>
              <th>Email</th>
              <th>Vai</th>
              <th>Phòng</th>
              <th>Xem toàn CT</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {accounts.map((a) => (
              <tr key={a.userId}>
                <td style={{ textAlign: 'left' }}>{a.email}</td>
                <td>{a.role || <span className="muted">(chưa gán)</span>}</td>
                <td>{a.department || '—'}</td>
                <td>{a.viewAll ? <span className="badge badge-ok"><Icon name="check" size={13} /> Có</span> : <span className="muted">—</span>}</td>
                <td className="tbp-act" style={{ flexWrap: 'wrap' }}>
                  <button className="btn-undo" onClick={() => openEdit(a)}>Sửa</button>
                  <button className="btn-reject-ol" onClick={() => del(a)}>Xóa</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {createOpen && (
        <div className="cc-dlg-overlay" onClick={() => !busy && setCreateOpen(false)}>
          <div className="cc-dlg" style={{ textAlign: 'left', maxWidth: 420 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Thêm tài khoản TBP/Admin</h3>
            <label>Email<input className="field" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
            <label style={{ display: 'block', marginTop: 8 }}>Mật khẩu (≥6 ký tự)
              <div className="ac-pw">
                <input className="field" type={showNewPw ? 'text' : 'password'} value={password} onChange={(e) => setPassword(e.target.value)} />
                <button type="button" className="ac-pw-eye" onClick={() => setShowNewPw((v) => !v)} aria-label={showNewPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
                  <Icon name={showNewPw ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 8 }}>
              <label>Vai
                <select className="field" value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="TBP">TBP</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              {role === 'TBP' && (
                <label>Phòng
                  <input className="field" list="dept-list" value={dept} onChange={(e) => setDept(e.target.value)} />
                  <datalist id="dept-list">{departments.map((d) => <option key={d} value={d} />)}</datalist>
                </label>
              )}
            </div>
            {role === 'TBP' && (
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
                <input type="checkbox" checked={viewAll} onChange={(e) => setViewAll(e.target.checked)} />
                Xem toàn công ty (KTHC)
              </label>
            )}
            {err && <p className="err">{err}</p>}
            <div className="cc-dlg-btns">
              <button className="btn" disabled={busy} onClick={create}>{busy ? 'Đang tạo…' : 'Tạo'}</button>
              <button className="btn cc-btn-ghost" disabled={busy} onClick={() => setCreateOpen(false)}>Hủy</button>
            </div>
          </div>
        </div>
      )}

      {edit && (
        <div className="cc-dlg-overlay" onClick={() => !busy && setEdit(null)}>
          <div className="cc-dlg" style={{ textAlign: 'left', maxWidth: 400 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0 }}>Sửa tài khoản</h3>
            <label>Email đăng nhập
              <input className="field" type="email" value={edit.email} onChange={(e) => setEdit({ ...edit, email: e.target.value })} autoComplete="off" />
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10, marginTop: 8 }}>
              <label>Vai
                <select className="field" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value })}>
                  <option value="TBP">TBP</option>
                  <option value="admin">Admin</option>
                </select>
              </label>
              {edit.role === 'TBP' && (
                <label>Phòng
                  <input className="field" list="dept-list" value={edit.department} onChange={(e) => setEdit({ ...edit, department: e.target.value })} />
                  <datalist id="dept-list">{departments.map((d) => <option key={d} value={d} />)}</datalist>
                </label>
              )}
            </div>
            {edit.role === 'TBP' && (
              <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 8 }}>
                <input type="checkbox" checked={edit.viewAll} onChange={(e) => setEdit({ ...edit, viewAll: e.target.checked })} />
                Xem toàn công ty
              </label>
            )}
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', marginTop: 12 }}>
              <input type="checkbox" checked={wantPw} onChange={(e) => { setWantPw(e.target.checked); setEditPwd(''); }} />
              Đổi mật khẩu
            </label>
            {wantPw && (
              <div className="ac-pw" style={{ marginTop: 6 }}>
                <input className="field" type={showEditPw ? 'text' : 'password'} placeholder="Mật khẩu mới (≥6)" value={editPwd} onChange={(e) => setEditPwd(e.target.value)} autoComplete="new-password" />
                <button type="button" className="ac-pw-eye" onClick={() => setShowEditPw((v) => !v)} aria-label={showEditPw ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}>
                  <Icon name={showEditPw ? 'eyeOff' : 'eye'} size={16} />
                </button>
              </div>
            )}
            {edit.email.trim() !== origEmail && (
              <p className="muted" style={{ fontSize: 'var(--fs-t3)', marginTop: 8 }}>
                Đổi email: người dùng sẽ đăng nhập bằng email mới ngay.
              </p>
            )}
            {err && <p className="err">{err}</p>}
            <div className="cc-dlg-btns">
              <button className="btn" disabled={busy} onClick={saveEdit}>{busy ? 'Đang lưu…' : 'Lưu'}</button>
              <button className="btn cc-btn-ghost" disabled={busy} onClick={() => setEdit(null)}>Hủy</button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

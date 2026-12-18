'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

export default function NvLogin() {
  const router = useRouter();
  const [maNv, setMaNv] = useState('');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [pending, setPending] = useState<string | null>(null); // token nếu thiết bị chờ duyệt
  const [mustChange, setMustChange] = useState(false);          // buộc đổi PIN lần đầu
  const [newPin, setNewPin] = useState('');
  const [newPin2, setNewPin2] = useState('');

  // Đăng nhập với 1 PIN cho trước (dùng lại sau khi đổi PIN để tự vào luôn).
  async function doLogin(pinValue: string) {
    const res = await fetch('/api/nv-login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ maNv: maNv.trim().toUpperCase(), pin: pinValue.trim() }),
    });
    const j = await res.json();
    if (!res.ok || j.error) {
      setErr(j.error || 'Có lỗi xảy ra.');
      return;
    }
    if (j.status === 'must_change_pin') {
      setMustChange(true);
      setNewPin('');
      setNewPin2('');
      return;
    }
    if (j.status === 'rejected') {
      setErr('Thiết bị này đã bị từ chối. Liên hệ Admin.');
      return;
    }
    if (j.status === 'pending') {
      setPending(j.token);
      return;
    }
    router.replace('/c/' + j.token);
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      await doLogin(pin);
    } catch {
      setErr('Lỗi kết nối. Thử lại.');
    } finally {
      setBusy(false);
    }
  }

  async function submitChangePin(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!/^[0-9]{4}$/.test(newPin)) {
      setErr('PIN mới phải gồm 4 chữ số.');
      return;
    }
    if (newPin !== newPin2) {
      setErr('Hai lần nhập PIN mới chưa khớp.');
      return;
    }
    if (newPin === pin) {
      setErr('PIN mới phải khác PIN hiện tại.');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/nv-change-pin', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ maNv: maNv.trim().toUpperCase(), oldPin: pin, newPin }),
      });
      const j = await res.json();
      if (!res.ok || j.error) {
        setErr(j.error || 'Không đổi được PIN.');
        return;
      }
      // Đổi xong -> dùng PIN mới đăng nhập luôn.
      setPin(newPin);
      setMustChange(false);
      await doLogin(newPin);
    } catch {
      setErr('Lỗi kết nối. Thử lại.');
    } finally {
      setBusy(false);
    }
  }

  if (pending) {
    return (
      <div style={{ textAlign: 'center' }}>
        <div style={{ fontSize: 34 }}>📱</div>
        <h3 style={{ margin: '6px 0' }}>Thiết bị mới</h3>
        <p className="muted">
          Thiết bị này cần <b>Admin duyệt</b> trước khi chấm công (chống chấm hộ). Bạn vẫn có thể mở trang để xem.
        </p>
        <button className="btn" style={{ width: '100%', marginTop: 10 }} onClick={() => router.replace('/c/' + pending)}>
          Mở trang chấm công
        </button>
      </div>
    );
  }

  if (mustChange) {
    return (
      <form onSubmit={submitChangePin}>
        <p className="muted" style={{ marginTop: 0 }}>
          Lần đầu đăng nhập cần <b>đổi PIN</b> để bảo mật. Đặt PIN mới (4 số) chỉ mình bạn biết.
        </p>
        <label>
          PIN mới (4 số)
          <input
            className="field"
            value={newPin}
            onChange={(e) => setNewPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
            inputMode="numeric"
            type="password"
            autoComplete="off"
            placeholder="••••"
            required
          />
        </label>
        <label style={{ display: 'block', marginTop: 12 }}>
          Nhập lại PIN mới
          <input
            className="field"
            value={newPin2}
            onChange={(e) => setNewPin2(e.target.value.replace(/\D/g, '').slice(0, 4))}
            inputMode="numeric"
            type="password"
            autoComplete="off"
            placeholder="••••"
            required
          />
        </label>

        {err && <p className="err">{err}</p>}

        <button className="btn" type="submit" disabled={busy} style={{ width: '100%', marginTop: 14 }}>
          {busy ? 'Đang đổi PIN…' : 'Đổi PIN & đăng nhập'}
        </button>
      </form>
    );
  }

  return (
    <form onSubmit={submit}>
      <label>
        Mã nhân viên
        <input
          className="field"
          value={maNv}
          onChange={(e) => setMaNv(e.target.value)}
          placeholder="VD: ST001"
          autoCapitalize="characters"
          autoCorrect="off"
          required
        />
      </label>
      <label style={{ display: 'block', marginTop: 12 }}>
        Mã PIN (4 số)
        <input
          className="field"
          value={pin}
          onChange={(e) => setPin(e.target.value.replace(/\D/g, '').slice(0, 4))}
          inputMode="numeric"
          type="password"
          autoComplete="off"
          placeholder="••••"
          required
        />
      </label>

      {err && <p className="err">{err}</p>}

      <button className="btn" type="submit" disabled={busy} style={{ width: '100%', marginTop: 14 }}>
        {busy ? 'Đang đăng nhập…' : 'Đăng nhập'}
      </button>
    </form>
  );
}

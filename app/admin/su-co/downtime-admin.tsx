'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import DateField from '@/app/_components/DateField';
import { useConfirm } from '@/lib/confirm';
import { Icon } from '@/app/_components/icons';

export interface Downtime {
  date: string;
  note: string;
}

function dmy(ymd: string): string {
  const p = ymd.split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ymd;
}

export default function DowntimeAdmin({ initial }: { initial: Downtime[] }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [date, setDate] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  async function add() {
    if (!date) {
      setErr('Chọn ngày sự cố.');
      return;
    }
    setErr(null);
    setMsg(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/downtime', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'add', date, note: note.trim() }),
      });
      const j = await res.json();
      if (!res.ok || j.error) {
        setErr(j.error || 'Lưu thất bại.');
        return;
      }
      setDate('');
      setNote('');
      setMsg(`Đã khai ngày sự cố. Tự điền giải trình "App lỗi" cho ${j.created ?? 0} nhân viên (chờ TBP duyệt).`);
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function del(d: string) {
    if (
      !(await confirm({
        message: `Gỡ ngày sự cố ${dmy(d)}? Các giải trình "App lỗi" tự điền còn đang chờ sẽ bị xóa (ngày TBP đã duyệt/từ chối vẫn giữ).`,
        danger: true,
        okText: 'Gỡ',
      }))
    )
      return;
    await fetch('/api/admin/downtime', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'delete', date: d }),
    });
    router.refresh();
  }

  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Khai ngày sự cố hệ thống</h3>
        <p className="muted" style={{ marginTop: 0, fontSize: 13 }}>
          Chỉ khai khi hệ thống lỗi diện rộng (Supabase/Vercel/mạng) khiến CBNV không chấm công được. App sẽ{' '}
          <b>tự điền giải trình &quot;App lỗi&quot;</b> (chờ TBP duyệt) cho những người chưa chấm ngày đó — không đè lên
          ngày đã chấm, đã giải trình hay đang nghỉ phép.
        </p>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label>
            Ngày sự cố
            <DateField value={date} onChange={setDate} />
          </label>
          <label style={{ flex: 1, minWidth: 160 }}>
            Ghi chú (tùy chọn)
            <input
              className="field"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="VD: Supabase bảo trì / đứt cáp"
            />
          </label>
          <button className="btn" disabled={busy} onClick={add} style={{ height: 42 }}>
            {busy ? '…' : 'Khai'}
          </button>
        </div>
        {err && <p className="err">{err}</p>}
        {msg && <p style={{ color: 'var(--ok)', fontSize: 13, marginBottom: 0 }}>{msg}</p>}
      </div>

      <div className="card hol-list">
        <div className="hol-head">
          <span className="hol-title">Ngày sự cố đã khai</span>
          <span className="hol-count">{initial.length} ngày</span>
        </div>
        {initial.length === 0 ? (
          <p className="muted" style={{ textAlign: 'center', padding: 18 }}>Chưa có ngày sự cố.</p>
        ) : (
          <div className="hol-grid">
            {initial.map((h) => {
              const p = h.date.split('-'); // [yyyy, mm, dd]
              return (
                <div className="hol-row" key={h.date}>
                  <div className="hol-chip">
                    <span className="hol-chip-d">{p[2]}</span>
                    <span className="hol-chip-m">Th{p[1]}</span>
                  </div>
                  <div className="hol-name">{h.note || <span className="muted">(không ghi chú)</span>}</div>
                  <button
                    className="hol-del"
                    onClick={() => del(h.date)}
                    title="Gỡ ngày sự cố"
                    aria-label={`Gỡ ngày sự cố ${dmy(h.date)}`}
                  >
                    <Icon name="trash" size={17} />
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

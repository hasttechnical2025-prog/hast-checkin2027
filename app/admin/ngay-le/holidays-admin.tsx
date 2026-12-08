'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import DateField from '@/app/_components/DateField';
import { useConfirm } from '@/lib/confirm';
import { Icon } from '@/app/_components/icons';

export interface Holiday {
  date: string;
  description: string;
}

function dmy(ymd: string): string {
  const p = ymd.split('-');
  return p.length === 3 ? `${p[2]}/${p[1]}/${p[0]}` : ymd;
}

export default function HolidaysAdmin({ initial }: { initial: Holiday[] }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [date, setDate] = useState('');
  const [desc, setDesc] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function add() {
    if (!date || !desc.trim()) {
      setErr('Nhập ngày và tên ngày lễ.');
      return;
    }
    setErr(null);
    setBusy(true);
    try {
      const res = await fetch('/api/admin/holiday', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ op: 'add', date, description: desc.trim() }),
      });
      const j = await res.json();
      if (!res.ok || j.error) {
        setErr(j.error);
        return;
      }
      setDate('');
      setDesc('');
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  async function del(d: string) {
    if (!(await confirm({ message: `Xóa ngày lễ ${dmy(d)}?`, danger: true, okText: 'Xóa' }))) return;
    await fetch('/api/admin/holiday', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ op: 'delete', date: d }),
    });
    router.refresh();
  }

  return (
    <>
      <div className="card" style={{ marginBottom: 16 }}>
        <h3 style={{ marginTop: 0 }}>Thêm ngày nghỉ lễ</h3>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <label>
            Ngày
            <DateField value={date} onChange={setDate} />
          </label>
          <label style={{ flex: 1, minWidth: 160 }}>
            Tên ngày lễ
            <input className="field" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="VD: Tết Dương lịch" />
          </label>
          <button className="btn" disabled={busy} onClick={add} style={{ height: 38 }}>
            {busy ? '…' : 'Thêm'}
          </button>
        </div>
        {err && <p className="err">{err}</p>}
      </div>

      <div className="card hol-list">
        <div className="hol-head">
          <span className="hol-title">Ngày lễ trong năm</span>
          <span className="hol-count">{initial.length} ngày</span>
        </div>
        {initial.length === 0 ? (
          <p className="muted" style={{ textAlign: 'center', padding: 18 }}>Chưa có ngày lễ.</p>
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
                <div className="hol-name">{h.description}</div>
                <button
                  className="hol-del"
                  onClick={() => del(h.date)}
                  title="Xóa ngày lễ"
                  aria-label={`Xóa ngày lễ ${dmy(h.date)}`}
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

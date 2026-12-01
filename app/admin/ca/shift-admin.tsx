'use client';

import PcHint from '@/app/admin/_components/pc-hint';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/app/_components/icons';

export interface ShiftRow {
  shift_type: string;
  session: string;
  a_start: string;
  a_end: string;
  a_end2: string;
  b_end: string;
}

const SHIFT_LABEL: Record<string, string> = {
  tieu_chuan: 'Tiêu chuẩn',
  ngoai_le_1: 'Ngoại lệ 1',
  ngoai_le_2: 'Ngoại lệ 2',
};
const SESSION_LABEL: Record<string, string> = {
  morning_in: 'Vào sáng',
  morning_out: 'Ra sáng',
  afternoon_in: 'Vào chiều',
  afternoon_out: 'Ra chiều',
};
const SESSION_ORDER = ['morning_in', 'morning_out', 'afternoon_in', 'afternoon_out'];

// Mốc phân ca HARDCODE trong trigger (0011) — ranh giới ĐẦU mỗi ca, admin KHÔNG sửa.
// (Cuối dải B — b_end/a_end2 — cũng ghim theo các mốc này nên khóa luôn, xem dưới.)
const LOCK: Record<string, string | null> = {
  morning_in: null,
  morning_out: '10:00',
  afternoon_in: '12:45',
  afternoon_out: '15:00',
};

const Chip = ({ g }: { g: 'a' | 'b' | 'd' }) => <span className={`sr-ab ${g}`}>{g.toUpperCase()}</span>;
const Op = ({ t }: { t: string }) => <span className="sr-op">{t}</span>;
// Ô khóa (chỉ hiển thị, không sửa): mốc phân ca hoặc mốc cuối dải B ghim theo phân ca.
const LkBox = ({ v }: { v: string }) => (
  <span className="sr-lk" title="Mốc cố định theo phân ca — không sửa ở đây">
    <Icon name="lock" size={11} />
    {v}
  </span>
);

export default function ShiftAdmin({ initial }: { initial: ShiftRow[] }) {
  const router = useRouter();
  const [rows, setRows] = useState<ShiftRow[]>(initial.map((r) => ({ ...r })));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const shiftTypes = [...new Set(rows.map((r) => r.shift_type))];

  function setField(st: string, se: string, field: keyof ShiftRow, val: string) {
    setRows((prev) => prev.map((r) => (r.shift_type === st && r.session === se ? { ...r, [field]: val } : r)));
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/shift', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rows }),
      });
      const j = await res.json();
      if (!res.ok || j.error) {
        setMsg({ ok: false, text: j.error || 'Lỗi' });
        return;
      }
      setMsg({ ok: true, text: 'Đã lưu cấu hình ca.' });
      router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PcHint />

      <div className="shift-cards">
        {shiftTypes.map((st) => (
          <div className="card" key={st} style={{ marginBottom: 14 }}>
            <h3 style={{ margin: '0 0 2px' }}>{SHIFT_LABEL[st] || st}</h3>
            {SESSION_ORDER.map((se) => {
              const row = rows.find((r) => r.shift_type === st && r.session === se);
              if (!row) return null;
              const isIn = se === 'morning_in' || se === 'afternoon_in';
              const lock = LOCK[se];
              const time = (f: keyof ShiftRow) => (
                <input
                  className="sr-time"
                  type="time"
                  value={row[f]}
                  onChange={(e) => setField(st, se, f, e.target.value)}
                />
              );
              const lk = lock && (
                <>
                  <LkBox v={lock} />
                  <Op t="<" />
                </>
              );
              const tail = (
                <span className="sr-tail">
                  · không chấm → <span className="sr-ab d">D</span>
                </span>
              );
              return (
                <div className="sr-row" key={se}>
                  <div className="sr-label">
                    <Icon name={isIn ? 'arrowIn' : 'arrowOut'} size={16} />
                    {SESSION_LABEL[se]}
                  </div>
                  <div className="sr-rule">
                    {isIn ? (
                      <>
                        {lk}
                        <Chip g="a" />
                        <Op t="≤" />
                        {time('a_end')}
                        {row.b_end && (
                          <>
                            <Op t="<" />
                            <Chip g="b" />
                            <Op t="≤" />
                            <LkBox v={row.b_end} />
                          </>
                        )}
                        {tail}
                      </>
                    ) : se === 'morning_out' ? (
                      <>
                        {lk}
                        <Chip g="b" />
                        <Op t="<" />
                        {time('a_start')}
                        <Op t="≤" />
                        <Chip g="a" />
                        <Op t="≤" />
                        <LkBox v={row.a_end2} />
                        {tail}
                      </>
                    ) : (
                      <>
                        {lk}
                        <Chip g="b" />
                        <Op t="<" />
                        {time('a_end')}
                        <Op t="≤" />
                        <Chip g="a" />
                        {tail}
                      </>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        ))}

        <div className="sr-legend">
          <span className="sr-lg">
            <span className="sr-lk sr-lk-demo">
              <Icon name="lock" size={11} />
              10:00
            </span>
            mốc cố định theo phân ca (không sửa)
          </span>
          <span className="sr-lg">
            <span className="sr-ab a">A</span> đúng giờ
          </span>
          <span className="sr-lg">
            <span className="sr-ab b">B</span> ngoài giờ
          </span>
          <span className="sr-lg">
            <span className="sr-ab d">D</span> không chấm
          </span>
        </div>

        <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
          <button className="btn" disabled={busy} onClick={save}>
            {busy ? 'Đang lưu…' : 'Lưu cấu hình'}
          </button>
          {msg && (
            <span className={`badge ${msg.ok ? 'badge-ok' : 'badge-no'}`}>
              <Icon name={msg.ok ? 'check' : 'x'} size={13} /> {msg.text}
            </span>
          )}
        </div>
      </div>
    </>
  );
}

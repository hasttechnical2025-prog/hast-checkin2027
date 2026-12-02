'use client';

import PcHint from '@/app/admin/_components/pc-hint';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/app/_components/icons';
import { useConfirm } from '@/lib/confirm';

export interface ShiftRow {
  shift_type: string;
  session: string;
  a_start: string;
  a_end: string;
  a_end2: string;
  b_end: string;
  label?: string;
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

// Ô nhập giờ 24h "HH:MM" (thay native time input để đồng nhất format với ô khóa).
// Gõ thoải mái, chuẩn hóa về HH:MM khi rời ô (API chỉ nhận đúng HH:MM, lệch -> NULL).
function normalizeTime(raw: string): string {
  const s = raw.trim();
  if (!s) return '';
  let hp: string, mp: string;
  if (s.includes(':')) {
    const parts = s.split(':');
    hp = parts[0].replace(/\D/g, '');
    mp = (parts[1] || '').replace(/\D/g, '');
  } else {
    const d = s.replace(/\D/g, '');
    if (d.length <= 2) {
      hp = d;
      mp = '0';
    } else {
      hp = d.slice(0, d.length - 2);
      mp = d.slice(-2);
    }
  }
  if (!hp) return '';
  const hh = Math.min(23, Math.max(0, parseInt(hp, 10) || 0));
  const mm = Math.min(59, Math.max(0, parseInt(mp, 10) || 0));
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
}
const TimeInput = ({ value, onChange }: { value: string; onChange: (v: string) => void }) => (
  <input
    className="sr-time"
    type="text"
    inputMode="numeric"
    placeholder="--:--"
    maxLength={5}
    value={value}
    onChange={(e) => onChange(e.target.value)}
    onBlur={(e) => onChange(normalizeTime(e.target.value))}
  />
);

export default function ShiftAdmin({ initial }: { initial: ShiftRow[] }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [rows, setRows] = useState<ShiftRow[]>(initial.map((r) => ({ ...r })));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  // Thêm / sửa / xóa loại ca
  const [newName, setNewName] = useState('');
  const [typeBusy, setTypeBusy] = useState(false);
  const [typeMsg, setTypeMsg] = useState<string | null>(null);
  const [editKey, setEditKey] = useState<string | null>(null);
  const [editName, setEditName] = useState('');

  // Tiêu chuẩn luôn đứng đầu; các loại khác giữ thứ tự DB.
  const shiftTypes = [...new Set(rows.map((r) => r.shift_type))].sort((a, b) =>
    a === 'tieu_chuan' ? -1 : b === 'tieu_chuan' ? 1 : 0,
  );
  const labelFor = (st: string) => rows.find((r) => r.shift_type === st)?.label || SHIFT_LABEL[st] || st;

  function setField(st: string, se: string, field: keyof ShiftRow, val: string) {
    setRows((prev) => prev.map((r) => (r.shift_type === st && r.session === se ? { ...r, [field]: val } : r)));
  }

  async function typeReq(body: Record<string, unknown>): Promise<boolean> {
    setTypeMsg(null);
    setTypeBusy(true);
    try {
      const res = await fetch('/api/admin/shift-type', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const j = await res.json();
      if (!res.ok || j.error) {
        setTypeMsg(j.error || 'Lỗi');
        return false;
      }
      router.refresh();
      return true;
    } finally {
      setTypeBusy(false);
    }
  }

  async function addType() {
    const label = newName.trim();
    if (!label) return;
    if (await typeReq({ op: 'add', label })) setNewName('');
  }

  async function renameType(st: string) {
    const label = editName.trim();
    if (!label) {
      setEditKey(null);
      return;
    }
    if (await typeReq({ op: 'rename', key: st, label })) setEditKey(null);
  }

  async function delType(st: string) {
    const ok = await confirm({
      message: `Xóa loại ca "${labelFor(st)}"? Cấu hình 4 ca của loại này sẽ bị xóa.`,
      danger: true,
      okText: 'Xóa',
    });
    if (!ok) return;
    await typeReq({ op: 'delete', key: st });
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
            <div className="sr-cardhead">
              {editKey === st ? (
                <span className="sr-rename">
                  <input
                    className="field sr-rename-in"
                    value={editName}
                    autoFocus
                    onChange={(e) => setEditName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') renameType(st);
                      if (e.key === 'Escape') setEditKey(null);
                    }}
                  />
                  <button className="btn" disabled={typeBusy} onClick={() => renameType(st)}>
                    Lưu
                  </button>
                  <button className="sr-ic" title="Hủy" onClick={() => setEditKey(null)}>
                    <Icon name="x" size={15} />
                  </button>
                </span>
              ) : (
                <>
                  <h3 style={{ margin: 0 }}>{labelFor(st)}</h3>
                  {st !== 'tieu_chuan' && (
                    <span className="sr-cardact">
                      <button
                        className="sr-ic"
                        title="Đổi tên loại ca"
                        onClick={() => {
                          setEditKey(st);
                          setEditName(labelFor(st));
                        }}
                      >
                        <Icon name="pencil" size={15} />
                      </button>
                      <button className="sr-ic sr-ic-del" title="Xóa loại ca" onClick={() => delType(st)}>
                        <Icon name="trash" size={15} />
                      </button>
                    </span>
                  )}
                </>
              )}
            </div>
            <div className="sr-ghead">
              <span className="sr-hint">▼ bạn chỉnh</span>
            </div>
            {SESSION_ORDER.map((se) => {
              const row = rows.find((r) => r.shift_type === st && r.session === se);
              if (!row) return null;
              const isIn = se === 'morning_in' || se === 'afternoon_in';
              const lock = LOCK[se];
              const edit = (f: keyof ShiftRow) => (
                <TimeInput value={row[f] ?? ''} onChange={(v) => setField(st, se, f, v)} />
              );
              const E = <span className="sr-cx" />;
              return (
                <div className="sr-row" key={se}>
                  <div className="sr-label">
                    <Icon name={isIn ? 'arrowIn' : 'arrowOut'} size={16} />
                    {SESSION_LABEL[se]}
                  </div>
                  <div className="sr-rule">
                    <div className="sr-grid">
                      {isIn ? (
                        <>
                          {lock ? <LkBox v={lock} /> : E}
                          {lock ? <Op t="<" /> : E}
                          <Chip g="a" />
                          <Op t="≤" />
                          {edit('a_end')}
                          {row.b_end ? <Op t="<" /> : E}
                          {row.b_end ? <Chip g="b" /> : E}
                          {row.b_end ? <Op t="≤" /> : E}
                          {row.b_end ? <LkBox v={row.b_end} /> : E}
                        </>
                      ) : se === 'morning_out' ? (
                        <>
                          <LkBox v={lock || '10:00'} />
                          <Op t="<" />
                          <Chip g="b" />
                          <Op t="<" />
                          {edit('a_start')}
                          <Op t="≤" />
                          <Chip g="a" />
                          <Op t="≤" />
                          <LkBox v={row.a_end2} />
                        </>
                      ) : (
                        <>
                          <LkBox v={lock || '15:00'} />
                          <Op t="<" />
                          <Chip g="b" />
                          <Op t="<" />
                          {edit('a_end')}
                          <Op t="≤" />
                          <Chip g="a" />
                          {E}
                          {E}
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ))}

        <div className="sr-addbar">
          <input
            className="field sr-add-in"
            placeholder="Tên loại ca mới (vd: Ngoại lệ 3)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') addType();
            }}
          />
          <button className="btn" disabled={typeBusy || !newName.trim()} onClick={addType}>
            {typeBusy ? 'Đang thêm…' : '+ Thêm loại ca'}
          </button>
          {typeMsg && (
            <span className="badge badge-no">
              <Icon name="x" size={13} /> {typeMsg}
            </span>
          )}
          <span className="sr-addhint">Loại mới sao chép ngưỡng từ Tiêu chuẩn — sửa lại rồi Lưu cấu hình.</span>
        </div>

        <div className="sr-legend">
          <span className="sr-lg">
            <span className="sr-time sr-time-demo">08:30</span> ô nhập (ngưỡng A)
          </span>
          <span className="sr-lg">
            <span className="sr-lk sr-lk-demo">
              <Icon name="lock" size={11} />
              10:00
            </span>
            mốc cố định theo phân ca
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
          <span className="sr-lg sr-lg-note">Không chấm bất kỳ mốc nào → D.</span>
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

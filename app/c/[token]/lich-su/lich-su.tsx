'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import Link from 'next/link';
import { Icon } from '@/app/_components/icons';
import type { MonthData, DayRow } from '@/lib/month';
import SalaryCard from './salary-card';

type JType = 'phep' | 'om' | 'khac';
type JBuoi = 'ca_ngay' | 'sang' | 'chieu';

const TYPES: { v: JType; label: string }[] = [
  { v: 'phep', label: 'Nghỉ phép' },
  { v: 'om', label: 'Nghỉ ốm' },
  { v: 'khac', label: 'Khác' },
];
const BUOIS: { v: JBuoi; label: string }[] = [
  { v: 'ca_ngay', label: 'Cả ngày' },
  { v: 'sang', label: 'Sáng' },
  { v: 'chieu', label: 'Chiều' },
];

const pad = (n: number) => String(n).padStart(2, '0');
// idx = year*12 + month  <->  "YYYY-MM"
const toM = (i: number) => `${Math.floor((i - 1) / 12)}-${pad(((i - 1) % 12) + 1)}`;

// "Công thực" = điểm/10 nên là số lẻ -> hiển thị tối đa 1 chữ số thập phân, dấu phẩy kiểu VN (3,5 · 10).
const fmtCong = (n: number) => {
  const r = Math.round(n * 10) / 10;
  return (Number.isInteger(r) ? String(r) : r.toFixed(1)).replace('.', ',');
};

// Giải thích 4 ô thẻ tổng (chạm để xem — mobile không có hover).
const CARD_TIPS = {
  chuan: 'Tổng ngày công chuẩn của tháng (Thứ 2–Thứ 6, không tính T7/CN).',
  thuc: 'Số công thực tế được ghi nhận tới hôm nay, không bao gồm ngày công B, D chưa giải trình.',
  bd: 'Số ngày có ít nhất một lần chấm công và có công B, D và chưa giải trình (hoặc giải trình bị từ chối). Hãy bấm “Giải trình” để được tính đủ công.',
  kc: 'Số ngày làm việc không phát sinh chấm công và chưa giải trình.',
} as const;

const hm = (t: string) => {
  if (!t) return '';
  const s = String(t).trim();
  return s.length >= 5 ? s.slice(0, 5) : s;
};

function Grade({ g }: { g: string }) {
  const cls = g === 'A' ? 'grade-a' : g === 'B' ? 'grade-b' : 'grade-d';
  return <span className={`grade ${cls}`}>{g}</span>;
}

export default function LichSu({
  token,
  employee,
  data,
  maxIdx,
  minIdx = 0,
  salaryEnabled = false,
}: {
  token: string;
  employee: { name: string; maNv: string };
  data: MonthData;
  maxIdx: number; // tháng hiện tại (year*12+month) — không cho xem quá mốc này
  minIdx?: number; // mốc SÀN (year*12+month) — không cho lùi trước; 0 = không giới hạn
  salaryEnabled?: boolean;
}) {
  const initialIdx = data.year * 12 + data.month;

  // Cache dữ liệu các tháng đã tải (để chuyển qua lại tức thì + prefetch tháng liền kề).
  const cacheRef = useRef<Map<number, MonthData>>(null as unknown as Map<number, MonthData>);
  if (!cacheRef.current) cacheRef.current = new Map([[initialIdx, data]]);

  const [idx, setIdx] = useState(initialIdx);
  const [view, setView] = useState<MonthData>(data);
  const [pending, setPending] = useState<'prev' | 'next' | null>(null);
  const [salaryOpen, setSalaryOpen] = useState(false); // thẻ Lương dự tính (thu gọn mặc định)

  const [open, setOpen] = useState<DayRow | null>(null);
  const [type, setType] = useState<JType>('phep');
  const [buoi, setBuoi] = useState<JBuoi>('ca_ngay');
  const [content, setContent] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [filter, setFilter] = useState<'todo' | 'all'>('todo');
  const [info, setInfo] = useState<{ idx: number; title: string; text: string } | null>(null); // tooltip 4 ô (popover)
  const infoRef = useRef<HTMLDivElement | null>(null);
  const cardsRef = useRef<HTMLDivElement | null>(null);
  const [hlYmd, setHlYmd] = useState<string | null>(null); // ngày được deep-link tới (tô sáng)

  // Tải dữ liệu 1 tháng từ Route Handler JSON (có cache, force=bỏ qua cache để làm mới).
  const fetchMonth = useCallback(
    async (target: number, force = false): Promise<MonthData | null> => {
      const cache = cacheRef.current;
      if (!force && cache.has(target)) return cache.get(target)!;
      try {
        const res = await fetch(`/api/c/${token}/month?m=${toM(target)}`);
        if (!res.ok) return null;
        const d = (await res.json()) as MonthData;
        cache.set(target, d);
        return d;
      } catch {
        return null;
      }
    },
    [token],
  );

  // Nạp trước tháng liền trước/sau (nền) để bấm ‹/› hiện gần như tức thì.
  const prefetch = useCallback(
    (center: number) => {
      [center - 1, center + 1].forEach((n) => {
        if (n <= maxIdx && n >= minIdx && !cacheRef.current.has(n)) void fetchMonth(n);
      });
    },
    [fetchMonth, maxIdx, minIdx],
  );

  useEffect(() => {
    prefetch(initialIdx);
  }, [prefetch, initialIdx]);

  const go = useCallback(
    async (target: number, dir: 'prev' | 'next') => {
      if (target > maxIdx || target < minIdx) return;
      const cached = cacheRef.current.get(target);
      if (cached) {
        setView(cached);
        setIdx(target);
        try {
          window.history.replaceState(null, '', `/c/${token}/lich-su?m=${toM(target)}`);
        } catch {
          /* ignore */
        }
        prefetch(target);
        return;
      }
      setPending(dir);
      const d = await fetchMonth(target);
      setPending(null);
      if (!d) return;
      setView(d);
      setIdx(target);
      try {
        window.history.replaceState(null, '', `/c/${token}/lich-su?m=${toM(target)}`);
      } catch {
        /* ignore */
      }
      prefetch(target);
    },
    [fetchMonth, prefetch, maxIdx, minIdx, token],
  );

  const s = view.summary;
  const canNext = idx < maxIdx;
  const canPrev = idx > minIdx;

  // Chạm ra ngoài popover + ngoài dải 4 ô -> đóng tooltip.
  useEffect(() => {
    if (!info) return;
    const onDown = (e: PointerEvent) => {
      const t = e.target as Node;
      if (infoRef.current && !infoRef.current.contains(t) && cardsRef.current && !cardsRef.current.contains(t)) {
        setInfo(null);
      }
    };
    document.addEventListener('pointerdown', onDown);
    return () => document.removeEventListener('pointerdown', onDown);
  }, [info]);

  // "Cần giải trình" = ngày có công B/D mà CHƯA gửi giải trình hoặc BỊ TỪ CHỐI
  // (khớp tổng Công B,D + Không chấm trên 4 thẻ tổng; ngày đang Chờ duyệt xem ở tab Cả tháng).
  const needsJust = (d: DayRow) =>
    !d.isWeekend &&
    !d.isHoliday &&
    !d.isLeave &&
    d.grades.some((g) => g === 'B' || g === 'D') &&
    (!(d.jtype || d.reason) || d.approve === 'Từ chối');
  const todoCount = view.days.filter(needsJust).length;
  const rows = filter === 'todo' ? view.days.filter(needsJust) : view.days;

  // Deep-link ?d=YYYY-MM-DD (từ popover/banner chấm công) -> cuộn tới + tô sáng dòng ngày đó.
  useEffect(() => {
    let d: string | null = null;
    try {
      d = new URLSearchParams(window.location.search).get('d');
    } catch {
      /* ignore */
    }
    if (!d) return;
    const day = view.days.find((x) => x.ymd === d);
    if (!day) return;
    if (!needsJust(day)) setFilter('all'); // đảm bảo dòng hiển thị dù đang lọc "Cần giải trình"
    setHlYmd(d);
    const t1 = setTimeout(() => {
      const els = Array.from(document.querySelectorAll(`[data-ymd="${d}"]`)) as HTMLElement[];
      const el = els.find((e) => e.offsetParent !== null); // chỉ cuộn tới dòng đang hiển thị (PC/mobile)
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }, 160);
    const t2 = setTimeout(() => setHlYmd(null), 3200);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ô Lý do 4 trạng thái — dùng chung cho bảng PC + thẻ mobile.
  const renderReason = (d: DayRow): ReactNode => {
    if (d.isHoliday) return <span className="muted">{d.holidayLabel}</span>;
    if (d.isLeave)
      return (
        <span className="ls-leave-tag">
          <Icon name="plane" size={13} /> {d.leaveLabel}
        </span>
      );
    if (!d.canJustify) return null;
    if (d.locked)
      return (
        <span className="ls-gt-done is-ok" title="Đã duyệt">
          <Icon name="lock" size={12} />
          {d.reason}
        </span>
      );
    if (!d.reason)
      return (
        <button type="button" className="ls-gt" onClick={() => openModal(d)}>
          + Giải trình
        </button>
      );
    return (
      <button
        type="button"
        className={`ls-gt-done ${d.approve === 'Từ chối' ? 'is-reject' : 'is-wait'}`}
        title={d.approve === 'Từ chối' ? 'Bị từ chối — bấm để sửa lại' : 'Đã gửi, chờ duyệt — bấm để sửa'}
        onClick={() => openModal(d)}
      >
        <Icon name="pencil" size={12} />
        {d.reason}
      </button>
    );
  };

  // Chấm trạng thái Duyệt (thẻ mobile) — chỉ hiện khi đã có lý do.
  const renderDuyetDot = (d: DayRow): ReactNode => {
    if (d.isLeave)
      return (
        <span className="hc-dot ok" title="Nghỉ phép">
          ●
        </span>
      );
    if (!d.reason || d.isWeekend || d.isHoliday) return null;
    if (d.approve === 'Đồng ý')
      return (
        <span className="hc-dot ok" title="Đồng ý">
          ●
        </span>
      );
    if (d.approve === 'Từ chối')
      return (
        <span className="hc-dot no" title="Từ chối">
          ●
        </span>
      );
    return (
      <span className="hc-dot wait" title="Chờ">
        ●
      </span>
    );
  };

  // Nhãn trạng thái Duyệt nhỏ cạnh lý do (thẻ mobile) để CBNV đọc rõ Chờ duyệt / Từ chối.
  const renderDuyetTag = (d: DayRow): ReactNode => {
    if (d.isLeave || d.isWeekend || d.isHoliday || !d.reason) return null;
    if (d.approve === 'Đồng ý') return null; // nút lý do đã hiện ổ khóa xanh
    if (d.approve === 'Từ chối') {
      return (
        <span className="hc-st-tag no" title={d.approveNote || 'Bị từ chối'}>
          Từ chối
        </span>
      );
    }
    return <span className="hc-st-tag wait">Chờ duyệt</span>;
  };

  function openModal(day: DayRow) {
    const t = (day.jtype as JType) || 'phep';
    setOpen(day);
    setType(t === 'phep' || t === 'om' || t === 'khac' ? t : 'phep');
    setBuoi((day.jbuoi as JBuoi) || 'ca_ngay');
    setContent(t === 'khac' ? day.reason : '');
    setErr(null);
  }

  async function submit() {
    if (!open) return;
    if (type === 'khac' && !content.trim()) {
      setErr('Vui lòng nhập nội dung.');
      return;
    }
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch('/api/justification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token, date: open.ymd, type, buoi, content }),
      });
      const j = await res.json();
      if (!res.ok || j.error) {
        setErr(j.error || 'Có lỗi xảy ra.');
        setBusy(false);
        return;
      }
      setOpen(null);
      setBusy(false);
      // Làm mới tháng đang xem (bỏ cache) để thấy giải trình vừa gửi.
      const fresh = await fetchMonth(idx, true);
      if (fresh) setView(fresh);
    } catch {
      setErr('Lỗi kết nối. Thử lại.');
      setBusy(false);
    }
  }

  return (
    <main className="wrap" style={{ maxWidth: 680 }}>
      <div className="ls-top">
        <Link href={`/c/${token}`} className="ls-back">
          ← Chấm công
        </Link>
        <div className="ls-emp">
          {employee.name} · {employee.maNv}
        </div>
      </div>

      <div className="ls-nav">
        {canPrev ? (
          <button
            type="button"
            className="ls-navbtn"
            onClick={() => go(idx - 1, 'prev')}
            disabled={pending !== null}
            aria-label="Tháng trước"
          >
            {pending === 'prev' ? <span className="nav-spinner" aria-hidden /> : <Icon name="chevLeft" size={18} />}
          </button>
        ) : (
          <span className="ls-navbtn disabled">
            <Icon name="chevLeft" size={18} />
          </span>
        )}
        <div className="ls-month">
          Tháng {view.month}/{view.year}
        </div>
        {canNext ? (
          <button
            type="button"
            className="ls-navbtn"
            onClick={() => go(idx + 1, 'next')}
            disabled={pending !== null}
            aria-label="Tháng sau"
          >
            {pending === 'next' ? <span className="nav-spinner" aria-hidden /> : <Icon name="chevRight" size={18} />}
          </button>
        ) : (
          <span className="ls-navbtn disabled">
            <Icon name="chevRight" size={18} />
          </span>
        )}
      </div>

      <div className="ls-cards-wrap" ref={cardsRef}>
        <div className="ls-cards">
          <button type="button" className="ls-card" onClick={() => setInfo(info?.idx === 0 ? null : { idx: 0, title: 'Công chuẩn', text: CARD_TIPS.chuan })}>
            <Icon name="info" size={12} className="ls-card-i" />
            <div className="v">{s.congChuan}</div>
            <div className="l">Công chuẩn</div>
          </button>
          <button type="button" className="ls-card" onClick={() => setInfo(info?.idx === 1 ? null : { idx: 1, title: 'Công thực', text: CARD_TIPS.thuc })}>
            <Icon name="info" size={12} className="ls-card-i" />
            <div className="v" style={{ color: 'var(--ok)' }}>
              {fmtCong(s.congThucTe)}
            </div>
            <div className="l">Công thực</div>
          </button>
          <button type="button" className="ls-card" onClick={() => setInfo(info?.idx === 2 ? null : { idx: 2, title: 'Công B,D', text: CARD_TIPS.bd })}>
            <Icon name="info" size={12} className="ls-card-i" />
            <div className="v" style={{ color: 'var(--warn)' }}>
              {s.congBD}
            </div>
            <div className="l">Công B,D</div>
          </button>
          <button type="button" className="ls-card" onClick={() => setInfo(info?.idx === 3 ? null : { idx: 3, title: 'Không chấm', text: CARD_TIPS.kc })}>
            <Icon name="info" size={12} className="ls-card-i" />
            <div className="v" style={{ color: 'var(--err)' }}>
              {s.khongCham}
            </div>
            <div className="l">Không chấm</div>
          </button>
        </div>

        {/* Popover giải thích, mũi tên trỏ đúng ô vừa chạm (4 cột -> tâm cột = (idx*2+1)*12.5%). */}
        {info && (
          <div className="cc-pop ls-pop" ref={infoRef}>
            <div
              className="cc-pop-arrow"
              style={{ left: `${(info.idx * 2 + 1) * 12.5}%`, transform: 'translateX(-50%) rotate(45deg)' }}
            />
            <div className="cc-pop-body">
              <div className="cc-pop-title">{info.title}</div>
              <div className="cc-pop-text">{info.text}</div>
            </div>
          </div>
        )}
      </div>

      <div className="hist-filter">
        <button type="button" className={filter === 'todo' ? 'active' : ''} onClick={() => setFilter('todo')}>
          Cần giải trình{todoCount ? ` (${todoCount})` : ''}
        </button>
        <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>
          Cả tháng
        </button>
      </div>

      {view.days.length === 0 ? (
        <p className="muted" style={{ textAlign: 'center', padding: 20 }}>
          Chưa có dữ liệu.
        </p>
      ) : rows.length === 0 ? (
        <div className="hist-empty">
          <p className="muted">Không còn ngày nào cần giải trình.</p>
          <button type="button" className="ls-gt" onClick={() => setFilter('all')}>
            Xem cả tháng
          </button>
        </div>
      ) : (
        <>
          <div className="ls-table-wrap hist-pc" onClick={() => salaryOpen && setSalaryOpen(false)}>
            <table className="ls-table">
            <thead>
              <tr>
                <th>Ngày</th>
                <th>Thứ</th>
                <th>S.IN</th>
                <th>S.OUT</th>
                <th>C.IN</th>
                <th>C.OUT</th>
                <th>Đánh giá</th>
                <th>Lý do</th>
                <th>Duyệt</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((d) => {
                const rowCls = d.isHoliday
                  ? 'r-holiday'
                  : d.isWeekend
                    ? 'r-weekend'
                    : d.isLeave
                      ? 'r-leave'
                      : d.hasAbsent
                        ? 'r-absent'
                        : d.allOk
                          ? 'r-ok'
                          : 'r-partial';
                return (
                  <tr key={d.ymd} data-ymd={d.ymd} className={`${rowCls}${hlYmd === d.ymd ? ' ls-hl' : ''}`}>
                    <td>{d.date.slice(0, 5)}</td>
                    <td>{d.dowLabel}</td>
                    <td>{hm(d.mi)}</td>
                    <td>{hm(d.mo)}</td>
                    <td>{hm(d.ai)}</td>
                    <td>{hm(d.ao)}</td>
                    <td className="ls-grades">
                      {d.isWeekend || d.isHoliday ? (
                        ''
                      ) : d.isFullLeave ? (
                        <span className="ls-p">P</span>
                      ) : (
                        <>
                          <Grade g={d.grades[0]} /> <Grade g={d.grades[1]} /> <Grade g={d.grades[2]} />{' '}
                          <Grade g={d.grades[3]} />
                        </>
                      )}
                    </td>
                    <td className="ls-reason">{renderReason(d)}</td>
                    <td>
                      {d.isLeave ? (
                        <span className="badge badge-ok">✅</span>
                      ) : d.reason && !d.isWeekend && !d.isHoliday ? (
                        d.approve === 'Đồng ý' ? (
                          <span className="badge badge-ok">✅</span>
                        ) : d.approve === 'Từ chối' ? (
                          <span className="badge badge-no" title={d.approveNote}>
                            ❌
                          </span>
                        ) : (
                          <span className="badge badge-wait">⏳</span>
                        )
                      ) : (
                        ''
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          </div>

          <div className="hist-m" onClick={() => salaryOpen && setSalaryOpen(false)}>
            <div className="hc-head" aria-hidden="true">
              <div className="hc-date">Ngày</div>
              <div className="hc-grid">
                <div className="hc-head-cols">
                  <span>Vào S</span>
                  <span>Ra S</span>
                  <span>Vào C</span>
                  <span>Ra C</span>
                </div>
              </div>
              <div className="hc-status" />
            </div>
            <div className="hc-body">
              {rows.map((d) => {
                const times = [d.mi, d.mo, d.ai, d.ao];
                const showTimes = !d.isFullLeave && !d.isWeekend && !d.isHoliday;
                const rsn = renderReason(d);
                const stTag = renderDuyetTag(d);
                return (
                  <div key={d.ymd} data-ymd={d.ymd} className={`hc-row${hlYmd === d.ymd ? ' ls-hl' : ''}`}>
                    <div className="hc-main">
                      <div className="hc-date">
                        <div className="hc-d">
                          <span className="hc-dd">{d.date.slice(0, 2)}</span>
                          <span className="hc-mo">{d.date.slice(2, 5)}</span>
                        </div>
                        <div className="hc-dow">{d.dowLabel}</div>
                      </div>
                      <div className="hc-grid">
                        {showTimes && (
                          <div className="hc-times">
                            {times.map((t, i) => {
                              const v = hm(t);
                              return (
                                <span key={i} className={v ? (d.grades[i] === 'B' ? 'is-b' : '') : 'is-empty'}>
                                  {v || '-'}
                                </span>
                              );
                            })}
                          </div>
                        )}
                        <div className="hc-grades">
                          {d.isFullLeave ? (
                            <span className="ls-p">P</span>
                          ) : d.isWeekend || d.isHoliday ? (
                            <span className="hc-off">—</span>
                          ) : (
                            d.grades.map((g, i) => <Grade key={i} g={g} />)
                          )}
                        </div>
                      </div>
                      <div className="hc-status">{renderDuyetDot(d)}</div>
                    </div>
                    {rsn && (
                      <div className="hc-reason">
                        {rsn}
                        {stTag}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </>
      )}

      {salaryEnabled && (
        <SalaryCard
          token={token}
          year={view.year}
          month={view.month}
          open={salaryOpen}
          onToggle={() => setSalaryOpen((o) => !o)}
        />
      )}

      {open && (
        <div className="cc-dlg-overlay" onClick={() => !busy && setOpen(null)}>
          <div className="cc-dlg" style={{ maxWidth: 380, textAlign: 'left' }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ textAlign: 'center' }}>Giải trình</h3>
            <p className="muted" style={{ textAlign: 'center', marginTop: -4 }}>
              Ngày {open.date}
            </p>

            <label className="ls-flabel">Loại</label>
            <div className="seg">
              {TYPES.map((t) => (
                <button
                  key={t.v}
                  type="button"
                  className={type === t.v ? 'active' : ''}
                  onClick={() => setType(t.v)}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {type !== 'khac' ? (
              <>
                <label className="ls-flabel">Buổi</label>
                <div className="seg">
                  {BUOIS.map((b) => (
                    <button
                      key={b.v}
                      type="button"
                      className={buoi === b.v ? 'active' : ''}
                      onClick={() => setBuoi(b.v)}
                    >
                      {b.label}
                    </button>
                  ))}
                </div>
              </>
            ) : (
              <>
                <label className="ls-flabel">Nội dung</label>
                <textarea
                  className="field"
                  rows={3}
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                  placeholder="Nhập lý do…"
                />
              </>
            )}

            {err && <p className="err">{err}</p>}

            <div className="cc-dlg-btns">
              <button className="btn" onClick={submit} disabled={busy}>
                {busy ? 'Đang lưu…' : '💾 Lưu'}
              </button>
              <button className="btn cc-btn-ghost" onClick={() => setOpen(null)} disabled={busy}>
                Hủy
              </button>
            </div>
          </div>
        </div>
      )}

    </main>
  );
}

'use client';

import PcHint from '@/app/admin/_components/pc-hint';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { Icon } from '@/app/_components/icons';

export interface GuideItem {
  id: string;
  title: string;
  content: string;
}

const EMOJI_GROUPS: { label: string; items: string[] }[] = [
  { label: 'Trạng thái', items: ['✅', '❌', '⚠️', '✔️', '✖️', '🚫', '❗', '❓'] },
  { label: 'Thời gian', items: ['⏰', '🕐', '🕤', '📅', '⏳', '🔔'] },
  { label: 'Vị trí & thiết bị', items: ['📍', '🗺️', '📱', '🔋', '📶', '🌐', '📸', '🔒'] },
  { label: 'Chỉ dẫn', items: ['👉', '👆', '✍️', '💡', 'ℹ️', '⭐', '🚩', '📌', '➡️'] },
  { label: 'Số bước', items: ['1️⃣', '2️⃣', '3️⃣', '4️⃣', '5️⃣', '🔢'] },
];

const EXAMPLE = `Chấm công gồm 2 bước:
1️⃣ Cho phép truy cập vị trí (GPS) khi app hỏi.
2️⃣ Bấm nút Chấm công ở giữa màn hình.

⏰ Ca sáng: vào trước **08:05** là đủ công.
📍 **Phải đứng trong khu vực công ty** mới chấm được.`;

export default function GuideAdmin({ initial }: { initial: GuideItem[] }) {
  const router = useRouter();
  const [items, setItems] = useState<GuideItem[]>(initial.map((i) => ({ ...i })));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [help, setHelp] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);

  function set(id: string, field: 'title' | 'content', val: string) {
    setItems((prev) => prev.map((i) => (i.id === id ? { ...i, [field]: val } : i)));
  }

  async function copyEmoji(e: string) {
    try {
      await navigator.clipboard.writeText(e);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = e;
      ta.style.position = 'fixed';
      ta.style.opacity = '0';
      document.body.appendChild(ta);
      ta.select();
      try {
        document.execCommand('copy');
      } catch {
        /* bỏ qua */
      }
      document.body.removeChild(ta);
    }
    setCopied(e);
    window.setTimeout(() => setCopied((c) => (c === e ? null : c)), 1200);
  }

  async function save() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch('/api/admin/guide', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items }),
      });
      const j = await res.json();
      setMsg(!res.ok || j.error ? { ok: false, text: j.error || 'Lỗi' } : { ok: true, text: 'Đã lưu hướng dẫn.' });
      if (res.ok && !j.error) router.refresh();
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <PcHint />

      <div className="gh-bar">
        <button className="btn cc-btn-ghost gh-open" onClick={() => setHelp(true)}>
          <Icon name="info" size={15} /> Cách viết hướng dẫn
        </button>
      </div>

      {items.map((it, idx) => (
        <div className="card" key={it.id} style={{ marginBottom: 12 }}>
          <label style={{ color: 'var(--muted)', fontWeight: 600 }}>
            Trang {idx + 1} ({it.id}) — Tiêu đề
          </label>
          <input
            className="field"
            value={it.title}
            onChange={(e) => set(it.id, 'title', e.target.value)}
            style={{ marginBottom: 8 }}
          />
          <label style={{ color: 'var(--muted)', fontWeight: 600 }}>Nội dung</label>
          <textarea className="field" rows={4} value={it.content} onChange={(e) => set(it.id, 'content', e.target.value)} />
        </div>
      ))}
      <div style={{ display: 'flex', gap: 10, alignItems: 'center' }}>
        <button className="btn" disabled={busy} onClick={save}>
          {busy ? 'Đang lưu…' : 'Lưu hướng dẫn'}
        </button>
        {msg && (
          <span className={`badge ${msg.ok ? 'badge-ok' : 'badge-no'}`}>
            <Icon name={msg.ok ? 'check' : 'x'} size={13} /> {msg.text}
          </span>
        )}
      </div>

      {help && (
        <div className="cc-dlg-overlay" onClick={() => setHelp(false)}>
          <div className="gh-panel" onClick={(e) => e.stopPropagation()}>
            <div className="gh-head">
              <h3 style={{ margin: 0 }}>Cách viết hướng dẫn</h3>
              <button className="sr-ic" title="Đóng" onClick={() => setHelp(false)}>
                <Icon name="x" size={16} />
              </button>
            </div>

            <div className="gh-body">
              <p className="gh-lead">
                Mỗi trang (p1–p4) hiện ở app CBNV thành <b>một mục bấm mở</b>: <b>Tiêu đề</b> là dòng bấm vào, <b>Nội dung</b> xổ ra bên dưới.
              </p>

              <div className="gh-cols">
                <div className="gh-ok-box">
                  <div className="gh-box-h">
                    <Icon name="check" size={14} /> Dùng được
                  </div>
                  <ul>
                    <li>Chữ thường, emoji</li>
                    <li>
                      <b>Enter để xuống dòng</b> (giữ nguyên)
                    </li>
                    <li>
                      <b>In đậm</b>: viết <code className="gh-code">**chữ đậm**</code>
                    </li>
                    <li>Tự đánh số bước: 1. 2. 3. hoặc –, •</li>
                    <li>Dấu cách / thụt đầu dòng</li>
                  </ul>
                </div>
                <div className="gh-no-box">
                  <div className="gh-box-h">
                    <Icon name="x" size={14} /> Không dùng
                  </div>
                  <ul>
                    <li>Markdown khác (# tiêu đề, *nghiêng*)</li>
                    <li>Thẻ HTML (&lt;b&gt;, &lt;img&gt;)</li>
                    <li>Chèn ảnh</li>
                    <li>Link bấm được (chỉ hiện ra chữ)</li>
                  </ul>
                </div>
              </div>

              <div className="gh-sec-h">Mẫu tham khảo (gõ vào ô Nội dung)</div>
              <pre className="gh-ex">{EXAMPLE}</pre>

              <div className="gh-sec-h">
                Emoji tiện dùng — <span className="muted">bấm để copy</span>
              </div>
              {EMOJI_GROUPS.map((g) => (
                <div className="gh-emoji-group" key={g.label}>
                  <div className="gh-emoji-label">{g.label}</div>
                  <div className="gh-emoji-grid">
                    {g.items.map((e) => (
                      <button
                        key={e}
                        className={`gh-emoji${copied === e ? ' gh-emoji-copied' : ''}`}
                        title={`Copy ${e}`}
                        onClick={() => copyEmoji(e)}
                      >
                        {e}
                      </button>
                    ))}
                  </div>
                </div>
              ))}

              {copied && (
                <div className="gh-toast">
                  Đã copy <span className="gh-toast-e">{copied}</span> — dán (Ctrl+V) vào ô Nội dung.
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

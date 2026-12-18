'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useConfirm } from '@/lib/confirm';
import { Icon } from '@/app/_components/icons';

export interface DeviceItem {
  id: string;
  deviceId: string;
  maNv: string;
  name: string;
  dept: string;
  label: string;
  status: string; // Chờ | Đồng ý | Từ chối
  active: boolean;
  boundAt: string;
  canApprove: boolean;
}

function shortUA(ua: string): string {
  if (!ua) return 'Thiết bị không rõ';
  let os = '';
  if (/iphone/i.test(ua)) os = 'iPhone';
  else if (/ipad/i.test(ua)) os = 'iPad';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/windows/i.test(ua)) os = 'Windows PC';
  else if (/mac os/i.test(ua)) os = 'Mac';
  else os = ua.slice(0, 32);

  let br = '';
  if (/zalo/i.test(ua)) br = 'Zalo';
  else if (/edg|edga|edgios/i.test(ua)) br = 'Edge';
  else if (/coc_coc/i.test(ua)) br = 'Cốc Cốc';
  else if (/samsungbrowser/i.test(ua)) br = 'Samsung';
  else if (/crios|chrome/i.test(ua)) br = 'Chrome';
  else if (/fxios|firefox/i.test(ua)) br = 'Firefox';
  else if (/safari/i.test(ua)) br = 'Safari';

  return br ? `${os} · ${br}` : os;
}

type DevFilter = 'all' | 'wait' | 'active' | 'reject';

export default function DevicePanel({ items }: { items: DeviceItem[] }) {
  const router = useRouter();
  const confirm = useConfirm();
  const [busy, setBusy] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [filter, setFilter] = useState<DevFilter>('all');

  async function act(id: string, action: 'approve' | 'reject') {
    setBusy(id);
    try {
      await fetch('/api/tbp/device', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ bindId: id, action }),
      });
      router.refresh();
    } catch {
      /* noop */
    } finally {
      setBusy(null);
    }
  }

  async function reject(it: DeviceItem) {
    const warnActive = it.active
      ? ' Thiết bị này đang hoạt động — thu hồi xong nhân viên sẽ KHÔNG chấm công được cho tới khi có thiết bị khác được duyệt.'
      : '';
    const ok = await confirm({
      message: `${it.active ? 'Thu hồi' : 'Từ chối'} thiết bị của ${it.name}?${warnActive}`,
      danger: true,
      okText: it.active ? 'Thu hồi' : 'Từ chối',
    });
    if (ok) await act(it.id, 'reject');
  }

  const kCho = items.filter((i) => i.status === 'Chờ').length;
  const kDung = items.filter((i) => i.active).length;
  const kTuChoi = items.filter((i) => i.status === 'Từ chối').length;

  const ql = q.trim().toLowerCase();
  const shown = items.filter((i) => {
    if (filter === 'wait' && i.status !== 'Chờ') return false;
    if (filter === 'active' && !i.active) return false;
    if (filter === 'reject' && i.status !== 'Từ chối') return false;
    if (ql && !i.name.toLowerCase().includes(ql) && !i.maNv.toLowerCase().includes(ql) && !i.dept.toLowerCase().includes(ql)) {
      return false;
    }
    return true;
  });
  const toggleFilter = (f: DevFilter) => setFilter((cur) => (cur === f ? 'all' : f));

  return (
    <>
      <div className="ac-kpis">
        <button
          type="button"
          className={`ac-kpi ac-kpi-btn${filter === 'wait' ? ' is-active' : ''}`}
          onClick={() => toggleFilter('wait')}
        >
          <div className="ac-kpi-l"><Icon name="clock" size={15} /> Chờ duyệt</div>
          <div className="ac-kpi-v">{kCho}</div>
        </button>
        <button
          type="button"
          className={`ac-kpi ac-kpi-btn${filter === 'active' ? ' is-active' : ''}`}
          onClick={() => toggleFilter('active')}
        >
          <div className="ac-kpi-l"><Icon name="check" size={15} /> Đang dùng</div>
          <div className="ac-kpi-v">{kDung}</div>
        </button>
        <button
          type="button"
          className={`ac-kpi ac-kpi-btn${filter === 'reject' ? ' is-active' : ''}`}
          onClick={() => toggleFilter('reject')}
        >
          <div className="ac-kpi-l"><Icon name="x" size={15} /> Đã từ chối</div>
          <div className="ac-kpi-v">{kTuChoi}</div>
        </button>
      </div>

      <div className="tbp-bar">
        <input
          className="tbp-select"
          placeholder="Tìm tên / mã NV / phòng…"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          style={{ minWidth: 210 }}
        />
        <span className="muted">
          {shown.length} / {items.length} thiết bị
          {filter !== 'all' && (
            <>
              {' · '}
              <button type="button" className="btn-link-inline" onClick={() => setFilter('all')}>
                Xem tất cả
              </button>
            </>
          )}
        </span>
      </div>

      <div className="ls-table-wrap">
      {shown.length === 0 ? (
        <p className="muted" style={{ textAlign: 'center', padding: 20 }}>
          {items.length === 0 ? 'Chưa có thiết bị nào.' : 'Không có thiết bị phù hợp bộ lọc.'}
        </p>
      ) : (
        <table className="ls-table m-cards">
          <thead>
            <tr>
              <th style={{ textAlign: 'left' }}>Nhân viên</th>
              <th style={{ textAlign: 'left' }}>Thiết bị</th>
              <th>Đăng ký</th>
              <th>Trạng thái</th>
              <th>Thao tác</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((i) => (
              <tr key={i.id} className={i.status === 'Chờ' ? 'r-partial' : ''}>
                <td className="m-cards-name" data-label="Nhân viên" style={{ textAlign: 'left' }}>
                  {i.name}
                  <div className="muted">{i.maNv ? `${i.maNv} · ${i.dept}` : i.dept}</div>
                </td>
                <td data-label="Thiết bị" style={{ textAlign: 'left' }}>
                  <span>{shortUA(i.label)}</span>
                  {i.deviceId && (
                    <span className="dev-id-tag" title={`Mã thiết bị: ${i.deviceId}`}>
                      #{i.deviceId.slice(0, 6)}
                    </span>
                  )}
                  {i.active && (
                    <span className="badge badge-ok" style={{ marginLeft: 6 }}>
                      đang dùng
                    </span>
                  )}
                </td>
                <td data-label="Đăng ký">{new Date(i.boundAt).toLocaleDateString('vi-VN')}</td>
                <td data-label="Trạng thái">
                  {i.status === 'Đồng ý' ? (
                    <span className="badge badge-ok">
                      <Icon name="check" size={13} /> Đồng ý
                    </span>
                  ) : i.status === 'Từ chối' ? (
                    <span className="badge badge-no">
                      <Icon name="x" size={13} /> Từ chối
                    </span>
                  ) : (
                    <span className="badge badge-wait">
                      <Icon name="clock" size={13} /> Chờ
                    </span>
                  )}
                </td>
                <td className="tbp-act">
                  {!i.canApprove ? (
                    <span className="muted">—</span>
                  ) : i.status === 'Chờ' ? (
                    <>
                      <button className="btn-approve" disabled={busy === i.id} onClick={() => act(i.id, 'approve')}>
                        <Icon name="check" size={15} /> Duyệt
                      </button>
                      <button className="btn-reject-ol" disabled={busy === i.id} onClick={() => reject(i)}>
                        <Icon name="x" size={15} /> Từ chối
                      </button>
                    </>
                  ) : i.status === 'Từ chối' ? (
                    <button className="btn-undo" disabled={busy === i.id} onClick={() => act(i.id, 'approve')}>
                      <Icon name="undoBack" size={14} /> Duyệt lại
                    </button>
                  ) : (
                    <button className="btn-reject-ol" disabled={busy === i.id} onClick={() => reject(i)}>
                      <Icon name="undoBack" size={14} /> Thu hồi
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      </div>
    </>
  );
}

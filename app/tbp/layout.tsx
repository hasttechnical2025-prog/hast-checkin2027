import { Suspense } from 'react';
import Link from 'next/link';
import { getStaffSession } from '@/lib/auth';
import SignOutButton from '@/app/_components/SignOutButton';
import RememberGuard from '@/app/_components/RememberGuard';
import { Icon } from '@/app/_components/icons';
import { getDepartments, getSystemConfig } from '@/lib/config';
import StickyTop from './StickyTop';
import TbpHeader from './tbp-header';

/**
 * Khung chung cho khu TBP (cả 2 tab): header định danh + tab + thanh tháng.
 * Giữ nguyên khi chuyển tab -> không reset, cảm giác mượt; tháng dùng chung.
 */
export default async function TbpLayout({ children }: { children: React.ReactNode }) {
  const staff = await getStaffSession();
  const seeAll = !!staff && (staff.role === 'admin' || staff.viewAll);
  const departments = seeAll ? await getDepartments() : [];
  // Mặc định khi chưa chọn phòng: Admin = tất cả (''); view_all = phòng của chính mình.
  const defaultDept = staff && staff.role !== 'admin' ? staff.department || '' : '';
  // Khóa lịch sử go-live: TBP bị chặn theo historyMinMonth; Admin xem thoải mái (null).
  const cfg = await getSystemConfig();
  const minMonth = staff?.role === 'admin' ? null : cfg.historyMinMonth;

  return (
    <main className="tbp-page">
      <RememberGuard />

      <StickyTop>
        {staff && (
          <div className="ls-top">
            <div>
              <h1 style={{ margin: 0, fontSize: 18 }}>
                Duyệt giải trình công<span className="hide-mobile"> &amp; Chấm điểm NSCL</span>
              </h1>
              <div className="muted">{staff.department || 'Toàn công ty'}</div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              {staff.role === 'admin' && (
                <Link
                  href="/admin"
                  className="btn-undo"
                  style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
                >
                  <Icon name="settings" size={15} /> Quản trị
                </Link>
              )}
              <SignOutButton />
            </div>
          </div>
        )}

        <Suspense fallback={<div className="tbp-headrow" />}>
          <TbpHeader departments={departments} seeAll={seeAll} defaultDept={defaultDept} minMonth={minMonth} cutoffDay={cfg.viewCutoffDay} />
        </Suspense>
      </StickyTop>

      {children}
    </main>
  );
}

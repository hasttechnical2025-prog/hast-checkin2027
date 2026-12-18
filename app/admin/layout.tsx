import { Suspense } from 'react';
import { redirect } from 'next/navigation';
import { getStaffSession } from '@/lib/auth';
import AdminSidebar from './admin-sidebar';
import RememberGuard from '@/app/_components/RememberGuard';
import { ConfirmProvider } from '@/lib/confirm';
import AdminSubtabsBar from './_components/AdminSubtabsBar';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  // Phòng thủ nhiều lớp (#7): kiểm vai ngay tại layout, không phụ thuộc 100% vào middleware.
  const staff = await getStaffSession();
  if (!staff) redirect('/login');
  if (staff.role !== 'admin') redirect('/tbp');

  return (
    <div className="admin-shell">
      <RememberGuard />
      <Suspense fallback={null}>
        <AdminSidebar />
      </Suspense>
      <main className="admin-content">
        {/* Sub-tab ở LAYOUT -> luôn hiện khi đổi tab (không bị spinner loading.tsx nuốt) */}
        <Suspense fallback={null}>
          <AdminSubtabsBar />
        </Suspense>
        <ConfirmProvider>{children}</ConfirmProvider>
      </main>
    </div>
  );
}

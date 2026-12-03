import { Suspense } from 'react';
import AdminSidebar from './admin-sidebar';
import RememberGuard from '@/app/_components/RememberGuard';
import { ConfirmProvider } from '@/lib/confirm';
import AdminSubtabsBar from './_components/AdminSubtabsBar';

export default function AdminLayout({ children }: { children: React.ReactNode }) {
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

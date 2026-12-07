'use client';

import { usePathname, useSearchParams } from 'next/navigation';
import AdminTabs, { CONFIG_TABS, DATA_TABS } from './AdminTabs';

const CFG = new Set(['/admin/cau-hinh', '/admin/ca', '/admin/ngay-le', '/admin/su-co']);
const DATA = new Set(['/admin/bang-cong', '/admin/log']);

/**
 * Thanh sub-tab đặt Ở LAYOUT (ngoài ranh giới loading.tsx) -> đổi tab KHÔNG làm tab bar
 * biến mất theo spinner (giống TBP: tab ở layout, chỉ nội dung dưới mới loading).
 * Tự chọn bộ tab theo path; giữ ?m cho cụm Bảng công|Log.
 */
export default function AdminSubtabsBar() {
  const path = usePathname();
  const sp = useSearchParams();
  // Mobile: cụm Cấu hình chỉ còn mỗi "Chung" (Ca làm/Ngày lễ ẩn) -> ẩn luôn cả thanh cho gọn.
  if (CFG.has(path)) return <AdminTabs tabs={CONFIG_TABS} barHideMobile />;
  if (DATA.has(path)) {
    const m = sp.get('m');
    return <AdminTabs tabs={DATA_TABS} suffix={m ? `?m=${m}` : ''} />;
  }
  return null;
}

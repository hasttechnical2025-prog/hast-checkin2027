'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

/**
 * Thanh tab con theo ROUTE cho khu Admin (giống kiểu TBP 2-tab) — gom các trang cùng nhóm
 * dưới 1 mục sidebar. KHÔNG dùng Radix Tabs; mỗi tab là 1 trang riêng.
 */
export type AdminTab = { href: string; label: string; hideMobile?: boolean };

export const DATA_TABS: AdminTab[] = [
  { href: '/admin/bang-cong', label: 'Bảng công tháng' },
  { href: '/admin/log', label: 'Log chấm công' },
];

// Mobile chỉ cần "Chung" (Công tắc). Ca làm / Ngày lễ / Ngày sự cố là bảng -> ẩn trên mobile.
export const CONFIG_TABS: AdminTab[] = [
  { href: '/admin/cau-hinh', label: 'Chung' },
  { href: '/admin/ca', label: 'Ca làm', hideMobile: true },
  { href: '/admin/ngay-le', label: 'Ngày lễ', hideMobile: true },
  { href: '/admin/su-co', label: 'Ngày sự cố', hideMobile: true },
];

export default function AdminTabs({
  tabs,
  suffix = '',
  barHideMobile = false,
}: {
  tabs: AdminTab[];
  suffix?: string;
  barHideMobile?: boolean; // ẩn CẢ thanh tab trên mobile (dùng khi chỉ còn 1 tab -> thừa)
}) {
  const path = usePathname();
  return (
    <div className={`admin-subtabs${barHideMobile ? ' hide-mobile' : ''}`} role="tablist">
      {tabs.map((t) => (
        <Link
          key={t.href}
          href={`${t.href}${suffix}`}
          className={`admin-subtab${path === t.href ? ' active' : ''}${t.hideMobile ? ' hide-mobile' : ''}`}
          aria-current={path === t.href ? 'page' : undefined}
        >
          {t.label}
        </Link>
      ))}
    </div>
  );
}

'use client';

import Link, { useLinkStatus } from 'next/link';
import { usePathname, useSearchParams, useRouter } from 'next/navigation';
import { Icon, type IconName } from '@/app/_components/icons';
import { resolveViewMonth } from '@/lib/view-month';

const pad = (n: number) => String(n).padStart(2, '0');
const toM = (i: number) => `${Math.floor((i - 1) / 12)}-${pad(((i - 1) % 12) + 1)}`;

/**
 * URL giữ đồng thời tháng (?m) và phòng (?dept) -> đổi cái này không mất cái kia.
 * deptParam: null/'' = bỏ qua (dùng mặc định theo vai), 'all' = tất cả phòng, còn lại = tên phòng.
 */
function mkHref(base: string, mIdx: number, deptParam: string | null): string {
  const params = new URLSearchParams();
  params.set('m', toM(mIdx));
  if (deptParam) params.set('dept', deptParam);
  return `${base}?${params.toString()}`;
}

/** Đổi icon thành spinner khi link đang điều hướng (chuyển tháng -> hết "ngơ"). */
function NavIcon({ name }: { name: IconName }) {
  const { pending } = useLinkStatus();
  return pending ? <span className="nav-spinner" aria-hidden /> : <Icon name={name} size={18} />;
}

/**
 * Header dùng chung cho cả 2 tab TBP: [tab] + [chọn phòng] + [chọn tháng].
 * - Tháng ở ?m, phòng ở ?dept -> chuyển tab/tháng/phòng đều giữ các lựa chọn còn lại.
 * - Bộ chọn phòng chỉ hiện với vai Xem toàn công ty / Admin (seeAll).
 * - Không cho sang tháng tương lai (clamp theo giờ VN).
 */
export default function TbpHeader({
  departments,
  seeAll,
  defaultDept,
  minMonth = null,
  cutoffDay = 10,
}: {
  departments: string[];
  seeAll: boolean;
  defaultDept: string;
  minMonth?: string | null; // mốc SÀN "YYYY-MM" khóa lịch sử (null = không giới hạn / Admin)
  cutoffDay?: number; // ngày cutoff tháng mặc định (khớp server)
}) {
  const pathname = usePathname();
  const sp = useSearchParams();
  const router = useRouter();

  const vn = new Date(Date.now() + 7 * 3600 * 1000);
  const { year, month, idx, curIdx, minIdx } = resolveViewMonth(
    sp.get('m'),
    vn.getUTCFullYear(),
    vn.getUTCMonth() + 1,
    vn.getUTCDate(),
    minMonth,
    cutoffDay,
  );

  // Param phòng trên URL: null = chưa chọn (dùng mặc định theo vai); 'all' = tất cả; còn lại = tên phòng.
  const deptParam = sp.get('dept');
  // Phòng đang áp dụng: chưa chọn -> defaultDept (Admin='', view_all=phòng mình); 'all' -> tất cả.
  const effDept = deptParam === null ? defaultDept : deptParam === 'all' ? '' : deptParam;
  const selectValue = effDept === '' ? 'all' : effDept;

  const isNscl = pathname.startsWith('/tbp/nscl');
  const base = isNscl ? '/tbp/nscl' : '/tbp';
  const prevHref = idx - 1 >= minIdx ? mkHref(base, idx - 1, deptParam) : null;
  const nextHref = idx + 1 <= curIdx ? mkHref(base, idx + 1, deptParam) : null;

  const showDept = seeAll && departments.length > 1;

  return (
    <div className="tbp-headrow">
      <div className="tbp-tabs">
        <Link href={mkHref('/tbp', idx, deptParam)} className={`tbp-tablink${isNscl ? '' : ' active'}`}>
          Duyệt giải trình
        </Link>
        <Link href={mkHref('/tbp/nscl', idx, deptParam)} className={`tbp-tablink${isNscl ? ' active' : ''}`}>
          Bảng điểm NSCL
        </Link>
      </div>

      <div className="tbp-scope">
        {showDept && (
          <select
            className="tbp-select tbp-scope-dept"
            value={selectValue}
            onChange={(e) => router.push(mkHref(base, idx, e.target.value))}
            aria-label="Chọn phòng"
          >
            <option value="all">Tất cả phòng</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        )}

        <div className="ls-nav">
          {prevHref ? (
            <Link href={prevHref} className="ls-navbtn" aria-label="Tháng trước">
              <NavIcon name="chevLeft" />
            </Link>
          ) : (
            <span className="ls-navbtn disabled">
              <Icon name="chevLeft" size={18} />
            </span>
          )}
          <div className="ls-month">
            Tháng {month}/{year}
          </div>
          {nextHref ? (
            <Link href={nextHref} className="ls-navbtn" aria-label="Tháng sau">
              <NavIcon name="chevRight" />
            </Link>
          ) : (
            <span className="ls-navbtn disabled">
              <Icon name="chevRight" size={18} />
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

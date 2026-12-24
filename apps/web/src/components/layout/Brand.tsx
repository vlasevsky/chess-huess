import Link from 'next/link';
import { BRAND_MARK, SITE_NAME } from '@/features/about/brand';

/** Знак и название в шапке, ведут на главную. */
export function Brand() {
  return (
    <Link className="brand" href="/">
      <img src={BRAND_MARK} alt="" width={46} height={46} />
      {SITE_NAME}
    </Link>
  );
}

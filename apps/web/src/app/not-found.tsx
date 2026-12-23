import type { Metadata } from 'next';
import Link from 'next/link';
import { BoardBackground } from '@/components/board/BoardBackground';
import { SITE_NAME } from '@/features/about/brand';

export const metadata: Metadata = { title: 'Страница не найдена' };

export default function NotFound() {
  return (
    <main className="page about-page">
      <BoardBackground />
      <div className="about-shell">
        <header className="page-head">
          <Link className="brand" href="/">
            <img src="/assets/pieces/master-hall/wN.svg?v=2" alt="" width={26} height={26} />
            {SITE_NAME}
          </Link>
        </header>
        <div className="about">
          <h1 className="h2">Страница не найдена</h1>
          <p>Ссылка устарела или в ней опечатка.</p>
          <Link className="btn primary not-found-home" href="/">
            На главную
          </Link>
        </div>
      </div>
    </main>
  );
}

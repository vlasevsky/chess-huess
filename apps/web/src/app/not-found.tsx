import type { Metadata } from 'next';
import Link from 'next/link';
import { BoardBackground } from '@/components/board/BoardBackground';
import { Brand } from '@/components/layout/Brand';

export const metadata: Metadata = { title: 'Страница не найдена' };

export default function NotFound() {
  return (
    <main className="page about-page">
      <BoardBackground />
      <div className="about-shell">
        <header className="page-head">
          <Brand />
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

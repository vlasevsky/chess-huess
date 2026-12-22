import Link from 'next/link';
import type { ReactNode } from 'react';
import { BoardBackground } from '@/components/board/BoardBackground';
import { FriendNotices } from '@/components/friends/FriendNotices';
import { CONTACT_EMAIL, SITE_NAME } from './brand';

/** Общая раскладка /privacy и /terms: шапка как у /about, заголовок с датой и текст. */
export function LegalPage({ title, updated, children }: { title: string; updated: string; children: ReactNode }) {
  return (
    <main className="page about-page">
      <BoardBackground />
      <div className="about-shell">
        <header className="page-head">
          <Link className="brand" href="/">
            <img src="/assets/pieces/master-hall/wN.svg?v=2" alt="" width={26} height={26} />
            {SITE_NAME}
          </Link>
          <Link className="quiet-link" href="/">
            ← К доске
          </Link>
        </header>
        <FriendNotices />
        <article className="about legal">
          <h1>{title}</h1>
          <p>Обновлено {updated}</p>
          {children}
        </article>
      </div>
    </main>
  );
}

export function ContactLink() {
  return <a href={`mailto:${CONTACT_EMAIL}`}>{CONTACT_EMAIL}</a>;
}

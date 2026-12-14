import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'Страница не найдена — Магические шахматы',
};

export default function NotFound() {
  return (
    <main className="not-found">
      <section className="play-card not-found-card" aria-labelledby="not-found-title">
        <p className="not-found-code" aria-hidden="true">
          404
        </p>
        <h1 id="not-found-title">Такой клетки нет на доске</h1>
        <div className="play-actions">
          <Link className="btn primary" href="/">
            На главную
          </Link>
        </div>
      </section>
    </main>
  );
}

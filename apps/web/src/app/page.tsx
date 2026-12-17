import Link from 'next/link';
import { GuestBadge } from '@/components/profile/GuestBadge';
import { GameBoard } from '@/components/board/GameBoard';

export default function HomePage() {
  return (
    <main>
      <header className="home-header">
        <h1>Магические шахматы</h1>
        <nav aria-label="Режимы" className="home-modes">
          <Link className="btn primary" href="/ai">
            Против ИИ
          </Link>
          <Link className="btn" href="/play">
            Играть с другом
          </Link>
          <Link className="btn" href="/local">
            Вдвоём
          </Link>
        </nav>
        <Link className="quiet-link home-about" href="/about">
          О проекте
        </Link>
        <GuestBadge />
      </header>
      <section className="scene" aria-label="Доска">
        <GameBoard />
      </section>
    </main>
  );
}

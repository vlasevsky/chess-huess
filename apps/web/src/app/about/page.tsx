import type { Metadata } from 'next';
import Link from 'next/link';
import { BoardBackground } from '@/components/board/BoardBackground';
import { FriendNotices } from '@/components/friends/FriendNotices';
import { SITE_NAME, SITE_SLOGAN } from '@/features/about/brand';
import {
  ENGINE_LICENSE,
  SERVER_STOCKFISH_VERSION,
  STOCKFISH_JS_VERSION,
  STOCKFISH_VERSION,
} from '@/features/about/engineLicense';
import { RatedOnly } from '@/features/rated/RatedOnly';

export const metadata: Metadata = {
  title: 'О проекте',
  description: SITE_SLOGAN,
};

export default function AboutPage() {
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
        <div className="about">
          <h2>О проекте</h2>
          <p>{SITE_SLOGAN}</p>

        <section className="about-credit" aria-labelledby="about-engine">
          <h3 id="about-engine">Шахматный движок: Stockfish (GPLv3)</h3>
          <p>
            Бот и анализ работают на Stockfish {STOCKFISH_VERSION} (сборка stockfish.js {STOCKFISH_JS_VERSION}). Движок
            запускается прямо в браузере отдельным файлом, мы его не меняем. Он распространяется по лицензии GNU GPL
            версии 3.
          </p>
          <RatedOnly>
            <p>
              За ИИ-игроков в рейтинговых партиях играет Stockfish {SERVER_STOCKFISH_VERSION} на нашем сервере, тоже
              отдельной программой без изменений:{' '}
              <a href={ENGINE_LICENSE.serverStockfishSource} target="_blank" rel="noopener noreferrer">
                его исходники
              </a>
              .
            </p>
          </RatedOnly>
          <ul className="about-links">
            <li>
              <a href={ENGINE_LICENSE.stockfishSource} target="_blank" rel="noopener noreferrer">
                Исходники Stockfish {STOCKFISH_VERSION}
              </a>
            </li>
            <li>
              <a href={ENGINE_LICENSE.stockfishJsSource} target="_blank" rel="noopener noreferrer">
                Исходники сборки для браузера (stockfish.js {STOCKFISH_JS_VERSION})
              </a>
            </li>
            <li>
              <a href={ENGINE_LICENSE.copying} target="_blank" rel="noopener noreferrer">
                Текст лицензии (COPYING)
              </a>
            </li>
          </ul>
        </section>

        <section className="about-credit" aria-labelledby="about-art">
          <h3 id="about-art">Оформление и шрифты</h3>
          <p>
            Фигуры, доска и оформление выполнены в авторском стиле «Зал Мастера». Шрифты Alegreya SC и Alegreya Sans —
            Juan Pablo del Peral, Huerta Tipográfica, лицензия SIL Open Font License 1.1.
          </p>
        </section>
      </div>
      </div>
    </main>
  );
}

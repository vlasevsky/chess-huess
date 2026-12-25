'use client';

import { Crash } from '@/components/layout/Crash';
import './globals.css';

/** Упала общая оболочка: страница рисует свои `<html>` и `<body>`, шрифты — запасные. */
export default function GlobalError({ retry }: { retry: () => void }) {
  return (
    <html lang="ru">
      <body>
        <title>Страница не открылась · ChessBerry</title>
        <Crash onRetry={retry} />
      </body>
    </html>
  );
}

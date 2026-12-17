import { createRequire } from 'node:module';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { STOCKFISH_JS_VERSION, STOCKFISH_VERSION } from '@/features/about/engineLicense';
import AboutPage from './page';

const require = createRequire(import.meta.url);

describe('AboutPage', () => {
  it('называет движок и лицензию', () => {
    render(<AboutPage />);
    expect(screen.getByRole('heading', { name: 'Шахматный движок: Stockfish (GPLv3)' })).toBeInTheDocument();
  });

  it('ведёт на исходники Stockfish на теге версии и на текст лицензии', () => {
    render(<AboutPage />);
    expect(screen.getByRole('link', { name: /^Исходники Stockfish/ })).toHaveAttribute(
      'href',
      `https://github.com/official-stockfish/Stockfish/tree/sf_${STOCKFISH_VERSION}`,
    );
    expect(screen.getByRole('link', { name: /stockfish\.js/ })).toHaveAttribute(
      'href',
      `https://github.com/nmrugg/stockfish.js/tree/v${STOCKFISH_JS_VERSION}`,
    );
    expect(screen.getByRole('link', { name: 'Текст лицензии (COPYING)' })).toHaveAttribute(
      'href',
      '/engine/COPYING.txt',
    );
  });

  it('версии совпадают с установленным npm-пакетом stockfish', () => {
    const pkg = require('stockfish/package.json') as { version: string; buildVersion: string };
    expect(STOCKFISH_JS_VERSION).toBe(pkg.version);
    expect(STOCKFISH_VERSION).toBe(pkg.buildVersion);
  });
});

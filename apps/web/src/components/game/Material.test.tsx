import { materialOf } from '@chess/chess-core';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { materialLabel, PlateMaterial } from './Material';

describe('PlateMaterial', () => {
  it('фигуры соперника группами по типу, перевес только у ведущего', () => {
    // Белые взяли две пешки и ладью, чёрные — коня: у белых +4.
    const m = materialOf('1nbqkbnr/ppp1p1pp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQk - 0 1');
    const { container } = render(
      <>
        <PlateMaterial color="w" material={m} />
        <PlateMaterial color="b" material={m} />
      </>,
    );
    const white = screen.getByTestId('material-w');
    expect(white).toHaveAccessibleName('Взято: пешка ×2, ладья. Перевес +4');
    expect([...white.querySelectorAll('.play-captured')].map((g) => [g.className, g.querySelectorAll('img').length])).toEqual([
      ['play-captured b', 2],
      ['play-captured b', 1],
    ]);
    expect(white.querySelector('.play-captured img')).toHaveAttribute('src', '/assets/pieces/cburnett/bP.svg');
    expect(white.querySelector('.play-advantage')).toHaveTextContent('+4');
    const black = screen.getByTestId('material-b');
    expect(black).toHaveAccessibleName('Взято: конь');
    expect(black.querySelector('.play-captured.w img')).toHaveAttribute('src', '/assets/pieces/cburnett/wN.svg');
    expect(black.querySelector('.play-advantage')).toBeNull();
    expect(container.querySelectorAll('.play-material')).toHaveLength(2);
  });

  it('больше трёх одинаковых — одна фигура и «×N»', () => {
    const m = materialOf('4k3/pppppppp/8/8/8/8/8/4K3 w - - 0 1');
    render(<PlateMaterial color="b" material={m} />);
    const pawns = screen.getByTestId('material-b').querySelector('[data-piece="p"]')!;
    expect(pawns.querySelectorAll('img')).toHaveLength(1);
    expect(pawns).toHaveTextContent('×8');
  });

  it('ничего не взято и перевеса нет — ничего не рисуем', () => {
    const { container } = render(<PlateMaterial color="w" material={materialOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('перевес без взятых (превращение) — только «+N»', () => {
    expect(materialLabel([], 8)).toBe('Перевес +8');
  });
});

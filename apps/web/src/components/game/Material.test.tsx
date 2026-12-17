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
    expect([...white.querySelectorAll('.play-captured')].map((g) => [g.className, g.textContent])).toEqual([
      ['play-captured b', '♟\uFE0E♟\uFE0E'],
      ['play-captured b', '♜\uFE0E'],
    ]);
    expect(white.querySelector('.play-advantage')).toHaveTextContent('+4');
    const black = screen.getByTestId('material-b');
    expect(black).toHaveAccessibleName('Взято: конь');
    expect(black.querySelector('.play-captured.w')).toHaveTextContent('♞');
    expect(black.querySelector('.play-advantage')).toBeNull();
    expect(container.querySelectorAll('.play-material')).toHaveLength(2);
  });

  it('ничего не взято и перевеса нет — ничего не рисуем', () => {
    const { container } = render(<PlateMaterial color="w" material={materialOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('перевес без взятых (превращение) — только «+N»', () => {
    expect(materialLabel([], 8)).toBe('Перевес +8');
  });
});

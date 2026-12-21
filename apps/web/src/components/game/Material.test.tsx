import { materialOf } from '@chess/chess-core';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { MATERIAL_GAP, MATERIAL_STEP, materialLabel, materialUnits, PlateMaterial } from './Material';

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
    expect(white.querySelector('.play-captured img')).toHaveAttribute('src', '/assets/pieces/master-hall/bP.svg?v=2');
    expect(white.querySelector('.play-advantage')).toHaveTextContent('+4');
    const black = screen.getByTestId('material-b');
    expect(black).toHaveAccessibleName('Взято: конь');
    expect(black.querySelector('.play-captured.w img')).toHaveAttribute('src', '/assets/pieces/master-hall/wN.svg?v=2');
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

  it('ширина строки в фигурах: стопка сдвинута на STEP, между группами GAP (CHE-74)', () => {
    expect(materialUnits(['n'], 0)).toBe(1);
    expect(materialUnits(['p', 'p', 'p'], 0)).toBeCloseTo(1 + 2 * MATERIAL_STEP);
    expect(materialUnits(['p', 'n'], 0)).toBeCloseTo(2 + MATERIAL_GAP);
    // «×8» и «+22» длиннее одной фигуры, но короче строки из восьми.
    const pawns = materialUnits(Array(8).fill('p'), 0);
    expect(pawns).toBeGreaterThan(1);
    expect(pawns).toBeLessThan(1 + 2 * MATERIAL_STEP);
    expect(materialUnits(['p'], 22)).toBeGreaterThan(materialUnits(['p'], 2));
  });

  it('взяты все 15 фигур: строка сжимается под плашку через --mat-u', () => {
    // Чёрные остались с одним королём: белые взяли 8 пешек, 2 коня, 2 слона, 2 ладьи и ферзя.
    const m = materialOf('4k3/8/8/8/8/8/PPPPPPPP/RNBQKBNR w KQ - 0 1');
    render(<PlateMaterial color="w" material={m} />);
    const el = screen.getByTestId('material-w');
    expect(el).toHaveAccessibleName('Взято: пешка ×8, конь ×2, слон ×2, ладья ×2, ферзь. Перевес +39');
    // Пешки свёрнуты, остальные стопками: 1 + 2 + 2 + 2 + 1 картинок.
    expect(el.querySelectorAll('img')).toHaveLength(8);
    expect(el.querySelector('[data-piece="p"] .play-count')).toHaveTextContent('×8');
    const row = el.querySelector<HTMLElement>('.play-material-row')!;
    const u = Number(row.style.getPropertyValue('--mat-u'));
    expect(u).toBe(materialUnits(m.captured.w, 39));
    // Худший случай — около 10 фигур в длину: на плашке 390×844 (строка ~136 px) фигура ≥ 13 px.
    expect(u).toBeLessThanOrEqual(10.5);
    expect(row.style.getPropertyValue('--mat-step')).toBe(String(MATERIAL_STEP));
  });

  it('ничего не взято и перевеса нет — ничего не рисуем', () => {
    const { container } = render(<PlateMaterial color="w" material={materialOf('rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1')} />);
    expect(container).toBeEmptyDOMElement();
  });

  it('перевес без взятых (превращение) — только «+N»', () => {
    expect(materialLabel([], 8)).toBe('Перевес +8');
  });
});

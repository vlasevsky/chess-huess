import { act, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from './game/boardStore';
import { ChessBoard } from './ChessBoard';

afterEach(() => {
  useBoardStore.getState().loadMoves([]);
  vi.restoreAllMocks();
  // jsdom без WAAPI: убираем заглушку, если ставили.
  delete (Element.prototype as Partial<Element>).animate;
});

const play = (uci: string, san: string) => act(() => useBoardStore.getState().playMove([uci, san]));

describe('VFX хода (CHE-39)', () => {
  it('постановка: пыль под фигурой только после живого хода, не после восстановления позиции', () => {
    useBoardStore.getState().loadMoves([['e2e4', 'e4']]);
    const { container } = render(<ChessBoard />);
    expect(container.querySelector('.cb-fx')).toBeNull();
    play('e7e5', 'e5');
    expect(container.querySelectorAll('.cb-dust')).toHaveLength(1);
    expect(container.querySelector('.cb-fx.under')).toHaveAttribute('data-ply', '2');
    act(() => useBoardStore.getState().loadMoves([['e2e4', 'e4'], ['e7e5', 'e5']]));
    expect(container.querySelector('.cb-fx')).toBeNull();
  });

  it('взятие: искры на клетке взятой фигуры (на проходе — клетка пешки), ждут прихода атакующего', () => {
    useBoardStore.getState().loadMoves([
      ['e2e4', 'e4'],
      ['a7a6', 'a6'],
      ['e4e5', 'e5'],
      ['d7d5', 'd5'],
    ]);
    const { container } = render(<ChessBoard />);
    play('e5d6', 'exd6');
    const spark = container.querySelector<HTMLElement>('[data-fx="capture"]');
    // d5 за белых: колонка 3, строка 3.
    expect(spark?.style.transform).toBe('translate(300%, 300%)');
    expect(container.querySelectorAll('.cb-ray')).toHaveLength(8);
    expect(Number.parseInt(container.querySelector<HTMLElement>('.cb-pop')!.style.animationDelay)).toBeGreaterThan(0);
    // Следующий ход обрывает искры.
    play('a6a5', 'a5');
    expect(container.querySelector('[data-fx="capture"]')).toBeNull();
  });

  it('шах — импульс под королём; мат — вспышка и погасший король, после реконнекта без вспышки', () => {
    useBoardStore.getState().loadMoves([
      ['e2e4', 'e4'],
      ['f7f6', 'f6'],
    ]);
    const { container } = render(<ChessBoard />);
    play('d1h5', 'Qh5+');
    expect(container.querySelector('.cb-check-pulse')).not.toBeNull();
    expect(container.querySelector('[data-square="e8"]')).toHaveClass('check');
    expect(container.querySelector('[data-square="e8"] .cb-alert circle')).not.toBeNull();

    act(() => useBoardStore.getState().loadMoves([['f2f3', 'f3'], ['e7e5', 'e5'], ['g2g4', 'g4']]));
    play('d8h4', 'Qh4#');
    // Вспышка — под фигурами: атакованного короля она не закрывает (CHE-284).
    expect(container.querySelector('.cb-fx.under [data-fx="mate"]')).not.toBeNull();
    expect(container.querySelector('[data-square="e1"] .cb-alert rect')).not.toBeNull();
    expect(container.querySelector('.cb-check-pulse')).toBeNull();
    const king = container.querySelector<HTMLElement>('[data-piece="wk"]');
    expect(king).toHaveClass('fallen');
    expect(Number.parseInt(king!.style.getPropertyValue('--fall-delay'))).toBeGreaterThan(0);

    act(() => useBoardStore.getState().loadMoves([['f2f3', 'f3'], ['e7e5', 'e5'], ['g2g4', 'g4'], ['d8h4', 'Qh4#']]));
    expect(container.querySelector('[data-fx="mate"]')).toBeNull();
    expect(container.querySelector('[data-piece="wk"]')).toHaveClass('fallen');
  });

  it('взятие с шахом: искры под фигурами, без шаха — над ними (CHE-284)', () => {
    useBoardStore.getState().loadMoves([['e2e4', 'e4'], ['e7e5', 'e5'], ['d1h5', 'Qh5'], ['b8c6', 'Nc6']]);
    const { container } = render(<ChessBoard />);
    play('h5f7', 'Qxf7+');
    expect(container.querySelector('.cb-fx.under [data-fx="capture"]')).not.toBeNull();
    expect(container.querySelector('.cb-fx.over [data-fx="capture"]')).toBeNull();
    play('e8f7', 'Kxf7');
    expect(container.querySelector('.cb-fx.over [data-fx="capture"]')).not.toBeNull();
    expect(container.querySelector('.cb-alert')).toBeNull();
  });

  it('сквош фигуры и дрожь клетки — WAAPI, следующий ход их отменяет (блиц не ждёт)', () => {
    const cancel = vi.fn();
    const animate = vi.fn(() => ({ cancel }) as unknown as Animation);
    Element.prototype.animate = animate as unknown as Element['animate'];
    useBoardStore.getState().loadMoves([['e2e4', 'e4'], ['d7d5', 'd5']]);
    const { container } = render(<ChessBoard />);
    play('e4d5', 'exd5');
    const targets = animate.mock.contexts as Element[];
    expect(targets).toHaveLength(2);
    expect(targets[0]).toBe(container.querySelector('[data-piece="wp"].mover img, [data-piece="wp"].mover svg'));
    expect(targets[1]).toBe(container.querySelector('[data-square="d5"]'));
    play('d8d5', 'Qxd5');
    expect(cancel).toHaveBeenCalledTimes(2);
  });

  it('prefers-reduced-motion: без WAAPI-движения', () => {
    const animate = vi.fn();
    Element.prototype.animate = animate as unknown as Element['animate'];
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('reduce'), media: q }) as MediaQueryList);
    render(<ChessBoard />);
    play('e2e4', 'e4');
    expect(animate).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

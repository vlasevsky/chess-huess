import { beforeEach, describe, expect, it } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { useSettings } from '@/features/settings/settingsStore';
import { freeBoardStatus, freeOpenings, onFreeSquare, useFreeBoard } from './freeBoardStore';

const free = useFreeBoard.getState;
const board = useBoardStore.getState;
const play = (...ucis: string[]) => ucis.forEach((uci) => expect(free().move(uci), uci).toBe(true));
const sans = () => free().moves.map(([, san]) => san);
const at = (square: string) => board().pieces.find((p) => p.square === square);
const click = (...squares: string[]) => squares.forEach((sq) => onFreeSquare(sq));

beforeEach(() => {
  localStorage.clear();
  useSettings.setState({ autoQueen: false });
  free().open();
});

describe('Свободная доска (CHE-256)', () => {
  it('ходит за обе стороны по очереди: белые начинают, чужая фигура не выбирается', () => {
    click('e7');
    expect(board().input.selected).toBeNull();
    click('e2', 'e4');
    expect(freeBoardStatus(free())).toBe('Ход чёрных');
    click('d2');
    expect(board().input.selected).toBeNull();
    click('e7', 'e5');
    expect(sans()).toEqual(['e4', 'e5']);
  });

  it('нелегальный ход не проходит', () => {
    click('e2', 'e5');
    expect(free().move('e2e5')).toBe(false);
    expect(free()).toMatchObject({ moves: [], ply: 0, touched: false });
    expect(at('e2')).toBeDefined();
  });

  it('«Назад» и «Вперёд» — по полуходу, новый ход заменяет продолжение', () => {
    play('e2e4', 'e7e5', 'g1f3');
    free().back();
    free().back();
    expect(free().ply).toBe(1);
    expect(at('e7')).toBeDefined();
    free().forward();
    expect(at('e5')).toBeDefined();
    free().back();
    play('c7c5');
    expect(sans()).toEqual(['e4', 'c5']);
    free().forward();
    expect(free().ply).toBe(2);
    free().back();
    free().back();
    free().back();
    expect(free().ply).toBe(0);
  });

  it('«Собрать фигуры» и «Вернуть позицию»: место в истории прежнее, следующий ход снимает возврат', () => {
    free().clear();
    expect(free().cleared).toBeNull();
    play('e2e4', 'e7e5', 'g1f3');
    free().back();
    free().clear();
    expect(at('e2')).toBeDefined();
    expect(freeBoardStatus(free())).toBe('Ход белых');
    free().restore();
    expect(free()).toMatchObject({ ply: 2, cleared: null });
    expect(sans()).toEqual(['e4', 'e5', 'Nf3']);
    free().clear();
    play('d2d4');
    expect(free().cleared).toBeNull();
    free().restore();
    expect(sans()).toEqual(['d4']);
  });

  it('откат сохраняет право рокировки, взятие на проходе и счёт повторений', () => {
    play('e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1f1', 'g8f6');
    free().back();
    free().back();
    play('e1g1');
    expect(sans().at(-1)).toBe('O-O');
    expect(at('f1')?.kind).toBe('r');

    free().open();
    play('e2e4', 'a7a6', 'e4e5', 'd7d5', 'a2a3');
    free().back();
    play('e5d6');
    expect(sans().at(-1)).toBe('exd6');
    expect(at('d5')).toBeUndefined();

    free().open();
    play('g1f3', 'g8f6', 'f3g1', 'f6g8', 'g1f3', 'g8f6', 'f3g1', 'f6g8');
    expect(freeBoardStatus(free())).toBe('Ничья: повторение');
    free().back();
    expect(freeBoardStatus(free())).toBe('Ход чёрных');
  });

  it('превращение: выбор фигуры, отмена и откат во время выбора', async () => {
    const line = ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'h7h6'];
    play(...line);
    click('b7', 'a8');
    expect(board().promotion).toMatchObject({ from: 'b7', to: 'a8' });
    board().answerPromotion(null);
    await Promise.resolve();
    expect(free().ply).toBe(8);
    click('b7', 'a8');
    board().answerPromotion('n');
    await Promise.resolve();
    expect(sans().at(-1)).toBe('bxa8=N');
    free().back();
    click('b7', 'a8');
    free().back();
    await Promise.resolve();
    expect(board().promotion).toBeNull();
    expect(free().ply).toBe(7);
  });

  it('шах, мат и пат: итог назван, ходов больше нет, откат и сброс работают', () => {
    play('e2e4', 'f7f6', 'd1h5');
    expect(freeBoardStatus(free())).toBe('Шах! Ход чёрных');

    free().open();
    play('f2f3', 'e7e5', 'g2g4', 'd8h4');
    expect(freeBoardStatus(free())).toBe('Мат. Победа чёрных');
    expect(board().mated).toBe(true);
    click('a2');
    expect(board().input.selected).toBeNull();
    free().back();
    expect(board().mated).toBe(false);
    play('b8c6');
    free().clear();
    expect(board().checked).toBeNull();

    free().open();
    play(
      'e2e3', 'a7a5', 'd1h5', 'a8a6', 'h5a5', 'h7h5', 'h2h4', 'a6h6', 'a5c7', 'f7f6',
      'c7d7', 'e8f7', 'd7b7', 'd8d3', 'b7b8', 'd3h7', 'b8c8', 'f7g6', 'c8e6',
    );
    expect(freeBoardStatus(free())).toBe('Пат. Ничья');
  });

  it('сторона закрепляется первым ходом и меняется только кнопкой', () => {
    board().setOrientation('b');
    expect(free().orientation).toBeNull();
    play('e2e4', 'e7e5');
    expect(free().orientation).toBe('b');
    free().flip();
    expect(free().orientation).toBe('w');
    free().clear();
    expect(free().orientation).toBe('w');
  });

  describe('дебют (CHE-264)', () => {
    /** Дебют позиции на доске: первые `ply` полуходов. */
    const opening = () => freeOpenings(free().moves)[free().ply - 1];
    const SPANISH = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5'];

    it('1.e4 e5 2.Кf3 Кc6 3.Сb5 — «Испанская партия», откат и новая ветка меняют название', () => {
      play(...SPANISH);
      expect(opening()).toEqual({ name: 'Испанская партия', known: true });
      free().back();
      expect(opening()).toEqual({ name: 'Дебют королевского коня', known: true });
      play('f1c4');
      expect(opening()).toEqual({ name: 'Итальянская партия', known: true });
      free().flip();
      expect(opening()?.name).toBe('Итальянская партия');
      free().clear();
      expect(opening()).toBeUndefined();
      free().restore();
      expect(opening()?.name).toBe('Итальянская партия');
    });

    it('неизвестная линия без названия, вышедшая из базы помнит последнее, перестановка узнаётся', () => {
      play('a2a3', 'a7a6');
      expect(opening()).toEqual({ name: null, known: false });
      free().open();
      play(...SPANISH, 'h7h5');
      expect(opening()).toEqual({ name: 'Испанская партия', known: false });
      free().open();
      play('g1f3', 'b8c6', 'e2e4', 'e7e5', 'f1b5');
      expect(opening()).toEqual({ name: 'Испанская партия', known: true });
    });

    it('выбор хода ставит его позицию и сохраняет продолжение, другой ход его заменяет', () => {
      play(...SPANISH);
      free().goTo(2);
      expect(free().ply).toBe(2);
      expect(at('g1')).toBeDefined();
      expect(sans()).toHaveLength(5);
      free().goTo(3);
      expect(at('f3')).toBeDefined();
      free().goTo(9);
      free().goTo(-1);
      expect(free().ply).toBe(3);
      free().goTo(2);
      play('f2f4');
      expect(sans()).toEqual(['e4', 'e5', 'f4']);
      expect(opening()?.name).toBe('Королевский гамбит');
    });
  });

  it('ничего не пишет в localStorage, а уход оставляет общую доску чистой', () => {
    const before = { ...localStorage };
    board().setOnSquare(onFreeSquare);
    play('f2f3', 'e7e5', 'g2g4', 'd8h4');
    expect({ ...localStorage }).toEqual(before);
    free().close();
    expect(board()).toMatchObject({ ply: 0, mated: false, checked: null, lastMove: null, onSquare: null, live: false });
    expect(free()).toMatchObject({ moves: [], touched: false, orientation: null });
  });
});

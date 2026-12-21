import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Analysis } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { useReviewScene } from './hooks';
import { ReviewBoardLayer, ReviewButton, ReviewNote, ReviewPanel } from './Review';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';
import { scholarAnalysis, scholarGame } from './testing';

let finish: ((a: Analysis) => void) | null = null;
let fail: ((e: unknown) => void) | null = null;

beforeEach(() => {
  setReviewAnalyzer(
    () =>
      new Promise<Analysis>((resolve, reject) => {
        finish = resolve;
        fail = reject;
      }),
  );
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  useReviewStore.getState().reset();
  useBoardStore.getState().reset();
  setReviewAnalyzer(null);
  vi.restoreAllMocks();
});

const PLAYERS = { w: { name: 'Игрок #482', avatar: 1 as const }, b: { name: 'Тихий Филин', avatar: 3 as const } };

function Screen() {
  useReviewScene();
  return (
    <>
      <div className="board-box">
        <ReviewBoardLayer />
      </div>
      <ReviewPanel players={PLAYERS} me="w" meta="4 хода · 5+0" actions={<div className="row"><button type="button">Новая партия</button></div>} />
    </>
  );
}

async function openDone() {
  const g = scholarGame();
  useReviewStore.getState().prepare(g);
  await act(async () => finish!(scholarAnalysis(g)));
  act(() => useReviewStore.getState().openReview());
  render(<Screen />);
}

const key = (k: string) => act(() => void fireEvent.keyDown(window, { key: k }));
const current = () => screen.getByTestId('review-current');

describe('экран разбора', () => {
  it('итог, точность и сводка 11 категорий', async () => {
    await openDone();
    expect(screen.getByRole('heading', { name: 'Разбор партии' })).toBeInTheDocument();
    expect(screen.getByText('Победа')).toBeInTheDocument();
    expect(screen.getByText(/мат · 4 хода · 5\+0/)).toBeInTheDocument();
    expect(screen.getByTestId('review-w')).toHaveTextContent('%');
    expect(screen.getByTestId('cat-blunder')).toHaveTextContent(/^0.*Зевки1$/);
  });

  it('открывается на сводке; вкладка «По ходам» и ← → Home End листают ходы', async () => {
    await openDone();
    expect(screen.getByRole('tab', { name: 'Сводка' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('review-miss-card')).toHaveTextContent('Ход 3… ♘f6');
    fireEvent.click(screen.getByRole('tab', { name: 'По ходам' }));
    expect(current()).toHaveTextContent('4.♕xf7#Лучший');
    expect(screen.getByRole('button', { name: 'Следующий ход' })).toBeDisabled();
    expect(useBoardStore.getState().ply).toBe(7);

    key('ArrowLeft');
    expect(current()).toHaveTextContent('3…♘f6Зевок');
    expect(current()).toHaveTextContent('Лучше было ♕e7');
    expect(useBoardStore.getState().ply).toBe(6);
    expect(useBoardStore.getState().lastMove).toEqual(['g8', 'f6']);

    key('Home');
    expect(current()).toHaveTextContent('Начальная позиция');
    expect(screen.getByRole('button', { name: 'К началу партии' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Предыдущий ход' })).toBeDisabled();

    key('ArrowRight');
    expect(current()).toHaveTextContent('1.e4');
    key('End');
    expect(useReviewStore.getState().ply).toBe(7);

    fireEvent.click(screen.getByRole('button', { name: 'К началу партии' }));
    fireEvent.click(screen.getByRole('button', { name: 'Следующий ход' }));
    expect(useReviewStore.getState().ply).toBe(1);
  });

  it('кнопка «Начать разбор» переводит из сводки на первый ключевой момент, в подвале — «Следующий момент»', async () => {
    await openDone();
    fireEvent.click(screen.getByTestId('review-start'));
    expect(screen.getByRole('tab', { name: 'По ходам' })).toHaveAttribute('aria-selected', 'true');
    expect(useReviewStore.getState().ply).toBe(3);
    expect(screen.getByTestId('review-next-error')).toHaveTextContent('Следующий момент');
    fireEvent.click(screen.getByTestId('review-next-error'));
    expect(useReviewStore.getState().ply).toBe(6);
    expect(current()).toHaveTextContent('3…♘f6Зевок');
    expect(screen.getByTestId('review-moves').querySelector('li.cur-row')).not.toBeNull();
  });

  it('зевок: клетка цветом оценки, бейдж и стрелка лучшего хода; лучший ход — без стрелки', async () => {
    await openDone();
    expect(screen.getByTestId('review-layer')).toHaveAttribute('data-rate', 'great');
    expect(screen.queryByTestId('best-arrow')).toBeNull();
    key('ArrowLeft');
    const layer = screen.getByTestId('review-layer');
    expect(layer).toHaveAttribute('data-rate', 'blunder');
    expect(layer).toHaveAttribute('data-square', 'f6');
    expect(layer).toHaveTextContent('??');
    expect(screen.getByTestId('best-arrow')).toHaveAttribute('data-to', 'e7');
    key('Home');
    expect(screen.queryByTestId('review-layer')).toBeNull();
  });

  it('точка на графике ведёт к ходу', async () => {
    await openDone();
    fireEvent.click(screen.getByRole('button', { name: '3… Nf6 — Зевок' }));
    expect(useReviewStore.getState().ply).toBe(6);
  });

  it('«Показать продолжение» проигрывает линию на доске без зацикливания и возвращает к партии', async () => {
    await openDone();
    fireEvent.click(screen.getByRole('button', { name: '3… Nf6 — Зевок' }));
    fireEvent.click(screen.getByTestId('review-show-line'));
    expect(screen.getByTestId('review-preview-bar')).toBeInTheDocument();
    expect(useBoardStore.getState().ply).toBe(7);
    fireEvent.click(screen.getByRole('button', { name: 'К партии' }));
    expect(screen.queryByTestId('review-preview-bar')).toBeNull();
    expect(useBoardStore.getState().ply).toBe(6);
  });

  it('пока открыта модалка, стрелки не листают', async () => {
    await openDone();
    act(() => useReviewStore.getState().setShareOpen(true));
    key('ArrowLeft');
    expect(useReviewStore.getState().ply).toBe(7);
  });

  it('движок считает: прогресс, навигация работает, «Поделиться» неактивна', () => {
    useReviewStore.getState().prepare(scholarGame());
    act(() => useReviewStore.getState().openReview());
    render(<Screen />);
    expect(screen.getByRole('status')).toHaveTextContent('Разбираем партию…0 из 7');
    fireEvent.click(screen.getByRole('tab', { name: 'По ходам' }));
    expect(screen.getByRole('button', { name: /Поделиться карточкой/ })).toBeDisabled();
    expect(current()).toHaveTextContent('Оценка появится');
    key('ArrowLeft');
    expect(current()).toHaveTextContent('3…♘f6');
  });

  it('движок упал: карточка ошибки, точность «—», повтор', async () => {
    useReviewStore.getState().prepare(scholarGame());
    act(() => useReviewStore.getState().openReview());
    render(<Screen />);
    await act(async () => fail!(new Error('OOM')));
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось разобрать партию');
    expect(screen.getByTestId('review-w')).toHaveTextContent('—');
    fireEvent.click(screen.getByRole('button', { name: /Повторить разбор/ }));
    expect(useReviewStore.getState().status).toBe('loading');
  });
});

describe('вход в разбор из итога', () => {
  it('«Разобрать партию» и строка о фоне; короткая партия — ничего', async () => {
    const { rerender } = render(
      <>
        <ReviewButton />
        <ReviewNote />
      </>,
    );
    expect(screen.queryByRole('button', { name: 'Разобрать партию' })).toBeNull();
    act(() => useReviewStore.getState().prepare(scholarGame()));
    rerender(
      <>
        <ReviewButton />
        <ReviewNote />
      </>,
    );
    expect(screen.getByText('Разбор уже готовится')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Разобрать партию' }));
    expect(useReviewStore.getState()).toMatchObject({ open: true, ply: 7 });
  });
});

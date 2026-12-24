import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Analysis, Color } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { useReviewScene } from './hooks';
import { ReviewBoardLayer, ReviewButton, ReviewNote, ReviewPanel } from './Review';
import { RETRY_SHOW_MS, useReviewRetry } from './retry';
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

function Screen({ me = 'w' }: { me?: Color }) {
  useReviewScene();
  return (
    <>
      <div className="board-box">
        <ReviewBoardLayer />
      </div>
      <ReviewPanel players={PLAYERS} me={me} meta="4 хода · 5+0" actions={<div className="row"><button type="button">Новая партия</button></div>} />
    </>
  );
}

async function openDone(me: Color = 'w') {
  const g = scholarGame();
  useReviewStore.getState().prepare(g);
  await act(async () => finish!(scholarAnalysis(g)));
  act(() => useReviewStore.getState().openReview());
  render(<Screen me={me} />);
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
    expect(useReviewStore.getState().cursor.ply).toBe(7);

    fireEvent.click(screen.getByRole('button', { name: 'К началу партии' }));
    fireEvent.click(screen.getByRole('button', { name: 'Следующий ход' }));
    expect(useReviewStore.getState().cursor.ply).toBe(1);
  });

  it('«Начать разбор» открывает начальную позицию, «Дальше» — следующий ход; в карточке видно, чей он', async () => {
    await openDone();
    fireEvent.click(screen.getByTestId('review-start'));
    expect(screen.getByRole('tab', { name: 'По ходам' })).toHaveAttribute('aria-selected', 'true');
    expect(current()).toHaveTextContent('Начальная позиция');
    const next = screen.getByTestId('review-next');
    fireEvent.click(next);
    expect(screen.getByTestId('review-who')).toHaveTextContent(/^Ваш ход$/);
    fireEvent.click(next);
    expect(screen.getByTestId('review-who')).toHaveTextContent(/^Тихий Филин$/);
    // Ошибся только соперник: «К моей ошибке» нет, его зевок — один экран.
    expect(screen.queryByTestId('review-own-error')).toBeNull();
    for (let i = 0; i < 4; i++) fireEvent.click(next);
    expect(current()).toHaveTextContent('3…♘f6Зевок');
    fireEvent.click(next);
    expect(useReviewStore.getState().cursor).toEqual({ ply: 7, step: 'played' });
    expect(next).toHaveTextContent('К сводке');
    fireEvent.click(next);
    expect(screen.getByTestId('review-start')).toBeInTheDocument();
  });

  it('своя ошибка: четыре шага, на каждом не больше одной стрелки, «Назад» — на шаг', async () => {
    await openDone('b');
    fireEvent.click(screen.getByTestId('review-start'));
    fireEvent.click(screen.getByRole('button', { name: 'К моей ошибке (1/1)' }));
    const next = () => fireEvent.click(screen.getByTestId('review-next'));
    const arrows = () => [screen.queryAllByTestId('best-arrow').length, screen.queryAllByTestId('reply-arrow').length];

    expect(current()).toHaveTextContent('Ваш ход. Что бы вы сыграли?');
    expect(screen.queryByTestId('review-own-error')).toBeNull();
    expect(useBoardStore.getState().ply).toBe(5);
    expect(arrows()).toEqual([0, 0]);
    next();
    expect(current()).toHaveTextContent('Вы сыграли ♘f6. Зевок');
    expect(useBoardStore.getState().ply).toBe(6);
    expect(screen.getByTestId('review-layer')).toHaveAttribute('data-square', 'f6');
    expect(arrows()).toEqual([0, 0]);
    next();
    expect(current()).toHaveTextContent('Соперник ставит мат: ♕xf7#');
    expect(arrows()).toEqual([0, 1]);
    next();
    expect(current()).toHaveTextContent('Лучше было ♕e7');
    expect(useBoardStore.getState().ply).toBe(5);
    expect(arrows()).toEqual([1, 0]);

    fireEvent.click(screen.getByTestId('review-show-line'));
    expect(useBoardStore.getState().lastMove).toEqual(['d8', 'e7']);
    fireEvent.click(screen.getByRole('button', { name: 'К партии' }));
    expect(useReviewStore.getState().cursor).toEqual({ ply: 6, step: 'better' });

    key('ArrowLeft');
    expect(useReviewStore.getState().cursor.step).toBe('punish');
    next();
    next();
    expect(current()).toHaveTextContent('4.♕xf7#');
    key('ArrowLeft');
    expect(useReviewStore.getState().cursor).toEqual({ ply: 6, step: 'better' });
  });

  it('клик по списку ходов открывает сделанный ход', async () => {
    await openDone('b');
    fireEvent.click(screen.getByRole('tab', { name: 'По ходам' }));
    fireEvent.click(screen.getByRole('button', { name: /♘f6/ }));
    expect(useReviewStore.getState().cursor).toEqual({ ply: 6, step: 'played' });
  });

  it('«Найти лучший ход»: доска принимает ход, верный ответ открывает стрелку', async () => {
    await openDone('b');
    act(() => useReviewStore.getState().startReview());
    act(() => useReviewStore.getState().toOwnError());
    expect(useBoardStore.getState().onSquare).toBeNull();
    fireEvent.click(screen.getByTestId('retry-start'));
    vi.useFakeTimers();
    act(() => useBoardStore.getState().onSquare!('d8'));
    act(() => useBoardStore.getState().onSquare!('e7'));
    expect(useBoardStore.getState().lastMove).toEqual(['d8', 'e7']); // ход стоит на доске, пока проверяем
    await act(async () => vi.advanceTimersByTimeAsync(RETRY_SHOW_MS));
    vi.useRealTimers();
    expect(current()).toHaveTextContent('Верно!');
    expect(useBoardStore.getState().ply).toBe(5);
    expect(useBoardStore.getState().onSquare).toBeNull();
    expect(screen.getByTestId('best-arrow')).toHaveAttribute('data-to', 'e7');
    fireEvent.click(screen.getByTestId('review-next'));
    expect(current()).toHaveTextContent('Вы сыграли ♘f6');
    expect(useReviewRetry.getState().ply).toBeNull();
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
    expect(useReviewStore.getState().cursor.ply).toBe(6);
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
    expect(useReviewStore.getState().cursor.ply).toBe(7);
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
    expect(useReviewStore.getState()).toMatchObject({ open: true, cursor: { ply: 7, step: 'played' } });
  });
});

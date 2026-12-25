import { act, fireEvent, render, screen } from '@testing-library/react';
import type { Analysis, Color, MoveClass } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { useResultView } from '@/components/game/resultView';
import { PhoneEnd } from '@/components/game/PhoneEnd';
import { useReviewScene } from './hooks';
import { ReviewBoardLayer, ReviewButton, ReviewNote, ReviewPanel } from './Review';
import { RETRY_SHOW_MS, useReviewRetry } from './retry';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';
import { fakeAnalysis, scholarAnalysis, scholarGame } from './testing';
import { setVariationEngineFactory, useVariation } from './variation';

vi.mock('next/navigation', async (original) => ({ ...(await original()), useRouter: () => ({ push: vi.fn() }) }));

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
    expect(next).toHaveTextContent('Завершить разбор');
    fireEvent.click(next);
    expect(screen.getByTestId('review-complete')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Разбор завершён' })).toBeInTheDocument();
    expect(screen.queryByTestId('review-to-errors')).toBeNull();
    fireEvent.click(screen.getByTestId('review-back-to-game'));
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
    fireEvent.click(screen.getByTestId('retry-start'));
    vi.useFakeTimers();
    act(() => useBoardStore.getState().onSquare!('d8'));
    act(() => useBoardStore.getState().onSquare!('e7'));
    expect(useVariation.getState().base).toBeNull(); // это ответ на задание, а не вариант
    expect(useBoardStore.getState().lastMove).toEqual(['d8', 'e7']); // ход стоит на доске, пока проверяем
    await act(async () => vi.advanceTimersByTimeAsync(RETRY_SHOW_MS));
    vi.useRealTimers();
    expect(current()).toHaveTextContent('Верно!');
    expect(useBoardStore.getState().ply).toBe(5);
    expect(screen.getByTestId('best-arrow')).toHaveAttribute('data-to', 'e7');
    fireEvent.click(screen.getByTestId('review-next'));
    expect(current()).toHaveTextContent('Вы сыграли ♘f6');
    expect(useReviewRetry.getState().ply).toBeNull();
  });

  it('ход на доске начинает «Ваш вариант»: стрелок нет, у хода значок, возврат — на тот же шаг', async () => {
    setVariationEngineFactory(() => ({ evaluate: async () => ({ eval: { type: 'cp', value: 0 }, lines: [] }), dispose: vi.fn(), bestMove: vi.fn() }));
    await openDone('b');
    act(() => useReviewStore.getState().goTo({ ply: 6, step: 'better' }));
    expect(screen.getByTestId('best-arrow')).toBeInTheDocument();
    const press = (sq: string) => act(async () => useBoardStore.getState().onSquare!(sq));
    await press('g7');
    expect(useBoardStore.getState().input.targets).toEqual(['g6', 'g5']); // точки ходов — как в партии
    await press('g6');
    const card = screen.getByTestId('review-variation');
    expect(card).toHaveTextContent('Ваш вариант3…g6');
    expect(useBoardStore.getState()).toMatchObject({ ply: 6, lastMove: ['g7', 'g6'], live: true });
    expect(screen.queryByTestId('review-current')).toBeNull();
    expect(screen.queryByTestId('best-arrow')).toBeNull();
    expect(screen.queryByTestId('review-own-error')).toBeNull();
    expect(screen.queryByTestId('variation-wait')).toBeNull();
    expect(screen.getByTestId('review-layer')).toHaveAttribute('data-square', 'g6');
    await press('h5'); // теперь очередь белых
    await press('f3');
    expect(card).toHaveTextContent('4.♕f3');
    key('ArrowLeft');
    expect(useBoardStore.getState().ply).toBe(6);
    expect(screen.getByLabelText('Номер хода')).toHaveTextContent('1 / 2');
    fireEvent.click(screen.getByRole('button', { name: 'Вернуться к разбору' }));
    expect(useReviewStore.getState().cursor).toEqual({ ply: 6, step: 'better' });
    expect(useBoardStore.getState().ply).toBe(5);
    expect(screen.getByTestId('best-arrow')).toBeInTheDocument();
    setVariationEngineFactory(null);
  });

  it('превращение в варианте: меню, отказ снимает выбор', async () => {
    setVariationEngineFactory(() => ({ evaluate: async () => ({ eval: { type: 'cp', value: 0 }, lines: [] }), dispose: vi.fn(), bestMove: vi.fn() }));
    await openDone();
    act(() => useReviewStore.getState().startReview());
    act(() => ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'h7h6'].forEach((uci) => useReviewStore.getState().playVariation(uci)));
    const press = (sq: string) => act(async () => useBoardStore.getState().onSquare!(sq));
    await press('b7');
    await press('a8');
    expect(useBoardStore.getState().promotion).toMatchObject({ to: 'a8', color: 'w' });
    await act(async () => useBoardStore.getState().answerPromotion(null));
    expect(useBoardStore.getState().input.selected).toBeNull();
    await press('b7');
    await press('a8');
    await act(async () => useBoardStore.getState().answerPromotion('n'));
    expect(useVariation.getState().moves.at(-1)!.san).toBe('bxa8=N');
    setVariationEngineFactory(null);
  });

  it('зевок одним экраном: клетка цветом оценки, бейдж и одна красная стрелка, лучший ход — текстом; лучший ход — без стрелки', async () => {
    await openDone();
    expect(screen.getByTestId('review-layer')).toHaveAttribute('data-rate', 'great');
    expect(screen.queryByTestId('best-arrow')).toBeNull();
    key('ArrowLeft');
    const layer = screen.getByTestId('review-layer');
    expect(layer).toHaveAttribute('data-rate', 'blunder');
    expect(layer).toHaveAttribute('data-square', 'f6');
    expect(layer).toHaveTextContent('??');
    expect(screen.getAllByTestId('reply-arrow')).toHaveLength(1);
    expect(screen.queryByTestId('best-arrow')).toBeNull();
    expect(current()).toHaveTextContent('Лучше было ♕e7');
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
    // Движок ещё грузится: без «0 из 7» и нуля процентов (CHE-266).
    expect(screen.getByTestId('review-progress')).toHaveTextContent(/^Запускаем движок…$/);
    act(() => useReviewStore.setState({ done: 3 }));
    expect(screen.getByTestId('review-progress')).toHaveTextContent('Разбираем партию…3 из 7');
    expect(screen.getByRole('status')).toHaveTextContent(/^Разбираем партию$/);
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
    act(() => useReviewStore.getState().setPly(3));
    act(() => useReviewStore.getState().setTab('summary'));
    fireEvent.click(screen.getByRole('button', { name: /Повторить разбор/ }));
    // Место в партии то же.
    expect(useReviewStore.getState()).toMatchObject({ status: 'loading', cursor: { ply: 3 } });
  });
});

describe('точность считать не по чему (CHE-250)', () => {
  const BOOK = 'Все ходы книжные';
  /** Классы ходов белых и чёрных (первый — у первых ходов, второй — у остальных), точность, что видно. */
  const CASES: [string, Record<Color, [MoveClass, MoveClass]>, Record<Color, number>, Record<Color, [string, string | null]>][] = [
    ['обе стороны книжные', { w: ['book', 'book'], b: ['book', 'book'] }, { w: 0, b: 0 }, { w: ['—', BOOK], b: ['—', BOOK] }],
    ['книжные только у белых', { w: ['book', 'book'], b: ['book', 'good'] }, { w: 0, b: 80 }, { w: ['—', BOOK], b: ['80%', null] }],
    ['книжные только у чёрных', { w: ['book', 'good'], b: ['book', 'book'] }, { w: 80, b: 0 }, { w: ['80%', null], b: ['—', BOOK] }],
    ['измеренный ноль — это 0%', { w: ['book', 'blunder'], b: ['blunder', 'blunder'] }, { w: 0, b: 0.4 }, { w: ['0%', null], b: ['0%', null] }],
    [
      'вынужденные и вперемешку',
      { w: ['forced', 'forced'], b: ['book', 'forced'] },
      { w: 0, b: 0 },
      { w: ['—', 'Все ходы вынужденные'], b: ['—', 'Все ходы книжные или вынужденные'] },
    ],
  ];

  it.each(CASES)('%s: в сводке и на итоге телефона', async (_, classes, accuracy, seen) => {
    const g = scholarGame();
    useReviewStore.getState().prepare(g);
    const plies = g.plies.map((p, i) => ({ cls: classes[p.color][i < 2 ? 0 : 1], cp: 30 }));
    await act(async () => finish!({ ...fakeAnalysis(g, plies), accuracy }));
    act(() => useReviewStore.getState().openReview());
    act(() => useResultView.getState().setFull(true));
    render(
      <>
        <Screen />
        <PhoneEnd title="Победа" summary={{ players: PLAYERS, me: 'b', result: '1-0', plies: 7 }}>
          {null}
        </PhoneEnd>
      </>,
    );
    for (const c of ['w', 'b'] as const) {
      const [value, reason] = seen[c];
      const side = screen.getByTestId(`review-${c}`);
      expect(side.querySelector('.acc')).toHaveTextContent(new RegExp(`^${value}$`));
      expect(screen.getByTestId(`end-accuracy-${c}`)).toHaveTextContent(new RegExp(`^${value}$`));
      expect(side.querySelector('.acc-lbl')?.textContent ?? null).toBe(reason);
      expect(screen.queryByTestId(`end-accuracy-why-${c}`)?.textContent ?? null).toBe(reason);
    }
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

describe('явное завершение разбора (CHE-292)', () => {
  it('с ошибками: счётчик просмотренных, «К ошибкам» открывает «Найти лучший ход», «С начала» только явно', async () => {
    await openDone('b');
    fireEvent.click(screen.getByTestId('review-start'));
    // Идём до своей ошибки и до конца партии.
    fireEvent.click(screen.getByTestId('review-own-error'));
    expect(useReviewStore.getState().cursor).toEqual({ ply: 6, step: 'before' });
    key('End');
    expect(useReviewStore.getState().cursor).toEqual({ ply: 7, step: 'played' });

    // Стрелка вправо в конце завершает линейный проход и НЕ перекидывает к началу.
    key('ArrowRight');
    expect(screen.getByTestId('review-complete')).toBeInTheDocument();
    expect(screen.getByTestId('review-complete-count')).toHaveTextContent('Просмотрено ошибок: 1 из 1');
    key('ArrowRight');
    expect(useReviewStore.getState().cursor.ply).toBe(7);
    expect(screen.getByTestId('review-complete')).toBeInTheDocument();

    // «К ошибкам» открывает первую ошибку в режиме CHE-135 («Найти лучший ход»).
    fireEvent.click(screen.getByTestId('review-to-errors'));
    expect(useReviewStore.getState().cursor).toEqual({ ply: 6, step: 'before' });
    expect(screen.getByTestId('retry-start')).toHaveTextContent('Найти лучший ход');

    // «С начала» переходит к начальной позиции только по явному клику.
    key('End');
    fireEvent.click(screen.getByTestId('review-next'));
    fireEvent.click(screen.getByTestId('review-restart'));
    expect(useReviewStore.getState().cursor).toEqual({ ply: 0, step: 'played' });
    expect(useReviewStore.getState().completed).toBe(false);
  });

  it('возврат из пробного варианта на последнем ходу не сбрасывает разбор', async () => {
    setVariationEngineFactory(null);
    await openDone('b');
    fireEvent.click(screen.getByRole('tab', { name: 'По ходам' }));
    key('ArrowLeft');
    // На последнем шаге ошибки делаем пробный вариант и возвращаемся — курсор сохраняется.
    act(() => useReviewStore.getState().playVariation('d8e7'));
    expect(useVariation.getState().base).not.toBeNull();
    fireEvent.click(screen.getByTestId('variation-back'));
    expect(useVariation.getState().base).toBeNull();
    expect(useReviewStore.getState().cursor).toEqual({ ply: 6, step: 'better' });
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';
import { fakeEngine, SECRET_BEST } from './fakeEngine';

// Ход ИИ — заранее известный ответ, без Stockfish.
const bestMove = vi.fn<(fen: string, level: number, signal?: AbortSignal) => Promise<string>>();
vi.mock('@/features/ai/engine', () => ({
  aiEngine: () => ({ bestMove, evaluate: vi.fn(), dispose: vi.fn() }),
  disposeAiEngine: vi.fn(),
}));

import { AiGame, MAX_THINK_MS } from '@/features/ai/AiGame';
import { useAiStore } from '@/features/ai/aiStore';
import { LocalGame } from '@/features/local/LocalGame';
import { useLocalStore } from '@/features/local/localStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { DEFAULT_SETTINGS, useSettings } from '@/features/settings/settingsStore';
import { badgeVisible, colorOfPly, lastPlyOf } from './MoveCheck';
import { checkKey, setCheckEngineFactory } from './moveCheckStore';

let consoleSpy: ReturnType<typeof vi.spyOn>[] = [];

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  useBrainStore.setState({ balance: 100, shopOpen: false });
  useSettings.getState().setSettings(DEFAULT_SETTINGS);
  bestMove.mockReset();
  setCheckEngineFactory(() => fakeEngine());
  useAiStore.getState().toSetup();
  useAiStore.getState().setColorChoice('w');
  useLocalStore.getState().toSetup();
  useLocalStore.getState().setPreset('none');
  consoleSpy = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => vi.spyOn(console, m).mockImplementation(() => {}));
});
afterEach(() => {
  consoleSpy.forEach((s) => s.mockRestore());
  setCheckEngineFactory(null);
  vi.useRealTimers();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const square = (sq: string) => act(() => useBoardStore.getState().onSquare?.(sq));
const flush = () => act(async () => vi.advanceTimersByTimeAsync(MAX_THINK_MS));
const reviewButton = () => document.querySelector<HTMLButtonElement>('button.review')!;

/** Весь DOM: текст и значения всех атрибутов (в том числе aria-*, title, data-*). */
function everything(): string {
  const parts: string[] = [document.body.textContent ?? ''];
  for (const el of document.body.querySelectorAll('*')) for (const a of el.attributes) parts.push(a.value);
  return parts.join('\n');
}

describe('«Проверка хода» против ИИ', () => {
  it('до хода выключена; после — «Проверить ход» бесплатно → бейдж над клеткой → «Проверено»', async () => {
    bestMove.mockResolvedValue('e7e5');
    render(<AiGame />);
    click('Начать партию');
    expect(reviewButton()).toBeDisabled();
    expect(screen.getByText('Станет доступна после вашего хода.')).toBeInTheDocument();

    square('e2');
    square('e4');
    // Доступна сразу после хода, пока ИИ думает.
    expect(reviewButton()).toBeEnabled();
    expect(reviewButton()).toHaveTextContent('Проверить ходБесплатно');
    await flush(); // ИИ ответил e5 — окно проверки ещё открыто

    click(/Проверить ход/);
    expect(reviewButton()).toBeDisabled();
    expect(reviewButton()).toHaveTextContent('Проверяем…');
    expect(reviewButton()).toHaveAttribute('aria-busy', 'true');
    await flush();

    // Бейдж над e4 (проверенный ход), хотя ИИ уже ответил.
    const cell = document.querySelector('[data-mark-square="e4"]')!;
    expect(cell).not.toBeNull();
    expect(cell.querySelector('.rate-badge')).toHaveTextContent('✓Отличный');
    expect(reviewButton()).toBeDisabled();
    expect(reviewButton()).toHaveTextContent('Проверить ходПроверено');
    expect(screen.getByTestId('move-check-verdict')).toHaveTextContent(/^Оценка хода: ?Отличный$/);
    expect(screen.getByText('Следующая проверка: 1 мозг.')).toBeInTheDocument();

    // Лучший ход движка не утекает: ни в DOM, ни в aria, ни в localStorage, ни в консоль.
    const dom = everything();
    for (const secret of [SECRET_BEST.uci, SECRET_BEST.san, SECRET_BEST.reply, 'Nc6', 'c7c5']) {
      expect(dom).not.toContain(secret);
      for (let i = 0; i < localStorage.length; i++) expect(localStorage.getItem(localStorage.key(i)!)).not.toContain(secret);
    }
    for (const s of consoleSpy) expect(s).not.toHaveBeenCalled();
    expect(JSON.parse(localStorage.getItem(checkKey(useAiStore.getState().gameId, 'w'))!)).toMatchObject({ v: 1, ply: 0, cls: 'excellent' });

    // Мой следующий ход убирает бейдж на доске; новый ход можно снова проверить за 1 мозг, а бейдж в списке ходов живёт до конца партии (CHE-92).
    bestMove.mockResolvedValue('b8c6');
    square('g1');
    square('f3');
    expect(document.querySelector('.rate-badge')).toBeNull();
    expect(screen.getByTestId('move-badge-1')).toBeInTheDocument();
    expect(reviewButton()).toBeEnabled();
    expect(reviewButton()).toHaveTextContent('Проверить ход1');
  });

  it('ошибка движка: «Не удалось проверить», проверка не списана, можно ещё раз', async () => {
    bestMove.mockResolvedValue('e7e5');
    setCheckEngineFactory(() =>
      fakeEngine(async () => {
        throw new Error('boom');
      }),
    );
    render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    click(/Проверить ход/);
    await flush();
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось проверить, попробуйте ещё раз.');
    expect(reviewButton()).toBeEnabled();
    expect(reviewButton()).toHaveTextContent('Проверить ходБесплатно');
    expect(document.querySelector('.rate-badge')).toBeNull();

    setCheckEngineFactory(() => fakeEngine());
    click(/Проверить ход/);
    await flush();
    expect(document.querySelector('.rate-badge')).not.toBeNull();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('после перезагрузки «Проверено» и бейдж сохраняются (localStorage по id партии)', async () => {
    bestMove.mockResolvedValue('e7e5');
    const { unmount } = render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    await flush();
    click(/Проверить ход/);
    await flush();
    const id = useAiStore.getState().gameId;
    unmount();
    useAiStore.setState({ phase: 'setup', moves: [], gameId: '' });
    render(<AiGame />);
    expect(useAiStore.getState().gameId).toBe(id);
    expect(reviewButton()).toHaveTextContent('Проверено');
    expect(document.querySelector('[data-mark-square="e4"] .rate-badge')).not.toBeNull();
  });
});

describe('цена проверки (CHE-182)', () => {
  const playAndCheck = async (from: string, to: string) => {
    square(from);
    square(to);
    await flush();
    click(/Проверить ход/);
    await flush();
  };

  it('без мозгов: первая бесплатная, дальше видно, сколько нужно и сколько есть, нажатие открывает магазин', async () => {
    useBrainStore.setState({ balance: 0 });
    bestMove.mockResolvedValueOnce('e7e5').mockResolvedValueOnce('b8c6');
    render(<AiGame />);
    click('Начать партию');
    await playAndCheck('e2', 'e4');
    expect(reviewButton()).toHaveTextContent('Проверено');

    square('g1');
    square('f3');
    await flush();
    expect(reviewButton()).toHaveAccessibleName(/Цена в мозгах:\s*1$/);
    expect(reviewButton()).toHaveAccessibleDescription('Нужно 1\u00a0мозг, у вас 0. Нажмите, чтобы пополнить.');
    click(/Проверить ход/);
    expect(useBrainStore.getState().shopOpen).toBe(true);
    expect(reviewButton()).toHaveTextContent('Проверить ход1');
  });

  it('после отмены другой ход на том же месте не считается проверенным', async () => {
    bestMove.mockResolvedValue('e7e5');
    render(<AiGame />);
    click('Начать партию');
    await playAndCheck('e2', 'e4');
    act(() => void useAiStore.getState().takeback());
    square('d2');
    square('d4');
    await flush();
    expect(reviewButton()).toHaveTextContent('Проверить ход1');
    expect(document.querySelector('.rate-badge')).toBeNull();
    expect(screen.queryByTestId('move-badge-1')).toBeNull();
  });
});

describe('«Проверка хода» на одном экране', () => {
  it('до первого хода выключена; у каждой стороны своя бесплатная, проверяется последний ход', async () => {
    render(<LocalGame />);
    click('Начать партию');
    expect(reviewButton()).toBeDisabled();
    expect(screen.getByText('Станет доступна после первого хода.')).toBeInTheDocument();

    square('e2');
    square('e4');
    click(/Проверить ход/);
    await flush();
    expect(document.querySelector('[data-mark-square="e4"]')).not.toBeNull();
    expect(reviewButton()).toHaveTextContent('Проверено');

    // Ход чёрных — у них своя бесплатная проверка.
    square('e7');
    square('e5');
    expect(reviewButton()).toBeEnabled();
    expect(reviewButton()).toHaveTextContent('Проверить ходБесплатно');
    click(/Проверить ход/);
    await flush();
    expect(screen.getByText('Следующая проверка чёрных: 1 мозг.')).toBeInTheDocument();
    expect(document.querySelectorAll('.rate-badge')).toHaveLength(2);
    const id = useLocalStore.getState().gameId;
    expect(localStorage.getItem(checkKey(id, 'w'))).not.toBeNull();
    expect(localStorage.getItem(checkKey(id, 'b'))).not.toBeNull();

    // Следующий ход белых убирает бейдж белых, новый ход снова можно проверить.
    square('g1');
    square('f3');
    expect(document.querySelector('[data-mark-square="e4"]')).toBeNull();
    expect(document.querySelector('[data-mark-square="e5"]')).not.toBeNull();
    expect(reviewButton()).toBeEnabled();
    expect(reviewButton()).toHaveTextContent('Проверить ход1');
  });
});

describe('помощники', () => {
  it('цвет полухода и последний ход стороны, в том числе из позиции с ходом чёрных', () => {
    expect(colorOfPly(0)).toBe('w');
    expect(colorOfPly(1)).toBe('b');
    const blackFirst = '8/8/8/8/8/8/8/K6k b - - 0 1';
    expect(colorOfPly(0, blackFirst)).toBe('b');
    expect(lastPlyOf('w', [], undefined)).toBe(-1);
    expect(lastPlyOf('w', [1])).toBe(0);
    expect(lastPlyOf('w', [1, 2])).toBe(0);
    expect(lastPlyOf('b', [1, 2, 3])).toBe(1);
    expect(lastPlyOf('b', [1], blackFirst)).toBe(0);
  });

  it('бейдж живёт до следующего хода той же стороны', () => {
    expect(badgeVisible(4, 5)).toBe(true);
    expect(badgeVisible(4, 6)).toBe(true);
    expect(badgeVisible(4, 7)).toBe(false);
    expect(badgeVisible(4, 4)).toBe(false);
  });
});

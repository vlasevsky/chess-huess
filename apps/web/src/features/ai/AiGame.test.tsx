import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';

// WebGL в jsdom нет — подменяем саму сцену.
vi.mock('@/components/board/GameBoard', () => ({
  GameBoard: ({ orientation = 'w' }: { orientation?: string }) => (
    <div data-testid="scene-stub" data-orientation={orientation} />
  ),
}));

const bestMove = vi.fn<(fen: string, level: number, signal?: AbortSignal) => Promise<string>>();
const evaluate = vi.fn<(fen: string, opts: { depth: number; signal?: AbortSignal }) => Promise<{ eval: { type: 'cp'; value: number } | { type: 'mate'; value: number }; lines: string[][] }>>();
vi.mock('./engine', () => ({
  aiEngine: () => ({ bestMove, evaluate, dispose: vi.fn() }),
  disposeAiEngine: vi.fn(),
}));

import { AiGame, aiThinkDelayMs, MAX_THINK_MS, MIN_THINK_MS, shouldAiAcceptDraw } from './AiGame';
import { DEFAULT_SETTINGS, useSettings } from '@/features/settings/settingsStore';
import { readHistory } from '@/features/history/historyStore';
import { useAiStore } from './aiStore';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  useSettings.getState().setSettings(DEFAULT_SETTINGS);
  bestMove.mockReset();
  evaluate.mockReset();
  useAiStore.getState().toSetup();
  useAiStore.getState().setLevel(1);
  useAiStore.getState().setColorChoice('w');
});
afterEach(() => vi.useRealTimers());

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const square = (sq: string) => act(() => useBoardStore.getState().onSquare?.(sq));
const think = () => act(async () => vi.advanceTimersByTimeAsync(MAX_THINK_MS));

describe('AiGame', () => {
  it('настройка: 5 уровней из контракта и 3 варианта цвета', () => {
    render(<AiGame />);
    const level = screen.getByRole('group', { name: 'Сложность' });
    expect([...level.querySelectorAll('label')].map((l) => l.textContent)).toEqual([
      'Пупсик',
      'Знайка',
      'Хитрец',
      'Профессор',
      'Мегамозг',
    ]);
    expect(screen.getByRole('radio', { name: 'Пупсик' })).toBeChecked();
    const color = screen.getByRole('group', { name: 'Цвет' });
    expect([...color.querySelectorAll('label')].map((l) => l.textContent)).toEqual(['Белые', 'Случайно', 'Чёрные']);
  });

  it('ход игрока → ИИ думает → отвечает ходом движка нужного уровня', async () => {
    useSettings.getState().setPremoves(false);
    bestMove.mockResolvedValue('e7e5');
    render(<AiGame />);
    fireEvent.click(screen.getByRole('radio', { name: 'Профессор' }));
    click('Начать партию');
    expect(screen.getByText('Ваш ход')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ничья' })).toBeDisabled();
    square('e2');
    square('e4');
    expect(screen.getByText('ИИ думает…')).toBeInTheDocument();
    expect(screen.getByTestId('plate-ai')).toHaveTextContent('думает');
    // Пока ИИ думает, доска не принимает ходы и объясняет почему (CHE-282).
    square('d2');
    expect(useBoardStore.getState().input.selected).toBeNull();
    expect(screen.getByText('Сейчас ход соперника')).toBeInTheDocument();
    await think();
    expect(bestMove).toHaveBeenCalledWith(expect.stringContaining(' b '), 4, expect.any(AbortSignal));
    expect(useAiStore.getState().moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(screen.getByText('Ваш ход')).toBeInTheDocument();
  });

  it('сдача после первого хода: партия в истории со временем и числом отмен (CHE-225)', async () => {
    bestMove.mockResolvedValue('e7e5');
    render(<AiGame />);
    click('Начать партию');
    const move = async (to: string, ms: number) => {
      await act(async () => vi.advanceTimersByTimeAsync(ms));
      square('e2');
      square(to);
    };
    await move('e3', 1_000);
    click('Отменить');
    await move('e4', 2_000);
    act(() => useAiStore.getState().resign());
    expect(readHistory()).toMatchObject([{ mode: 'ai', ucis: ['e2e4'], moveTimesMs: [2_000], takebacks: 1, endReason: 'resign' }]);
  });

  it('предходы выкл.: во время хода ИИ клики не ставят ни ход, ни предход', () => {
    useSettings.getState().setPremoves(false);
    bestMove.mockResolvedValue('e7e5');
    render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    square('g1');
    square('f3');
    expect(useBoardStore.getState().input.selected).toBeNull();
    expect(useAiStore.getState().moves).toHaveLength(1);
    expect(useBoardStore.getState().premove).toBeNull();
  });

  it('недопустимый ход: подсказка на месте подписи, выбор остаётся, очередь и цена проверки прежние (CHE-282)', () => {
    render(<AiGame />);
    click('Начать партию');
    const price = screen.getByRole('button', { name: /Проверить ход/ }).textContent;
    square('e7');
    expect(screen.getByTestId('move-hint')).toHaveTextContent('Это фигура соперника');
    square('g1');
    expect(screen.queryByTestId('move-hint')).toBeNull();
    square('g4');
    expect(screen.getByTestId('move-hint')).toHaveTextContent('Этой фигурой сюда нельзя');
    expect(useBoardStore.getState().input).toMatchObject({ selected: 'g1', targets: ['f3', 'h3'] });
    expect(useAiStore.getState().moves).toEqual([]);
    expect(screen.getByText('Ваш ход')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Проверить ход/ }).textContent).toBe(price);
    square('g1');
    expect(useBoardStore.getState().input.selected).toBeNull();
    expect(screen.queryByTestId('move-hint')).toBeNull();
  });

  it('предход: ставится во время хода ИИ и играется сразу после его ответа', async () => {
    useSettings.getState().setPremoves(true);
    bestMove.mockResolvedValueOnce('e7e5').mockResolvedValueOnce('b8c6');
    render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    expect(screen.getByText('ИИ думает…')).toBeInTheDocument();
    square('g1');
    expect(useBoardStore.getState().input).toMatchObject({ selected: 'g1', premove: true });
    square('f3');
    expect(useBoardStore.getState().premove).toEqual(['g1', 'f3']);
    await think();
    expect(useAiStore.getState().moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3']);
    expect(useBoardStore.getState().premove).toBeNull();
    await think();
    expect(useAiStore.getState().moves.map((m) => m.san)).toEqual(['e4', 'e5', 'Nf3', 'Nc6']);
  });

  it('нелегальный после ответа ИИ предход тихо сбрасывается, ход за игроком', async () => {
    useSettings.getState().setPremoves(true);
    bestMove.mockResolvedValueOnce('e7e5');
    render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    // e4 x d5? После e5 на d5 никого — взятие нелегально.
    square('e4');
    square('d5');
    expect(useBoardStore.getState().premove).toEqual(['e4', 'd5']);
    await think();
    expect(useAiStore.getState().moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(useBoardStore.getState().premove).toBeNull();
    expect(screen.getByText('Ваш ход')).toBeInTheDocument();
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('предход снимается выключением настройки и концом партии', () => {
    useSettings.getState().setPremoves(true);
    bestMove.mockReturnValue(new Promise(() => {}));
    render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    square('d2');
    square('d4');
    expect(useBoardStore.getState().premove).toEqual(['d2', 'd4']);
    act(() => useSettings.getState().setPremoves(false));
    expect(useBoardStore.getState().premove).toBeNull();
    act(() => useSettings.getState().setPremoves(true));
    square('d2');
    square('d4');
    act(() => useAiStore.getState().resign());
    expect(useBoardStore.getState().premove).toBeNull();
  });

  it('за чёрных: ИИ ходит первым, доска развёрнута', async () => {
    bestMove.mockResolvedValue('d2d4');
    render(<AiGame />);
    fireEvent.click(screen.getByRole('radio', { name: 'Чёрные' }));
    click('Начать партию');
    expect(screen.getByTestId('scene-stub')).toHaveAttribute('data-orientation', 'b');
    await think();
    expect(useAiStore.getState().moves.map((m) => m.san)).toEqual(['d4']);
    expect(screen.getByTestId('plate-me')).toHaveTextContent('чёрные');
  });

  it('мат от ИИ → «Поражение», «Новая партия» возвращает к настройке', async () => {
    bestMove.mockResolvedValueOnce('e7e5').mockResolvedValueOnce('d8h4');
    render(<AiGame />);
    click('Начать партию');
    square('f2');
    square('f3');
    await think();
    square('g2');
    square('g4');
    await think();
    const result = screen.getByRole('dialog', { name: 'Итог партии' });
    expect(result).toHaveTextContent('Поражение');
    expect(result).toHaveTextContent('Мат');
    // Крестик (CHE-71): карточка свёрнута, в панели «Итог партии» возвращает её.
    click('Закрыть итог');
    expect(screen.queryByRole('dialog', { name: 'Итог партии' })).toBeNull();
    click('Итог партии');
    click('Изменить');
    expect(screen.getByRole('form', { name: 'Против ИИ' })).toBeInTheDocument();
  });

  it('сдача, пока ИИ думает: запрос отменяется, итог «Поражение»', async () => {
    let signal: AbortSignal | undefined;
    bestMove.mockImplementation((_f, _l, s) => {
      signal = s;
      return new Promise(() => {});
    });
    render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    click('Сдаться');
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Сдаться?' })).getByRole('button', { name: 'Сдаться' }));
    expect(signal?.aborted).toBe(true);
    expect(screen.getByRole('dialog', { name: 'Итог партии' })).toHaveTextContent('Вы сдались');
  });

  it('движок упал → сообщение и «Повторить»', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    bestMove.mockRejectedValueOnce(new Error('worker')).mockResolvedValueOnce('e7e5');
    render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    await think();
    expect(screen.getByRole('alert')).toHaveTextContent('Движок не ответил');
    click('Повторить');
    await think();
    expect(useAiStore.getState().moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('взятие ИИ: фигура и перевес на плашке ИИ', async () => {
    bestMove.mockResolvedValueOnce('d7d5').mockResolvedValueOnce('d5e4');
    render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    await think();
    square('g1');
    square('f3');
    await think();
    expect(useAiStore.getState().moves.map((m) => m.san)).toEqual(['e4', 'd5', 'Nf3', 'dxe4']);
    expect(screen.getByTestId('plate-ai')).toContainElement(screen.getByRole('img', { name: 'Взято: пешка. Перевес +1' }));
    expect(screen.queryByTestId('material-w')).toBeNull();
  });

  it('aiThinkDelayMs (CHE-131): 400–1200 мс, быстро на вынужденном ходе и reduced-motion', () => {
    expect(aiThinkDelayMs(1, { random: () => 0.9 })).toBe(MIN_THINK_MS);
    expect(aiThinkDelayMs(30, { reducedMotion: true, random: () => 0.9 })).toBe(MIN_THINK_MS);
    const low = aiThinkDelayMs(2, { random: () => 0 });
    const high = aiThinkDelayMs(40, { random: () => 1 });
    expect(low).toBeGreaterThanOrEqual(MIN_THINK_MS);
    expect(high).toBe(MAX_THINK_MS);
    expect(high).toBeGreaterThan(low);
  });

  it('CHE-112: отказ от ничьей (< 20 ходов) блокирует кнопку до следующего своего хода', async () => {
    bestMove.mockResolvedValueOnce('e7e5').mockResolvedValueOnce('b8c6');
    render(<AiGame />);
    click('Начать партию');
    square('e2');
    square('e4');
    await think();
    const drawBtn = screen.getByRole('button', { name: 'Ничья' });
    expect(drawBtn).toBeEnabled();
    fireEvent.click(drawBtn);
    expect(screen.getByTestId('ai-draw-declined')).toHaveTextContent('ИИ отклонил ничью');
    expect(drawBtn).toBeDisabled();

    // После следующего хода игрока + ответа ИИ кнопка снова активна.
    square('g1');
    square('f3');
    await think();
    expect(screen.queryByTestId('ai-draw-declined')).toBeNull();
    expect(screen.getByRole('button', { name: 'Ничья' })).toBeEnabled();
  });

  it('CHE-112: согласие ИИ на ничью при ≥ 20 ходах и |cp| ≤ 50', async () => {
    expect(shouldAiAcceptDraw(39, { type: 'cp', value: 0 })).toBe(false);
    expect(shouldAiAcceptDraw(40, { type: 'cp', value: 80 })).toBe(false);
    expect(shouldAiAcceptDraw(40, { type: 'mate', value: 2 })).toBe(false);
    expect(shouldAiAcceptDraw(40, { type: 'cp', value: -45 })).toBe(true);

    evaluate.mockResolvedValueOnce({ eval: { type: 'cp', value: 15 }, lines: [] });
    render(<AiGame />);
    click('Начать партию');
    // Подкладываем 40 полуходов (20 полных ходов) в стор.
    const filler = Array.from({ length: 10 }, () => [
      { uci: 'g1f3', san: 'Nf3' },
      { uci: 'g8f6', san: 'Nf6' },
      { uci: 'f3g1', san: 'Ng1' },
      { uci: 'f6g8', san: 'Ng8' },
    ]).flat();
    act(() => useAiStore.setState({ moves: filler }));
    await act(async () => {
      fireEvent.click(screen.getByRole('button', { name: 'Ничья' }));
    });
    expect(evaluate).toHaveBeenCalledTimes(1);
    const dlg = screen.getByRole('dialog', { name: 'Итог партии' });
    expect(dlg).toHaveTextContent('Ничья');
    expect(dlg).toHaveTextContent('Ничья по согласию');
  });
});

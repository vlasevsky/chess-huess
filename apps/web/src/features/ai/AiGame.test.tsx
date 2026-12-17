import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useSceneStore } from '@/components/scene/game/sceneStore';
import { CONFIRM_ARM_MS } from '@/components/game/ConfirmButton';

// WebGL в jsdom нет — подменяем саму сцену.
vi.mock('@/components/scene/SceneLoader', () => ({
  SceneLoader: ({ orientation = 'w' }: { orientation?: string }) => (
    <div data-testid="scene-stub" data-orientation={orientation} />
  ),
}));

const bestMove = vi.fn<(fen: string, level: number, signal?: AbortSignal) => Promise<string>>();
vi.mock('./engine', () => ({
  aiEngine: () => ({ bestMove, evaluate: vi.fn(), dispose: vi.fn() }),
  disposeAiEngine: vi.fn(),
}));

import { AiGame, MIN_THINK_MS } from './AiGame';
import { useAiStore } from './aiStore';

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  bestMove.mockReset();
  useAiStore.getState().toSetup();
  useAiStore.getState().setLevel(2);
  useAiStore.getState().setColorChoice('w');
});
afterEach(() => vi.useRealTimers());

const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const square = (sq: string) => act(() => useSceneStore.getState().onSquare?.(sq));
const think = () => act(async () => vi.advanceTimersByTimeAsync(MIN_THINK_MS));

describe('AiGame', () => {
  it('настройка: 5 уровней из контракта и 3 варианта цвета', () => {
    render(<AiGame />);
    const level = screen.getByRole('group', { name: 'Уровень' });
    expect([...level.querySelectorAll('label')].map((l) => l.textContent)).toEqual([
      'Ученик',
      'Подмастерье',
      'Чародей',
      'Мастер',
      'Архимаг',
    ]);
    expect(screen.getByRole('radio', { name: 'Подмастерье' })).toBeChecked();
    const color = screen.getByRole('group', { name: 'Цвет' });
    expect([...color.querySelectorAll('label')].map((l) => l.textContent)).toEqual(['Белые', 'Чёрные', 'Случайно']);
  });

  it('ход игрока → ИИ думает → отвечает ходом движка нужного уровня', async () => {
    bestMove.mockResolvedValue('e7e5');
    render(<AiGame />);
    fireEvent.click(screen.getByRole('radio', { name: 'Мастер' }));
    click('Начать партию');
    expect(screen.getByText('Ваш ход')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Ничья' })).toBeNull();
    square('e2');
    square('e4');
    expect(screen.getByText('ИИ думает…')).toBeInTheDocument();
    expect(screen.getByTestId('plate-ai')).toHaveTextContent('думает');
    // Пока ИИ думает, доска не принимает ходы.
    expect(useSceneStore.getState().onSquare).toBeNull();
    await think();
    expect(bestMove).toHaveBeenCalledWith(expect.stringContaining(' b '), 4, expect.any(AbortSignal));
    expect(useAiStore.getState().moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(screen.getByText('Ваш ход')).toBeInTheDocument();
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

  it('мат от ИИ → «Поражение», «Сменить уровень» возвращает к настройке', async () => {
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
    click('Сменить уровень');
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
    act(() => vi.advanceTimersByTime(CONFIRM_ARM_MS));
    click('Точно сдаться?');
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
});

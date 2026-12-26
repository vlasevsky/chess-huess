import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBoardStore } from '@/components/board/game/boardStore';

vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => <div data-testid="scene-stub" /> }));
const push = vi.fn();
vi.mock('next/navigation', async (original) => ({ ...(await original()), useRouter: () => ({ push }) }));
const bestMove = vi.fn<() => Promise<string>>();
vi.mock('./engine', () => ({ aiEngine: () => ({ bestMove, evaluate: vi.fn(), dispose: vi.fn() }), disposeAiEngine: vi.fn() }));

import { PHONE_QUERY } from '@/components/layout/usePhone';
import { useHome } from '@/features/home/homeStore';
import { DEFAULT_SETTINGS, useSettings } from '@/features/settings/settingsStore';
import { AiGame, MAX_THINK_MS } from './AiGame';
import { useAiStore } from './aiStore';

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('matchMedia', (query: string) => ({ matches: query === PHONE_QUERY, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  localStorage.clear();
  push.mockReset();
  useSettings.getState().setSettings(DEFAULT_SETTINGS);
  useHome.getState().set({ aiPreset: 'none' });
  useAiStore.getState().toSetup();
  useAiStore.getState().setLevel(1);
  useAiStore.getState().setColorChoice('w');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
async function play(...moves: string[]) {
  for (let i = 0; i < moves.length; i++) {
    if (i % 2 === 0) {
      act(() => useBoardStore.getState().onSquare?.(moves[i]!.slice(0, 2)));
      act(() => useBoardStore.getState().onSquare?.(moves[i]!.slice(2, 4)));
    } else {
      await act(async () => vi.advanceTimersByTimeAsync(MAX_THINK_MS));
    }
  }
}
function start() {
  render(<AiGame />);
  click('Начать партию');
}

/** Телефон стоя (CHE-245): другая раскладка партии, логика та же. */
describe('партия с ИИ на телефоне', () => {
  it('своя шапка, четыре иконки, очередь хода — указателем у имени', () => {
    start();
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Против ИИ');
    const bar = screen.getByRole('group', { name: 'Действия' });
    expect(within(bar).getAllByRole('button').map((b) => b.textContent)).toEqual(['Отменить', 'БесплатноПроверить', 'Ничья', 'Ещё']);
    expect(within(bar).getByRole('button', { name: /Проверить ход/ })).toBeDisabled(); // проверять нечего
    expect(screen.getByText('Ваш ход')).toHaveClass('visually-hidden');
    // Отдельного блока «Ваш ход» нет: указатель стоит в плашке того, чей ход (CHE-262).
    expect(within(screen.getByTestId('plate-me')).getByRole('img', { name: 'Ваш ход' })).toBeInTheDocument();
    expect(within(screen.getByTestId('plate-ai')).queryByTestId('turn-mark')).toBeNull();
    expect(screen.queryByRole('link', { name: 'История и статистика' })).toBeNull();
    click('Назад');
    expect(push).toHaveBeenCalledWith('/');
  });

  it('ход соперника: указатель переходит на его плашку', () => {
    bestMove.mockReturnValueOnce(new Promise(() => {}));
    start();
    act(() => useBoardStore.getState().onSquare?.('e2'));
    act(() => useBoardStore.getState().onSquare?.('e4'));
    expect(within(screen.getByTestId('plate-ai')).getByRole('img', { name: 'Ход ИИ' })).toBeInTheDocument();
    expect(screen.getAllByTestId('turn-mark')).toHaveLength(1);
    expect(screen.queryByTestId('turn-text')).toBeNull();
  });

  it('«Ещё»: перевернуть доску и сдаться с вопросом', async () => {
    start();
    click('Ещё');
    click('Перевернуть доску');
    expect(useBoardStore.getState().orientation).toBe('b');
    expect(screen.queryByRole('dialog')).toBeNull();
    click('Ещё');
    click('Сдаться');
    expect(screen.queryByRole('dialog', { name: 'Партия окончена' })).toBeNull();
    fireEvent.click(within(screen.getByRole('alertdialog', { name: 'Сдаться?' })).getByRole('button', { name: 'Сдаться' }));
    expect(screen.getByRole('dialog', { name: 'Партия окончена' })).toHaveTextContent('Поражение');
  });

  it('«Ещё»: быстрые настройки — общие и действуют сразу, «Сдаться» отдельно; без часов таймеров нет (CHE-283)', () => {
    start();
    click('Ещё');
    const menu = screen.getByRole('dialog', { name: 'Ещё' });
    const group = within(menu).getByRole('group', { name: 'Быстрые настройки' });
    expect(within(group).getAllByRole('switch').map((s) => (s as HTMLInputElement).checked)).toEqual([true, true, false]);
    for (const name of ['Звук', 'Координаты', 'Уменьшить анимации']) fireEvent.click(within(group).getByRole('switch', { name }));
    expect(useSettings.getState()).toMatchObject({ sound: false, showCoords: false, reduceMotion: true });
    expect(JSON.parse(localStorage.getItem('chess.settings')!).state).toMatchObject({ sound: false, showCoords: false, reduceMotion: true });
    expect(document.documentElement.dataset.reduceMotion).toBe('true');
    expect(menu).toBeInTheDocument(); // переключатель меню не закрывает
    expect(group).not.toContainElement(within(menu).getByRole('button', { name: 'Сдаться' }));
    expect(within(menu).queryByRole('timer')).toBeNull();
    // Кнопка звука в шапке — та же настройка.
    expect(document.querySelector('.sound-btn')).toHaveAttribute('aria-label', 'Включить звук');
  });

  it('«Ещё» с часами: оба таймера идут и в меню (CHE-283)', async () => {
    bestMove.mockResolvedValueOnce('e7e5');
    act(() => useHome.getState().set({ aiPreset: '5+0' })); // время выбирают в общих настройках (CHE-281)
    start();
    click('Ещё');
    const menu = () => within(screen.getByRole('dialog', { name: 'Ещё' }));
    expect(menu().getAllByRole('timer').map((t) => t.textContent)).toEqual(['5:00', '5:00']);
    expect(menu().getByText('Часы пойдут после первых ходов.')).toBeInTheDocument();
    await play('e2e4', 'e7e5'); // после хода чёрных идут мои часы
    await act(async () => vi.advanceTimersByTimeAsync(5000));
    expect(menu().getByRole('timer', { name: 'Часы: ИИ' })).toHaveTextContent('5:00');
    expect(menu().getByRole('timer', { name: 'Ваши часы' })).toHaveTextContent(/^4:5\d$/);
    expect(menu().getByText('Меню не ставит партию на паузу: часы идут.')).toBeInTheDocument();
  });

  it('превращение: меню уступает выбору фигуры и до ответа не открывается (CHE-283)', () => {
    start();
    click('Ещё');
    act(() => void useBoardStore.getState().askPromotion({ from: 'b7', to: 'a8', color: 'w' }));
    expect(screen.queryByRole('dialog', { name: 'Ещё' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Ещё, сначала выберите фигуру' })).toBeDisabled();
    act(() => useBoardStore.getState().answerPromotion('q'));
    expect(screen.getByRole('button', { name: 'Ещё' })).toBeEnabled();
    expect(screen.queryByRole('dialog', { name: 'Ещё' })).toBeNull();
  });

  it('партия закончилась при открытом меню — меню и вопрос о сдаче уходят (CHE-283)', () => {
    start();
    click('Ещё');
    act(() => useAiStore.getState().resign());
    expect(screen.queryByRole('dialog', { name: 'Ещё' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Итоги и разбор' })).toHaveFocus();
  });

  it('мат: полоса с результатом и реваншем под доской, «Итоги и разбор» открывает итог, «К доске» возвращает полосу', async () => {
    bestMove.mockResolvedValueOnce('e7e5').mockResolvedValueOnce('b8c6').mockResolvedValueOnce('g8f6');
    start();
    await play('e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7');
    const strip = screen.getByRole('dialog', { name: 'Партия окончена' });
    expect(strip).toHaveTextContent('Мат! Вы победили');
    expect(within(strip).getAllByRole('button').map((b) => b.textContent)).toEqual(['Реванш', 'Итоги и разбор']);
    expect(within(strip).getByRole('button', { name: 'Итоги и разбор' })).toHaveFocus();

    click('Итоги и разбор');
    const end = screen.getByRole('dialog', { name: 'Итог партии' });
    expect(end).toHaveTextContent('4 хода');
    expect(within(end).getByRole('button', { name: 'Разобрать партию' })).toHaveClass('primary');
    click('К доске');
    expect(screen.getByRole('dialog', { name: 'Партия окончена' })).toBeInTheDocument();

    // Смотреть доску — не новая партия: ходы те же. Реванш начинает партию без остатков итога.
    expect(useAiStore.getState().moves).toHaveLength(7);
    click('Реванш');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('group', { name: 'Действия' })).toBeInTheDocument();
  });

  it('короткая партия: вместо точности — почему её нет, главная кнопка «Реванш»', async () => {
    start();
    await play('e2e4');
    act(() => useAiStore.getState().resign());
    const strip = screen.getByRole('dialog', { name: 'Партия окончена' });
    expect(strip).toHaveTextContent('ПоражениеВы сдались');
    click('Итоги и разбор');
    const end = screen.getByRole('dialog', { name: 'Итог партии' });
    expect(within(end).getByTestId('end-note')).toHaveTextContent('Партия короткая: точность и разбор есть со второго хода.');
    expect(within(end).queryByTestId('end-accuracy-w')).toBeNull();
    expect(within(end).queryByRole('button', { name: 'Разобрать партию' })).toBeNull();
    expect(within(end).getByRole('button', { name: 'Реванш' })).toHaveClass('primary');
  });
});

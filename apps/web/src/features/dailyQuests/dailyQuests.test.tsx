import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAiStore } from '@/features/ai/aiStore';
import { localDateKey } from '@/features/daily/dailyStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { DailyQuests } from './DailyQuests';
import { QUESTS_KEY, useQuestsStore } from './questsStore';

const NOON = new Date(2026, 11, 22, 12, 0, 0);
const NEXT = new Date(2026, 11, 23, 9, 0, 0);
const quests = () => useQuestsStore.getState();
const balance = () => useBrainStore.getState().balance;

beforeEach(() => {
  localStorage.clear();
  useBrainStore.setState({ balance: 100 });
  useQuestsStore.setState({ date: null, done: [], claimed: [], carried: 0 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('учёт партий', () => {
  it('победа над другом закрывает обе задачи, награда выдаётся один раз', () => {
    quests().recordGame({ won: true, friend: true }, NOON);
    quests().recordGame({ won: true, friend: true }, NOON);
    expect(quests().done).toEqual(['win', 'friend']);
    expect(balance()).toBe(100);
    expect(quests().claim('win', NOON)).toBe(5);
    expect(quests().claim('win', NOON)).toBe(0);
    expect(quests().claim('friend', NOON)).toBe(5);
    quests().recordGame({ won: true, friend: true }, NOON);
    expect(quests().claim('win', NOON)).toBe(0);
    expect(balance()).toBe(110);
  });

  it('невыполненную задачу забрать нельзя; поражение от друга — только «с другом»', () => {
    quests().recordGame({ won: false, friend: true }, NOON);
    expect(quests().done).toEqual(['friend']);
    expect(quests().claim('win', NOON)).toBe(0);
    expect(balance()).toBe(100);
  });

  it('вчерашняя партия, открытая сегодня снова, не считается', () => {
    quests().recordGame({ won: true, friend: true, finishedAt: NOON }, NEXT);
    expect(quests().done).toEqual([]);
    quests().recordGame({ won: true, friend: false, finishedAt: NEXT }, NEXT);
    expect(quests().done).toEqual(['win']);
  });

  it('новый день: незабранное уходит на счёт один раз, задачи начинаются заново', () => {
    quests().recordGame({ won: true, friend: true }, NOON);
    quests().claim('win', NOON);
    quests().rollover(NEXT);
    quests().rollover(NEXT);
    expect(quests()).toMatchObject({ date: localDateKey(NEXT), done: [], claimed: [], carried: 5 });
    expect(balance()).toBe(110);
  });

  it('смену дня уже обработала другая вкладка — второй раз не начисляет', () => {
    quests().recordGame({ won: true, friend: false }, NOON);
    localStorage.setItem(QUESTS_KEY, JSON.stringify({ state: { date: localDateKey(NEXT), done: [], claimed: [] }, version: 1 }));
    localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance: 105 }, version: 0 }));
    quests().rollover(NEXT);
    expect(quests()).toMatchObject({ date: localDateKey(NEXT), done: [], carried: 0 });
    expect(balance()).toBe(105);
  });

  it('против ИИ: сдача не считается, победа считается', () => {
    const ai = useAiStore.getState();
    ai.setColorChoice('w');
    ai.start();
    useAiStore.getState().resign();
    expect(quests().done).toEqual([]);
    useAiStore.getState().start();
    for (const m of ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7']) useAiStore.getState().move(m);
    expect(useAiStore.getState().phase).toBe('over');
    expect(quests()).toMatchObject({ date: localDateKey(), done: ['win'] });
  });
});

describe('блок на главной', () => {
  const open = (onAction = vi.fn()) => {
    render(<DailyQuests onAction={onAction} disabled={false} />);
    return onAction;
  };
  const card = (id: string) => within(screen.getByTestId(`quest-${id}`));

  it('«Играть» и «Пригласить» зовут действие, прогресс 0', () => {
    const onAction = open();
    fireEvent.click(card('win').getByRole('button', { name: 'Играть' }));
    fireEvent.click(card('friend').getByRole('button', { name: 'Пригласить' }));
    expect(onAction.mock.calls).toEqual([['win'], ['friend']]);
    for (const id of ['win', 'friend']) expect(card(id).getByText('+5')).toBeInTheDocument();
    expect(card('win').getByRole('progressbar')).toHaveAttribute('aria-valuenow', '0');
  });

  it('выполнено → «Забрать» → «Получено», фокус остаётся, повторный клик ничего не даёт', () => {
    quests().recordGame({ won: true, friend: false });
    const onAction = open();
    expect(card('win').getByText('Выполнено')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Ежедневные задачи, есть награда' })).toHaveAttribute('aria-expanded', 'true');
    const btn = card('win').getByRole('button', { name: 'Забрать' });
    btn.focus();
    fireEvent.click(btn);
    expect(balance()).toBe(105);
    expect(btn).toHaveFocus();
    expect(btn).toHaveTextContent('Получено');
    expect(screen.getByText('Начислено 5 мозгов')).toBeInTheDocument();
    fireEvent.click(btn);
    expect(balance()).toBe(105);
    expect(onAction).not.toHaveBeenCalled();
  });

  it('все задачи выполнены: остаток награды, потом «Всё получено»; рисунок один и не озвучивается', () => {
    quests().recordGame({ won: true, friend: true });
    open();
    const text = () => screen.getByTestId('daily-quests').textContent!.replace(/\u00a0/g, ' ');
    expect(text()).toContain('Осталось забрать: +10 мозгов');
    fireEvent.click(card('win').getByRole('button', { name: 'Забрать' }));
    expect(text()).toContain('Осталось забрать: +5 мозгов');
    fireEvent.click(card('friend').getByRole('button', { name: 'Забрать' }));
    expect(text()).toContain('Всё получено');
    expect(document.querySelectorAll('.state-art, .quest-art')).toHaveLength(1);
    expect(document.querySelector('.state-art')).toHaveAttribute('alt', '');
  });

  it('полночь на открытой странице: награда начислена, задачи новые, таймер идёт', () => {
    vi.useFakeTimers({ now: new Date(2026, 11, 22, 23, 59, 58) });
    quests().recordGame({ won: true, friend: false });
    open();
    expect(screen.getByText('00:00:02')).toBeInTheDocument();
    act(() => void vi.advanceTimersByTime(3500));
    expect(screen.getByText('Прошлая награда уже у вас: +5 мозгов', { normalizer: (s) => s.replace(/\u00a0/g, ' ') })).toBeInTheDocument();
    expect(card('win').getByRole('button', { name: 'Играть' })).toBeInTheDocument();
    expect(balance()).toBe(105);
  });
});

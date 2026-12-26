import type { Profile } from '@chess/contract';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => <div /> }));
const router = vi.hoisted(() => ({ push: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => router, usePathname: () => '/' }));
const session = vi.hoisted(() => ({ value: { status: 'none', profile: null } as unknown }));
vi.mock('@/features/account/useSession', () => ({ useSession: () => session.value }));
const api = vi.hoisted(() => ({ config: vi.fn(), startSearch: vi.fn(), search: vi.fn(), fetchMe: vi.fn() }));
vi.mock('@/features/online/api', async (original) => ({ ...(await original<object>()), api }));
const createOnlineGame = vi.hoisted(() => vi.fn());
vi.mock('@/features/online/createGame', () => ({ createOnlineGame }));

import { localDateKey } from '@/features/daily/dailyStore';
import { useQuestsStore } from '@/features/dailyQuests/questsStore';
import { useAiStore } from '@/features/ai/aiStore';
import { startRated, useRated } from '@/features/rated/ratedStore';
import { DEFAULT_HOME, useHome } from './homeStore';
import { clearSavedGames } from './savedGame';
import { HomeScreen } from './HomeScreen';
import { WIDE_HOME_QUERY } from './useWideHome';

const press = async (id: string, name: string) => {
  render(<HomeScreen />);
  await act(async () => {});
  await act(async () => fireEvent.click(within(screen.getByTestId(`quest-${id}`)).getByRole('button', { name })));
};

beforeEach(() => {
  vi.clearAllMocks();
  localStorage.clear();
  clearSavedGames();
  useAiStore.getState().toSetup();
  session.value = { status: 'none', profile: null };
  api.config.mockResolvedValue({ rated: true });
  useHome.setState(DEFAULT_HOME);
  useRated.setState({ search: null, busy: false, error: null });
});

describe('кнопки целей дня (CHE-213)', () => {
  it('«Играть» начинает партию с ИИ', async () => {
    await press('win', 'Играть');
    expect(useAiStore.getState().phase).toBe('playing');
    expect(router.push).toHaveBeenCalledWith('/ai');
  });

  it('«Играть» продолжает незаконченную партию, а не сбрасывает её', async () => {
    localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] }));
    await press('win', 'Играть');
    expect(router.push).toHaveBeenCalledWith('/ai');
    expect(useAiStore.getState().phase).toBe('setup');
    expect(JSON.parse(localStorage.getItem('chess.ai')!).moves).toHaveLength(2);
  });

  it('«Играть» ищет соперника, если выбрана рейтинговая игра', async () => {
    session.value = { status: 'account', profile: { id: 'me', displayName: 'Я', avatar: 1, rating: 1200, isGuest: false } as Profile };
    api.fetchMe.mockResolvedValue({});
    api.startSearch.mockResolvedValue({ search: { timeControl: { initialSec: 300, incrementSec: 0 }, startedAt: new Date().toISOString() }, gameId: null });
    startRated('me');
    useHome.setState({ mode: 'rated' });
    await press('win', 'Играть');
    expect(api.startSearch).toHaveBeenCalledTimes(1);
    // Идёт поиск — блока нет.
    expect(screen.queryByTestId('daily-quests')).toBeNull();
  });

  it('«Пригласить» создаёт партию по ссылке; ошибка видна в панели', async () => {
    createOnlineGame.mockResolvedValueOnce({ ok: false, error: 'Сервер недоступен.' }).mockResolvedValueOnce({ ok: true, id: 'g7' });
    await press('friend', 'Пригласить');
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось создать ссылку');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Пригласить' })));
    expect(router.push).toHaveBeenCalledWith('/play/g7');
  });
});

describe('место целей дня (CHE-277)', () => {
  const show = (wide: boolean) => {
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: wide && query === WIDE_HOME_QUERY, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    const today = localDateKey();
    act(() => useQuestsStore.setState({ date: today, done: ['win'], claimed: [], carried: 0 }));
    render(<HomeScreen />);
    return { quests: screen.getByTestId('daily-quests'), start: screen.getByRole('button', { name: 'Начать партию' }), toggle: screen.getByRole('button', { name: /^Цели дня/ }) };
  };
  afterEach(() => vi.unstubAllGlobals());

  it('широкий экран: после кнопки запуска, с наградой не раскрыты', () => {
    const { quests, start, toggle } = show(true);
    expect(start.compareDocumentPosition(quests) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveAccessibleName(/^Цели дня, можно забрать 5\s/);
  });

  it('узкий экран: в панели с настройками, с наградой раскрыты', () => {
    const { quests, toggle } = show(false);
    expect(quests.parentElement).toHaveClass('panel-body');
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
  });
});

it('условие широкой главной в styles/home.css то же, что в коде', () => {
  expect(readFileSync('src/styles/home.css', 'utf8')).toContain(`@media ${WIDE_HOME_QUERY} {`);
});

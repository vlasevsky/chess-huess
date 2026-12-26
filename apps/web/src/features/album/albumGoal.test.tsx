import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import AlbumGoalPage, { generateStaticParams } from '@/app/goal/[no]/page';
import { LeftHud } from '@/components/layout/LeftHud';
import { AI_GAME_KEY, useAiStore } from '@/features/ai/aiStore';
import { useQuestsStore } from '@/features/dailyQuests/questsStore';
import { HOME_KEY, useHome, DEFAULT_HOME } from '@/features/home/homeStore';
import { clearSavedGames } from '@/features/home/savedGame';
import { INVENTORY_KEY, useInventoryStore } from '@/features/inventory/inventoryStore';
import { useOnlineStore } from '@/features/online/onlineStore';
import { useRated } from '@/features/rated/ratedStore';
import { AlbumGoalScreen } from './AlbumGoalScreen';
import { ALBUM, ALBUM_KEY, useAlbumStore } from './albumStore';
import { openGoal } from './goalNav';
import { GOAL_NUMBERS, monsterGoal } from './goals';

const router = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn() }));
const createOnlineGame = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', async (original) => ({ ...(await original()), useRouter: () => router, usePathname: () => '/goal/6' }));
vi.mock('@/features/online/createGame', () => ({ createOnlineGame }));

const MATE = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6', 'h5f7'];
const unfinished = () => JSON.stringify({ v: 1, level: 2, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'], id: 'old' });
const start = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Начать партию' });

beforeEach(() => {
  vi.stubEnv('NEXT_PUBLIC_ALBUM_PLAY', '1');
  localStorage.clear();
  clearSavedGames();
  window.history.replaceState(null, '', '/');
  useAlbumStore.setState({ owned: [1], unseen: false, open: false, card: null });
  useAiStore.getState().toSetup();
  useHome.setState(DEFAULT_HOME);
  useRated.setState({ search: null, gameId: null });
  createOnlineGame.mockResolvedValue({ ok: true, id: 'game-1' });
});
afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  vi.clearAllMocks();
});

const openAlbum = (playing = false) => {
  act(() => useAlbumStore.getState().setOpen(true));
  render(<LeftHud playing={playing} />);
};
const playButtons = () => screen.queryAllByRole('button', { name: /^Сыграть: / });

describe('«Сыграть» в альбоме (CHE-297)', () => {
  it('цели есть ровно у монстров с условием; секретные и стартовый — без цели', () => {
    expect(GOAL_NUMBERS).toEqual(ALBUM.filter((m) => m.how).map((m) => m.no));
    expect(GOAL_NUMBERS.map(monsterGoal)).toEqual([
      { kind: 'ai', level: 1 },
      { kind: 'ai', level: 2 },
      { kind: 'ai', level: 3 },
      { kind: 'ai', level: 4 },
      { kind: 'ai', level: 5 },
      { kind: 'friend' },
      { kind: 'brilliant' },
    ]);
  });

  it.each([undefined, '', '0', 'true'])('без флага (%s) кнопок и страниц нет', async (value) => {
    vi.stubEnv('NEXT_PUBLIC_ALBUM_PLAY', value);
    openAlbum();
    expect(playButtons()).toHaveLength(0);
    expect(screen.getByTestId('album-6').textContent).toBe('#06БроПобедите Хитреца');
    expect(generateStaticParams()).toEqual([]);
    await expect(AlbumGoalPage({ params: Promise.resolve({ no: '6' }) })).rejects.toThrow();
  });

  it('«Сыграть» закрывает и окно под альбомом, а без него сохранений не трогает (CHE-275)', () => {
    openAlbum();
    localStorage.removeItem(INVENTORY_KEY);
    act(() => openGoal(6, router.push));
    expect(localStorage.getItem(INVENTORY_KEY)).toBeNull();
    act(() => {
      useInventoryStore.getState().setOpen(true);
      useAlbumStore.getState().setOpen(true);
    });
    act(() => openGoal(5, router.push));
    expect(screen.queryByRole('dialog', { hidden: true })).toBeNull();
  });

  it('кнопка есть только у закрытых монстров с игровым условием', () => {
    useAlbumStore.setState({ owned: [1, 4] });
    openAlbum();
    expect(playButtons().map((b) => b.getAttribute('aria-label'))).toEqual([
      'Сыграть: Знайка. Победите Знайку',
      'Сыграть: Бро. Победите Хитреца',
      'Сыграть: Профи. Победите Профессора',
      'Сыграть: Король. Победите Мегамозга',
      'Сыграть: Ушастик. Сыграйте с другом по ссылке',
      'Сыграть: Огонёк. Победите ИИ с «Блестящим» ходом',
    ]);
    expect(screen.getByTestId('album-3').textContent).toBe('#03???Секретный');
  });

  it('идёт партия — уйти из неё через альбом нельзя', () => {
    openAlbum(true);
    expect(playButtons()).toHaveLength(0);
  });

  it('страниц для секретных и чужих номеров нет', async () => {
    expect(generateStaticParams()).toHaveLength(7);
    for (const no of ['1', '3', '20', '21', 'x']) await expect(AlbumGoalPage({ params: Promise.resolve({ no }) }), no).rejects.toThrow();
  });

  it('нажатие открывает экран цели и ничего не начинает; возврат — к той же карточке', () => {
    openAlbum();
    fireEvent.click(playButtons()[2]!);
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/goal/6');
    expect(useAiStore.getState().phase).toBe('setup');
    expect(screen.queryByTestId('album-modal')).toBeNull();
    const origin: unknown = window.history.state;
    window.history.pushState(null, '', '/goal/6');
    const goal = render(<AlbumGoalScreen no={6} />);
    fireEvent.click(screen.getByRole('button', { name: 'В альбом' }));
    expect(router.back).toHaveBeenCalledOnce();
    window.history.replaceState(origin, '', '/');
    goal.unmount();
    cleanup();
    render(<LeftHud />);
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Сыграть: Бро. Победите Хитреца');
    expect(screen.getByTestId('album-6').className).toContain('came');
  });

  it('переход вперёд по истории альбом не открывает, прямая ссылка ведёт в альбом на главной', () => {
    const goal = render(<AlbumGoalScreen no={6} />);
    window.history.pushState(null, '', '/ai');
    goal.unmount();
    expect(useAlbumStore.getState().open).toBe(false);
    render(<AlbumGoalScreen no={6} />);
    fireEvent.click(screen.getByRole('button', { name: 'В альбом' }));
    expect(router.back).not.toHaveBeenCalled();
    expect(router.replace).toHaveBeenCalledWith('/');
    expect(useAlbumStore.getState()).toMatchObject({ open: true, card: 6 });
  });

  it('с экрана цели на него же не переходим: альбом просто закрывается', () => {
    window.history.replaceState(null, '', '/goal/6');
    openGoal(6, router.push);
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe('Экран цели (CHE-297)', () => {
  it('открытие и выбор не меняют сохранения: ни главную, ни партию, ни альбом', () => {
    localStorage.setItem(HOME_KEY, JSON.stringify({ state: { ...DEFAULT_HOME, mode: 'rated', level: 4 }, version: 2 }));
    localStorage.setItem(AI_GAME_KEY, unfinished());
    localStorage.setItem(ALBUM_KEY, JSON.stringify({ state: { owned: [1], unseen: false }, version: 1 }));
    const keys = [HOME_KEY, AI_GAME_KEY, ALBUM_KEY];
    const before = keys.map((k) => localStorage.getItem(k));
    render(<AlbumGoalScreen no={18} />);
    fireEvent.click(screen.getByRole('button', { name: 'Следующий уровень' }));
    fireEvent.click(screen.getByLabelText('Чёрные'));
    expect(keys.map((k) => localStorage.getItem(k))).toEqual(before);
    expect(router.push).not.toHaveBeenCalled();
  });

  it.each([
    [4, 1, 'Пупсика'],
    [5, 2, 'Знайки'],
    [6, 3, 'Хитреца'],
    [7, 4, 'Профессора'],
    [8, 5, 'Мегамозга'],
  ] as const)('монстр %i: партия с уровнем %i, победа даёт одного монстра и только раз', (no, level, against) => {
    const quests = vi.spyOn(useQuestsStore.getState(), 'recordGame');
    const { unmount } = render(<AlbumGoalScreen no={no} />);
    expect(screen.getByTestId('goal-text').textContent).toContain(`победите ${against}`);
    // Двойное нажатие — одна партия.
    fireEvent.click(start());
    const { gameId } = useAiStore.getState();
    fireEvent.click(start());
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/ai');
    expect(useAiStore.getState()).toMatchObject({ phase: 'playing', level, me: 'w', preset: 'none', gameId });
    act(() => MATE.forEach((uci) => useAiStore.getState().move(uci)));
    expect(useAiStore.getState()).toMatchObject({ phase: 'over', newMonster: no });
    expect(useAlbumStore.getState().owned).toEqual([1, no]);
    expect(quests).toHaveBeenCalledTimes(1);
    // Вернулись на экран цели: монстр уже есть, второй раз играть ради него не зовём.
    unmount();
    render(<AlbumGoalScreen no={no} />);
    expect(screen.queryByRole('button', { name: 'Начать партию' })).toBeNull();
    expect(screen.getByTestId('goal-text').textContent).toContain('уже в альбоме');
    act(() => {
      useAiStore.getState().rematch();
      useAiStore.getState().resign();
      useAiStore.getState().setColorChoice('w');
      useAiStore.getState().start();
      MATE.forEach((uci) => useAiStore.getState().move(uci));
    });
    expect(useAiStore.getState().newMonster).toBeNull();
    expect(useAlbumStore.getState().owned).toEqual([1, no]);
    quests.mockRestore();
  });

  it('поражение прогресс не меняет, можно начать снова', () => {
    const { unmount } = render(<AlbumGoalScreen no={6} />);
    fireEvent.click(start());
    act(() => useAiStore.getState().resign());
    expect(useAlbumStore.getState().owned).toEqual([1]);
    unmount();
    render(<AlbumGoalScreen no={6} />);
    expect(start().disabled).toBe(false);
  });

  it('Огонёк: любой уровень, без обещания; даёт «Блестящий» ход в победе, один раз', () => {
    render(<AlbumGoalScreen no={18} />);
    expect(screen.getByTestId('goal-text').textContent).toBe('Огонёк откроется, если вы победите ИИ и разбор найдёт у вас «Блестящий» ход.');
    expect(screen.getByText(/не в каждой партии/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Следующий уровень' }));
    fireEvent.click(start());
    expect(useAiStore.getState().level).toBe(2);
    act(() => MATE.forEach((uci) => useAiStore.getState().move(uci)));
    expect(useAlbumStore.getState().owned).toEqual([1, 5]);
    act(() => {
      useAiStore.getState().brilliantFound();
      useAiStore.getState().brilliantFound();
    });
    expect(useAlbumStore.getState().owned).toEqual([1, 5, 18]);
  });

  it('Ушастик: ссылка создаётся по кнопке с выбранным временем, главная не меняется, монстр один', async () => {
    render(<AlbumGoalScreen no={10} />);
    fireEvent.click(screen.getByLabelText('10+0'));
    fireEvent.click(screen.getByLabelText('Белые'));
    expect(createOnlineGame).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' }));
    await waitFor(() => expect(router.push).toHaveBeenCalledExactlyOnceWith('/play/game-1'));
    expect(createOnlineGame).toHaveBeenCalledExactlyOnceWith('w', { initialSec: 600, incrementSec: 0 });
    expect(useHome.getState()).toMatchObject({ friendColor: DEFAULT_HOME.friendColor, friendPreset: DEFAULT_HOME.friendPreset });
    act(() => {
      useOnlineStore.getState().playedWithFriend();
      useOnlineStore.getState().playedWithFriend();
    });
    expect(useAlbumStore.getState().owned).toEqual([1, 10]);
  });

  it('незаконченная партия: «Продолжить» и вопрос перед новой, «Нет» её не трогает', () => {
    localStorage.setItem(AI_GAME_KEY, unfinished());
    render(<AlbumGoalScreen no={6} />);
    expect(screen.getByRole('link', { name: 'Продолжить' }).getAttribute('href')).toBe('/ai');
    fireEvent.click(start());
    expect(screen.getByRole('alertdialog').textContent).toContain('будет потеряна');
    fireEvent.click(screen.getByRole('button', { name: 'Нет' }));
    expect(localStorage.getItem(AI_GAME_KEY)).toBe(unfinished());
    expect(router.push).not.toHaveBeenCalled();
    fireEvent.click(start());
    fireEvent.click(screen.getByRole('button', { name: 'Да' }));
    expect(router.push).toHaveBeenCalledExactlyOnceWith('/ai');
    expect(useAiStore.getState()).toMatchObject({ level: 3, moves: [] });
  });

  it.each([
    ['поиск соперника', { search: { timeControl: { initialSec: 600, incrementSec: 0 }, startedAt: '2026-01-01T00:00:00Z' } }],
    ['рейтинговая партия', { gameId: 'rated-1' }],
  ])('%s: начать нельзя, причина написана', (_, state) => {
    useRated.setState(state as Partial<ReturnType<typeof useRated.getState>>);
    for (const [no, name] of [[6, 'Начать партию'], [10, 'Создать ссылку']] as const) {
      const { unmount } = render(<AlbumGoalScreen no={no} />);
      const button = screen.getByRole<HTMLButtonElement>('button', { name });
      expect(button.disabled).toBe(true);
      expect(screen.getByTestId('goal-wait').textContent).toMatch(/поиск соперника|рейтинговая партия/);
      fireEvent.click(button);
      unmount();
    }
    expect(router.push).not.toHaveBeenCalled();
    expect(createOnlineGame).not.toHaveBeenCalled();
  });
});

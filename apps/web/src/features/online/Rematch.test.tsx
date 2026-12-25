import type { Game, GameEvent, Move, Profile } from '@chess/contract';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketStatus } from './socket';

const router = { push: vi.fn(), replace: vi.fn() };
vi.mock('next/navigation', () => ({ useRouter: () => router }));
vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => null }));
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  ApiRequestError: class extends Error {},
  api: { me: vi.fn(), getGame: vi.fn(), rematch: vi.fn(), updateMe: vi.fn() },
}));

const handlers: { onEvent?: (e: GameEvent) => void; onStatus?: (s: SocketStatus) => void } = {};
const subscribed: string[] = [];
vi.mock('./socket', () => ({
  subscribeGame: (id: string, h: typeof handlers) => {
    subscribed.push(id);
    Object.assign(handlers, h);
    return { activity: vi.fn(), close: vi.fn() };
  },
  trackActivity: () => ({ reset: vi.fn(), stop: vi.fn() }),
}));

import { setReviewAnalyzer } from '@/features/review/reviewStore';
import { useAlbumStore } from '@/features/album/albumStore';
import { useQuestsStore } from '@/features/dailyQuests/questsStore';
import { api } from './api';
import { OnlineGame } from './OnlineGame';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const NOW = new Date().toISOString();
const me: Profile = { id: 'me', username: 'guest_me', displayName: 'Я', avatar: 1, isGuest: true, email: null, hasPassword: false, hasGoogle: false, avatarUrl: null, rating: 1200, createdAt: '' };
const player = (id: string, displayName: string) => ({ id, username: `guest_${id}`, displayName, avatar: 2 as const, rating: 1200, isGuest: true });

function game(over: Partial<Game> = {}): Game {
  return {
    id: 'g1', mode: 'online', status: 'finished', whiteId: 'me', blackId: 'opp',
    white: player('me', 'Я'), black: player('opp', 'Тихий Филин'),
    aiLevel: null, timeControl: { initialSec: 300, incrementSec: 0 }, clock: { w: 200_000, b: 100_000 }, clockRunningSince: null,
    initialFen: START, currentFen: START, pgn: '', result: '1-0', endReason: 'resign',
    inviteCode: 'abc12345', drawOfferBy: null, rematchOfferBy: null, rematchDeclined: false, rematchGameId: null,
    createdAt: '', updatedAt: '', finishedAt: null, ...over,
  };
}

const mv = (ply: number, uci: string, san: string): Move => ({ gameId: 'g1', ply, uci, san, fenAfter: '', clockMs: null, createdAt: '' });
/** Четыре полухода — у каждой стороны по 2 хода: разбор есть. */
const MOVES = [mv(1, 'e2e4', 'e4'), mv(2, 'e7e5', 'e5'), mv(3, 'g1f3', 'Nf3'), mv(4, 'b8c6', 'Nc6')];

const ev = (e: Record<string, unknown>) => act(() => handlers.onEvent!({ serverNow: NOW, ...e } as GameEvent));
const card = () => screen.getByRole('dialog', { name: 'Итог партии' });
const banner = () => screen.queryByTestId('rematch-banner');

async function open(g: Game = game(), moves: Move[] = MOVES) {
  vi.mocked(api.me).mockResolvedValue(me);
  vi.mocked(api.getGame).mockResolvedValue({ game: g, moves });
  render(<OnlineGame gameId={g.id} code={null} />);
  // Ряд реванша — на втором шаге; у отменённой партии шаг один.
  if (g.status === 'finished') fireEvent.click(await screen.findByRole('button', { name: /^Итоги/ }));
  await screen.findByRole('dialog', { name: 'Итог партии' });
  act(() => handlers.onStatus!('online'));
  ev({ type: 'presence', status: { w: 'online', b: 'online' } });
}

beforeEach(() => {
  vi.clearAllMocks();
  subscribed.length = 0;
  // Разбор в тестах не считаем: висит в фоне.
  setReviewAnalyzer(() => new Promise(() => {}));
});
afterEach(() => setReviewAnalyzer(null));

describe('Ушастик за партию с другом (CHE-204)', () => {
  beforeEach(() => useAlbumStore.setState({ owned: [1], unseen: false, open: false }));

  it('сыгранная партия открывает его один раз и показывает плашку, исход не важен', async () => {
    await open(game({ result: '0-1' }));
    expect(within(card()).getByTestId('album-new')).toHaveTextContent('Ушастик');
    expect(useAlbumStore.getState()).toMatchObject({ owned: [1, 10], unseen: true });
  });

  it('уже есть — плашки нет', async () => {
    useAlbumStore.setState({ owned: [1, 10] });
    await open();
    expect(screen.queryByTestId('album-new')).toBeNull();
  });

  it.each([
    ['без ходов', game(), []],
    ['рейтинговая', game({ rated: true }), MOVES],
    ['отменённая', game({ status: 'aborted' }), MOVES],
  ])('%s партия не считается', async (_, g, moves) => {
    await open(g, moves);
    expect(useAlbumStore.getState().owned).toEqual([1]);
  });
});

describe('ежедневные задачи (CHE-213)', () => {
  beforeEach(() => useQuestsStore.setState({ date: null, done: [], claimed: [] }));
  const finishedAt = NOW;

  it.each([
    ['победа над другом', game({ finishedAt }), MOVES, ['win', 'friend']],
    ['поражение от друга', game({ finishedAt, result: '0-1' }), MOVES, ['friend']],
    ['рейтинговая победа', game({ finishedAt, rated: true }), MOVES, ['win']],
    ['партия без ходов', game({ finishedAt }), [], []],
    ['отменённая партия', game({ finishedAt, status: 'aborted' }), MOVES, []],
    ['вчерашняя партия, открытая снова', game({ finishedAt: new Date(Date.now() - 86_400_000).toISOString() }), MOVES, []],
  ])('%s', async (_, g, moves, done) => {
    await open(g, moves);
    expect(useQuestsStore.getState().done).toEqual(done);
  });
});

describe('онлайн-реванш на карточке итога и в разборе', () => {
  it('«Реванш» → offer → «Ждём ответа соперника…» → «Отменить» → cancel', async () => {
    await open();
    expect(within(card()).getByRole('button', { name: 'Разобрать партию' })).toHaveClass('primary');
    expect(within(card()).getByRole('link', { name: 'Новая партия' })).toHaveAttribute('href', '/play');
    vi.mocked(api.rematch).mockResolvedValueOnce(game({ rematchOfferBy: 'w' }));
    fireEvent.click(within(card()).getByRole('button', { name: 'Реванш' }));
    expect(api.rematch).toHaveBeenCalledWith('g1', 'offer');
    const wait = await within(card()).findByRole('status');
    expect(wait).toHaveTextContent('Ждём ответа соперника…');
    expect(within(card()).queryByRole('button', { name: 'Реванш' })).toBeNull();
    vi.mocked(api.rematch).mockResolvedValueOnce(game());
    fireEvent.click(within(wait).getByRole('button', { name: 'Отменить' }));
    expect(api.rematch).toHaveBeenLastCalledWith('g1', 'cancel');
    expect(await within(card()).findByRole('button', { name: 'Реванш' })).toBeEnabled();
  });

  it('предложение соперника: баннер с ником и кнопками «Принять»/«Отклонить»; отзыв убирает их', async () => {
    await open();
    ev({ type: 'rematch_offer', by: 'b' });
    expect(banner()).toHaveTextContent('Тихий Филин зовёт на реванш');
    expect(within(banner()!).getByRole('button', { name: 'Принять' })).toBeEnabled();
    expect(within(banner()!).getByRole('button', { name: 'Отклонить' })).toBeEnabled();
    const accept = within(card()).getByRole('button', { name: 'Принять реванш' });
    expect(accept).toHaveClass('gold');
    vi.mocked(api.rematch).mockResolvedValueOnce(game({ rematchGameId: 'g2' }));
    fireEvent.click(accept);
    expect(api.rematch).toHaveBeenCalledWith('g1', 'accept');
    // Ответ — старая партия с rematchGameId: переходим в новую.
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/play/g2'));
  });

  it('устаревший resync после game_over не стирает отправленный rematch offer', async () => {
    await open();
    let resolveResync!: (v: { game: Game; moves: Move[] }) => void;
    vi.mocked(api.getGame).mockReturnValueOnce(new Promise((r) => { resolveResync = r; }));
    // Пришёл game_over → запустился фоновый resync, игрок успел нажать «Реванш».
    ev({ type: 'game_over', game: game() });
    vi.mocked(api.rematch).mockResolvedValueOnce(game({ rematchOfferBy: 'w' }));
    fireEvent.click(within(card()).getByRole('button', { name: 'Реванш' }));
    await within(card()).findByRole('status');
    // Запоздалый GET вернул старую партию без rematchOfferBy — состояние «Ждём ответа» сохраняется.
    await act(async () => {
      resolveResync({ game: game({ rematchOfferBy: null }), moves: MOVES });
    });
    expect(within(card()).getByRole('status')).toHaveTextContent('Ждём ответа соперника…');
  });

  it('отзыв предложения соперником — снова «Реванш»', async () => {
    await open();
    ev({ type: 'rematch_offer', by: 'b' });
    ev({ type: 'rematch_cancelled', by: 'b' });
    expect(banner()).toBeNull();
    expect(within(card()).getByRole('button', { name: 'Реванш' })).toBeEnabled();
  });

  it('отказ соперника: баннер, «Реванш» неактивна; мой отказ — без баннера, кнопка тоже неактивна', async () => {
    await open();
    ev({ type: 'rematch_offer', by: 'w' });
    ev({ type: 'rematch_declined', by: 'b' });
    expect(banner()).toHaveTextContent('Соперник отказался от реванша');
    expect(within(card()).getByRole('button', { name: 'Реванш' })).toBeDisabled();
  });

  it('я отклоняю — у меня «Реванш» неактивна без баннера', async () => {
    await open(game({ rematchOfferBy: 'b' }));
    vi.mocked(api.rematch).mockResolvedValueOnce(game({ rematchDeclined: true }));
    fireEvent.click(within(card()).getByRole('button', { name: 'Отклонить' }));
    expect(api.rematch).toHaveBeenCalledWith('g1', 'decline');
    expect(await within(card()).findByRole('button', { name: 'Реванш' })).toBeDisabled();
    expect(banner()).toBeNull();
  });

  it('соперник ушёл (offline) — «Соперник ушёл», кнопка неактивна; вернулся — снова можно', async () => {
    await open();
    ev({ type: 'presence', status: { w: 'online', b: 'offline' } });
    expect(banner()).toHaveTextContent('Соперник ушёл');
    expect(within(card()).getByRole('button', { name: 'Реванш' })).toBeDisabled();
    ev({ type: 'presence', status: { w: 'online', b: 'idle' } });
    expect(banner()).toBeNull();
    expect(within(card()).getByRole('button', { name: 'Реванш' })).toBeEnabled();
  });

  it('событие rematch — переход на /play/{gameId}', async () => {
    await open();
    ev({ type: 'rematch', gameId: 'g2' });
    expect(router.replace).toHaveBeenCalledWith('/play/g2');
  });

  it('после обновления вкладки: rematchGameId из GET — сразу в новую партию', async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.getGame).mockResolvedValue({ game: game({ rematchGameId: 'g2' }), moves: MOVES });
    render(<OnlineGame gameId="g1" code={null} />);
    await waitFor(() => expect(router.replace).toHaveBeenCalledWith('/play/g2'));
  });

  it('в разборе — тот же ряд реванша в подвале, подписка на топик и статус соперника (CHE-117)', async () => {
    await open();
    fireEvent.click(within(card()).getByRole('button', { name: 'Разобрать партию' }));
    expect(screen.getByRole('heading', { name: 'Разбор партии' })).toBeInTheDocument();
    expect(screen.getByTestId('review-status-b')).toHaveTextContent('смотрит разбор');
    expect(subscribed).toEqual(['g1']);
    ev({ type: 'rematch_offer', by: 'b' });
    expect(screen.getByTestId('review-status-b')).toHaveTextContent('ждёт реванша');
    expect(banner()).toHaveTextContent('Тихий Филин зовёт на реванш');
    expect(screen.getByRole('button', { name: 'Принять реванш' })).toBeInTheDocument();
    expect(within(banner()!).getByRole('button', { name: 'Отклонить' })).toBeInTheDocument();
  });

  it('сдача на 2-м ходу (3 полухода) — кнопка «Разобрать партию» доступна (CHE-117)', async () => {
    await open(game(), MOVES.slice(0, 3));
    expect(within(card()).getByRole('button', { name: 'Разобрать партию' })).toHaveClass('primary');
  });

  it('первый шаг: реванш рядом с «Итоги и разбор» — позвать, отменить, принять, недоступен', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: 'К доске' }));
    const step = () => screen.getByRole('dialog', { name: 'Партия окончена' });
    vi.mocked(api.rematch).mockResolvedValueOnce(game({ rematchOfferBy: 'w' }));
    fireEvent.click(within(step()).getByRole('button', { name: 'Реванш' }));
    expect(api.rematch).toHaveBeenLastCalledWith('g1', 'offer');
    expect(await within(step()).findByRole('status')).toHaveTextContent('Ждём ответа…');
    vi.mocked(api.rematch).mockResolvedValueOnce(game());
    fireEvent.click(within(step()).getByRole('button', { name: /^Отменить/ }));
    expect(api.rematch).toHaveBeenLastCalledWith('g1', 'cancel');
    expect(await within(step()).findByRole('button', { name: 'Реванш' })).toBeEnabled();
    ev({ type: 'presence', status: { w: 'online', b: 'offline' } });
    expect(within(step()).getByRole('button', { name: 'Реванш' })).toBeDisabled();
    ev({ type: 'presence', status: { w: 'online', b: 'online' } });
    ev({ type: 'rematch_offer', by: 'b' });
    vi.mocked(api.rematch).mockResolvedValueOnce(game({ rematchGameId: 'g2' }));
    fireEvent.click(within(step()).getByRole('button', { name: 'Принять реванш' }));
    expect(api.rematch).toHaveBeenLastCalledWith('g1', 'accept');
  });

  it('отменённая партия — реванша нет', async () => {
    vi.mocked(api.me).mockResolvedValue(me);
    vi.mocked(api.getGame).mockResolvedValue({ game: game({ status: 'aborted', result: '*', endReason: null }), moves: [] });
    render(<OnlineGame gameId="g1" code={null} />);
    const c = await screen.findByRole('dialog', { name: 'Итог партии' });
    expect(within(c).queryByRole('button', { name: 'Реванш' })).toBeNull();
  });
});

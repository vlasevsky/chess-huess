import type { Game, GameEvent, Move, Profile } from '@chess/contract';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { SocketStatus } from './socket';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('@/components/board/GameBoard', () => ({ GameBoard: () => null }));
vi.mock('./api', async (original) => ({
  ...(await original<typeof import('./api')>()),
  ApiRequestError: class extends Error {},
  api: { me: vi.fn(), getGame: vi.fn() },
}));

const handlers: { onEvent?: (e: GameEvent) => void; onStatus?: (s: SocketStatus) => void; onConnected?: () => void } = {};
vi.mock('./socket', () => ({
  subscribeGame: (_id: string, h: typeof handlers) => {
    Object.assign(handlers, h);
    return { activity: vi.fn(), close: vi.fn() };
  },
  trackActivity: () => ({ reset: vi.fn(), stop: vi.fn() }),
}));

import { api } from './api';
import { __resetServerOffset } from './clock';
import { OnlineGame } from './OnlineGame';

const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const NOW = new Date().toISOString();
const me: Profile = { id: 'me', username: 'guest_me', displayName: 'Я', avatar: 1, isGuest: true, email: null, hasPassword: false, hasGoogle: false, avatarUrl: null, rating: 1200, createdAt: '' };
const player = (id: string, displayName: string) => ({ id, username: `guest_${id}`, displayName, avatar: 1 as const, rating: 1200, isGuest: true });

function game(over: Partial<Game> = {}): Game {
  return {
    id: 'g1', mode: 'online', status: 'active', whiteId: 'me', blackId: 'opp',
    white: player('me', 'Я'), black: player('opp', 'Соперник'),
    aiLevel: null, timeControl: { initialSec: 180, incrementSec: 2 },
    clock: { w: 25_000, b: 180_000 }, clockRunningSince: null,
    initialFen: START, currentFen: START, pgn: '', result: '*', endReason: null,
    inviteCode: 'abc12345', drawOfferBy: null, rematchOfferBy: null, rematchDeclined: false, rematchGameId: null, createdAt: '', updatedAt: '', finishedAt: null, ...over,
  };
}

async function open(g: Game, moves: Move[] = [], status = 'Ваш ход') {
  vi.mocked(api.me).mockResolvedValue(me);
  vi.mocked(api.getGame).mockResolvedValue({ game: g, moves });
  render(<OnlineGame gameId="g1" code={null} />);
  await screen.findByText(status);
}

const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
const move = (ply: number, uci: string, san: string, fenAfter: string, createdAt: string): Move => ({
  gameId: 'g1', ply, uci, san, fenAfter, clockMs: null, createdAt,
});
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq e3 0 1';
const AFTER_E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq e6 0 2';

beforeEach(() => {
  vi.clearAllMocks();
  __resetServerOffset();
});

describe('онлайн-HUD: часы и баннеры', () => {
  it('часы на плашках; меньше 30 с — тревожный цвет и пульсация у того, чей ход', async () => {
    await open(game());
    const mine = screen.getByRole('timer', { name: 'Ваши часы' });
    const theirs = screen.getByRole('timer', { name: 'Часы соперника' });
    expect(mine).toHaveTextContent('0:25');
    expect(mine).toHaveClass('low', 'pulse');
    expect(theirs).toHaveTextContent('3:00');
    expect(theirs).not.toHaveClass('low');
  });

  it('«Без лимита» — часов нет', async () => {
    await open(game({ timeControl: null, clock: null }));
    expect(screen.queryByRole('timer')).not.toBeInTheDocument();
  });

  it('старт партии (CHE-119): офлайн до первого подключения соперника не показывает ложный баннер реконнекта', async () => {
    await open(game());
    act(() => handlers.onStatus!('online'));
    act(() => handlers.onEvent!({ type: 'presence', status: { w: 'online', b: 'offline' }, serverNow: NOW }));
    expect(screen.queryByText('Соперник переподключается…')).not.toBeInTheDocument();

    act(() => handlers.onEvent!({ type: 'presence', status: { w: 'online', b: 'online' }, serverNow: NOW }));
    act(() => handlers.onEvent!({ type: 'presence', status: { w: 'online', b: 'offline' }, serverNow: NOW }));
    expect(screen.getByRole('status')).toHaveTextContent('Соперник переподключается…');
  });

  it('обрыв связи и офлайн соперника — баннер, партия остаётся на экране', async () => {
    await open(game());
    act(() => handlers.onStatus!('online'));
    act(() => handlers.onEvent!({ type: 'presence', status: { w: 'online', b: 'online' }, serverNow: NOW }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();

    act(() => handlers.onEvent!({ type: 'presence', status: { w: 'online', b: 'offline' }, serverNow: NOW }));
    expect(screen.getByRole('status')).toHaveTextContent('Соперник переподключается…');

    act(() => handlers.onStatus!('reconnecting'));
    expect(screen.getByRole('status')).toHaveTextContent('Соединение потеряно, переподключаемся…');
    expect(screen.getByText('Ваш ход')).toBeInTheDocument();

    act(() => handlers.onStatus!('online'));
    act(() => handlers.onEvent!({ type: 'presence', status: { w: 'online', b: 'idle' }, serverNow: NOW }));
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.getByText('отошёл')).toBeInTheDocument();
  });

  it('взятые фигуры и перевес — по currentFen, на плашке взявшего', async () => {
    // Чёрные взяли коня: у соперника (сверху) конь и +3.
    await open(game({ currentFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/R1BQKBNR w KQkq - 0 1' }));
    expect(screen.getByTestId('plate-top')).toContainElement(screen.getByRole('img', { name: 'Взято: конь. Перевес +3' }));
    expect(screen.getByTestId('plate-bottom').querySelector('.play-material')).toBeNull();
  });
});

describe('онлайн: 30 секунд на первый ход', () => {
  const banner = () => screen.queryByTestId('first-move-banner');

  it('мой первый ход: отсчёт от входа соперника, info; ничьей нет', async () => {
    await open(game({ updatedAt: ago(6_000) }));
    expect(banner()).toHaveClass('info');
    expect(banner()).toHaveTextContent('Ваш первый ход. Партия отменится через 24 с');
    expect(screen.getByText('Сделайте первый ход за 30 секунд, иначе партия отменится.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Предложить ничью' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Сдаться' })).toBeInTheDocument();
  });

  it('≤ 10 с и мой ход — urgent', async () => {
    await open(game({ updatedAt: ago(23_000) }));
    expect(banner()).toHaveClass('urgent');
    expect(banner()).toHaveTextContent('через 7 с');
    expect(screen.getByText(/Осталось 10 секунд\.$/)).toBeInTheDocument();
  });

  it('ждём первый ход соперника: отсчёт от хода белых, не краснеет', async () => {
    await open(game({ updatedAt: ago(60_000), currentFen: AFTER_E4 }), [move(1, 'e2e4', 'e4', AFTER_E4, ago(25_000))], 'Ход соперника');
    expect(banner()).toHaveClass('info');
    expect(banner()).toHaveTextContent('Ждём первый ход соперника. Партия отменится через 5 с');
  });

  it('после двух полуходов баннера нет, ничья доступна', async () => {
    await open(game({ updatedAt: ago(60_000), currentFen: AFTER_E5 }), [
      move(1, 'e2e4', 'e4', AFTER_E4, ago(50_000)),
      move(2, 'e7e5', 'e5', AFTER_E5, ago(40_000)),
    ]);
    expect(banner()).toBeNull();
    expect(screen.getByRole('button', { name: 'Ничья' })).toBeInTheDocument();
  });

  it.each([
    ['белые', 'w', [], 'Ваш ход'],
    ['чёрные ждут белых', 'b', [], 'Ход соперника'],
    ['белые ждут чёрных', 'w', [move(1, 'e2e4', 'e4', AFTER_E4, ago(45_000))], 'Ход соперника'],
    ['чёрные', 'b', [move(1, 'e2e4', 'e4', AFTER_E4, ago(45_000))], 'Ваш ход'],
  ] as const)('без лимита отсчёта нет и после обрыва связи: %s (CHE-183)', async (_, color, moves, status) => {
    const seats = color === 'w' ? {} : { whiteId: 'opp', blackId: 'me', white: player('opp', 'Соперник'), black: player('me', 'Я') };
    await open(
      game({ ...seats, timeControl: null, clock: null, updatedAt: ago(45_000), currentFen: moves.length ? AFTER_E4 : START }),
      [...moves],
      status,
    );
    expect(banner()).toBeNull();
    expect(screen.queryByText(/отменится/)).not.toBeInTheDocument();
    act(() => handlers.onStatus!('reconnecting'));
    expect(screen.getByRole('status')).toHaveTextContent('Соединение потеряно, переподключаемся…');
    act(() => handlers.onStatus!('online'));
    expect(banner()).toBeNull();
    expect(screen.getByText('С другом по ссылке · без лимита')).toBeInTheDocument();
  });

  it('баннер связи важнее подсказки', async () => {
    await open(game({ updatedAt: ago(5_000) }));
    act(() => handlers.onStatus!('reconnecting'));
    expect(banner()).toBeNull();
    expect(screen.getByRole('status')).toHaveTextContent('Соединение потеряно, переподключаемся…');
    act(() => handlers.onStatus!('online'));
    expect(banner()).toBeInTheDocument();
  });

  it('отсчёт дошёл до 0, а game_over нет — через 2 с сверка через GET', async () => {
    await open(game({ updatedAt: ago(30_500) }));
    expect(banner()).toHaveTextContent('через 0 с');
    expect(api.getGame).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(api.getGame).toHaveBeenCalledTimes(2), { timeout: 3000 });
  });

  it('отмена за первый ход: причина в карточке и в панели, баннер пропал', async () => {
    await open(game({ updatedAt: ago(5_000) }));
    const g = game({ status: 'aborted', result: '*', endReason: null });
    vi.mocked(api.getGame).mockResolvedValue({ game: g, moves: [] });
    act(() => handlers.onEvent!({ type: 'game_over', game: g, serverNow: NOW }));
    const card = await screen.findByRole('dialog', { name: 'Итог партии' });
    expect(card).toHaveTextContent('Партия отменена');
    expect(card).toHaveTextContent('Вы не сделали первый ход за 30 секунд');
    expect(document.querySelector('.play-status')).toHaveTextContent('Партия отмененаВы не сделали первый ход за 30 секунд');
    expect(banner()).toBeNull();
  });
});

describe('онлайн: карточка итога партии', () => {
  async function finish(g: Game) {
    vi.mocked(api.getGame).mockResolvedValue({ game: g, moves: [] });
    act(() => handlers.onEvent!({ type: 'game_over', game: g, serverNow: NOW }));
    if (g.status === 'finished') fireEvent.click(await screen.findByRole('button', { name: /^Итоги/ }));
    return screen.findByRole('dialog', { name: 'Итог партии' });
  }

  it('партия закончилась, пока не было связи: после возврата — итог с причиной, баннера нет', async () => {
    await open(game());
    act(() => handlers.onStatus!('reconnecting'));
    expect(screen.getByText('Соединение потеряно, переподключаемся…')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).toBeNull();
    vi.mocked(api.getGame).mockResolvedValue({ game: game({ status: 'finished', result: '0-1', endReason: 'timeout' }), moves: [] });
    act(() => handlers.onStatus!('online'));
    act(() => handlers.onConnected!());
    const step = await screen.findByRole('dialog', { name: 'Партия окончена' });
    expect(step).toHaveTextContent('Вы проиграли');
    expect(step).toHaveTextContent('У вас вышло время');
    expect(screen.queryByText('Соединение потеряно, переподключаемся…')).toBeNull();
  });

  it('флаг: у победителя карточка «Вы победили» с причиной, в панели — «Партия окончена»', async () => {
    await open(game());
    expect(screen.queryByRole('dialog', { name: 'Итог партии' })).not.toBeInTheDocument();
    const card = await finish(game({ status: 'finished', result: '1-0', endReason: 'timeout', clock: { w: 25_000, b: 0 } }));
    expect(card).toHaveTextContent('Вы победили');
    expect(card).toHaveTextContent('У соперника вышло время');
    expect(screen.getByText('Партия окончена')).toBeInTheDocument();
    expect(within(card).getByRole('link', { name: 'Новая партия' })).toHaveAttribute('href', '/play');
    // Партия без ходов — разбора нет, главная кнопка — «Реванш» (CHE-76).
    expect(within(card).getByRole('button', { name: 'Реванш' })).toHaveClass('primary');
    expect(screen.queryByRole('button', { name: /Сдаться/ })).not.toBeInTheDocument();
  });

  it('мат: у проигравшего «Вы проиграли · Мат»', async () => {
    await open(game());
    const card = await finish(game({ status: 'finished', result: '0-1', endReason: 'checkmate' }));
    expect(card).toHaveTextContent('Вы проиграли');
    expect(card).toHaveTextContent('Мат');
  });

  it('короткая партия: вместо разбора объяснение, у каждого цвета причина без точности', async () => {
    await open(game());
    const card = await finish(game({ status: 'finished', result: '0-1', endReason: 'resign' }));
    expect(card).toHaveTextContent('Вы сдались');
    expect(card).toHaveTextContent('Партия слишком короткая. Разбор доступен со второго хода белых.');
    for (const c of ['w', 'b']) {
      expect(within(card).getByTestId(`end-accuracy-${c}`)).toHaveTextContent('—');
      expect(within(card).getByTestId(`end-accuracy-why-${c}`)).toHaveTextContent('Слишком мало ходов');
    }
  });

  it('ничья по согласию — тоже карточкой', async () => {
    await open(game());
    const card = await finish(game({ status: 'finished', result: '1/2-1/2', endReason: 'agreement' }));
    expect(card).toHaveTextContent('Ничья');
    expect(card).toHaveTextContent('По согласию');
  });

  it('отменённая партия — карточка «Партия отменена»', async () => {
    await open(game());
    const card = await finish(game({ status: 'aborted', result: '*', endReason: null }));
    expect(card).toHaveTextContent('Партия отменена');
  });

  it('зритель видит, кто победил', async () => {
    vi.mocked(api.me).mockResolvedValue({ ...me, id: 'viewer' });
    vi.mocked(api.getGame).mockResolvedValue({
      game: game({ status: 'finished', result: '0-1', endReason: 'resign' }),
      moves: [],
    });
    render(<OnlineGame gameId="g1" code={null} />);
    const card = await screen.findByRole('dialog', { name: 'Партия окончена' });
    expect(within(card).queryByRole('button', { name: 'Реванш' })).toBeNull();
    expect(card).toHaveTextContent('Победили чёрные');
    expect(card).toHaveTextContent('Сдача');
  });
});

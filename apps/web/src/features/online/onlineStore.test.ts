import type { Game, Move, Profile } from '@chess/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({
  ApiRequestError: class extends Error {
    constructor(
      readonly status: number,
      readonly code: string,
    ) {
      super(code);
    }
  },
  api: {
    me: vi.fn(),
    updateMe: vi.fn(),
    getGame: vi.fn(),
    invite: vi.fn(),
    join: vi.fn(),
    move: vi.fn(),
    abort: vi.fn(),
    resign: vi.fn(),
    draw: vi.fn(),
    rematch: vi.fn(),
  },
}));

import { api, ApiRequestError } from './api';
import { __resetServerOffset, serverNow } from './clock';
import { myColor, useOnlineStore } from './onlineStore';
import { resultText } from './texts';

const NOW = '2026-01-01T00:00:00.000Z';
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const me: Profile = {
  id: 'me',
  username: 'guest_me',
  displayName: 'Игрок #101',
  avatar: 1,
  isGuest: true, email: null, hasPassword: false, hasGoogle: false,
  avatarUrl: null,
  rating: 1200,
  createdAt: '',
};

function game(over: Partial<Game> = {}): Game {
  return {
    id: 'g1',
    mode: 'online',
    status: 'active',
    whiteId: 'me',
    blackId: 'opp',
    white: { id: 'me', username: 'guest_me', displayName: 'Игрок #101', avatar: 1, rating: 1200, isGuest: true },
    black: { id: 'opp', username: 'guest_opp', displayName: 'Игрок #202', avatar: 1, rating: 1200, isGuest: true },
    aiLevel: null,
    timeControl: null,
    clock: null,
    clockRunningSince: null,
    initialFen: START,
    currentFen: START,
    pgn: '',
    result: '*',
    endReason: null,
    inviteCode: 'abc12345',
    drawOfferBy: null,
    rematchOfferBy: null,
    rematchDeclined: false,
    rematchGameId: null,
    createdAt: '',
    updatedAt: '',
    finishedAt: null,
    ...over,
  };
}

const mv = (ply: number, uci: string, san: string): Move => ({
  gameId: 'g1',
  ply,
  uci,
  san,
  fenAfter: '',
  clockMs: null,
  createdAt: '',
});

const mocked = vi.mocked(api);

beforeEach(() => {
  vi.clearAllMocks();
  useOnlineStore.getState().reset();
  mocked.me.mockResolvedValue(me);
});

describe('onlineStore', () => {
  it('участник открывает партию', async () => {
    mocked.getGame.mockResolvedValue({ game: game(), moves: [] });
    await useOnlineStore.getState().open('g1', null);
    const s = useOnlineStore.getState();
    expect(s.phase).toBe('playing');
    expect(myColor(s.game, s.me)).toBe('w');
  });

  it('не участник с кодом видит приглашение, затем входит', async () => {
    mocked.getGame.mockRejectedValue(new ApiRequestError(404, 'not_found', ''));
    mocked.invite.mockResolvedValue({
      gameId: 'g1',
      status: 'waiting',
      creator: { id: 'opp', username: 'guest_opp', displayName: 'Игрок #202', avatar: 1, rating: 1200, isGuest: true },
      creatorColor: 'b',
      timeControl: null,
    });
    await useOnlineStore.getState().open('g1', 'abc12345');
    expect(useOnlineStore.getState().phase).toBe('invite');

    mocked.join.mockResolvedValue(game());
    await useOnlineStore.getState().join();
    expect(mocked.join).toHaveBeenCalledWith('g1', 'abc12345');
    expect(useOnlineStore.getState().phase).toBe('playing');
  });

  it('занятое приглашение — ошибка already_full', async () => {
    mocked.getGame.mockRejectedValue(new ApiRequestError(404, 'not_found', ''));
    mocked.invite.mockResolvedValue({
      gameId: 'g1',
      status: 'active',
      creator: { id: 'opp', username: 'x', displayName: 'Игрок #202', avatar: 1, rating: 1200, isGuest: true },
      creatorColor: 'b',
      timeControl: null,
    });
    await useOnlineStore.getState().open('g1', 'abc12345');
    expect(useOnlineStore.getState()).toMatchObject({ phase: 'error', error: 'already_full' });
  });

  it('ушли, не дождавшись ответа: он ничего не открывает (CHE-266)', async () => {
    let answer!: (v: { game: Game; moves: Move[] }) => void;
    mocked.getGame.mockReturnValueOnce(new Promise((r) => (answer = r)));
    const opening = useOnlineStore.getState().open('g1', null);
    await vi.waitFor(() => expect(mocked.getGame).toHaveBeenCalled());
    useOnlineStore.getState().reset();
    answer({ game: game(), moves: [] });
    await opening;
    expect(useOnlineStore.getState()).toMatchObject({ phase: 'loading', game: null });

    // То же с ходом: партия на прошлом экране не остаётся «идущей».
    mocked.getGame.mockResolvedValue({ game: game(), moves: [] });
    await useOnlineStore.getState().open('g1', null);
    let moved!: (v: { game: Game; move: Move }) => void;
    mocked.move.mockReturnValue(new Promise((r) => (moved = r)));
    const moving = useOnlineStore.getState().move('e2e4');
    useOnlineStore.getState().reset();
    moved({ game: game(), move: mv(1, 'e2e4', 'e4') });
    await moving;
    expect(useOnlineStore.getState()).toMatchObject({ phase: 'loading', game: null, moves: [] });
  });

  it('нет связи при входе по приглашению: экран на месте, повтор входит в ту же партию (CHE-266)', async () => {
    mocked.getGame.mockRejectedValue(new ApiRequestError(404, 'not_found', ''));
    mocked.invite.mockResolvedValue({
      gameId: 'g1',
      status: 'waiting',
      creator: { id: 'opp', username: 'guest_opp', displayName: 'Игрок #202', avatar: 1, rating: 1200, isGuest: true },
      creatorColor: 'b',
      timeControl: null,
    });
    await useOnlineStore.getState().open('g1', 'abc12345');
    mocked.join.mockRejectedValueOnce(new Error('сеть')).mockResolvedValueOnce(game());
    await useOnlineStore.getState().join();
    expect(useOnlineStore.getState()).toMatchObject({ phase: 'invite', error: 'network', busy: false });
    const [first, second] = [useOnlineStore.getState().join(), useOnlineStore.getState().join()];
    await Promise.all([first, second]);
    expect(mocked.join).toHaveBeenCalledTimes(2);
    expect(useOnlineStore.getState()).toMatchObject({ phase: 'playing', error: null });
  });

  it('ход оптимистичный, ответ сервера его подтверждает', async () => {
    mocked.getGame.mockResolvedValue({ game: game(), moves: [] });
    await useOnlineStore.getState().open('g1', null);
    const confirmed = mv(1, 'e2e4', 'e4');
    let resolve!: (v: { game: Game; move: Move }) => void;
    mocked.move.mockReturnValue(new Promise((r) => (resolve = r)));
    const p = useOnlineStore.getState().move('e2e4');
    expect(useOnlineStore.getState().moves).toHaveLength(1);
    expect(mocked.move).toHaveBeenCalledWith('g1', 'e2e4', 1);
    // Событие сокета о собственном ходе приходит раньше ответа — не дублируется.
    useOnlineStore.getState().handleEvent({ type: 'move', move: confirmed, game: { currentFen: '', status: 'active', result: '*', endReason: null, clock: null, clockRunningSince: null }, serverNow: NOW });
    expect(useOnlineStore.getState().moves).toHaveLength(1);
    resolve({ game: game(), move: confirmed });
    await p;
    expect(useOnlineStore.getState().moves).toEqual([confirmed]);
  });

  it('отклонённый ход откатывается через GET', async () => {
    mocked.getGame.mockResolvedValue({ game: game(), moves: [] });
    await useOnlineStore.getState().open('g1', null);
    mocked.move.mockRejectedValue(new ApiRequestError(409, 'stale_ply', ''));
    await useOnlineStore.getState().move('e2e4');
    expect(useOnlineStore.getState().moves).toEqual([]);
    expect(mocked.getGame).toHaveBeenCalledTimes(2);
  });

  it('нелегальный ход не отправляется', async () => {
    mocked.getGame.mockResolvedValue({ game: game(), moves: [] });
    await useOnlineStore.getState().open('g1', null);
    await useOnlineStore.getState().move('e2e5');
    expect(mocked.move).not.toHaveBeenCalled();
  });

  it('события сокета: ход соперника, пропуск, ничья, присутствие, конец', async () => {
    mocked.getGame.mockResolvedValue({ game: game(), moves: [mv(1, 'e2e4', 'e4')] });
    await useOnlineStore.getState().open('g1', null);
    const s = () => useOnlineStore.getState();

    s().handleEvent({ type: 'move', move: mv(2, 'e7e5', 'e5'), game: { currentFen: 'x', status: 'active', result: '*', endReason: null, clock: null, clockRunningSince: null }, serverNow: NOW });
    expect(s().moves.map((m) => m.san)).toEqual(['e4', 'e5']);
    expect(s().game?.currentFen).toBe('x');

    s().handleEvent({ type: 'move', move: mv(5, 'a2a3', 'a3'), game: { currentFen: '', status: 'active', result: '*', endReason: null, clock: null, clockRunningSince: null }, serverNow: NOW });
    expect(mocked.getGame).toHaveBeenCalledTimes(2); // разрыв → сверка

    s().handleEvent({ type: 'draw_offer', by: 'b', serverNow: NOW });
    expect(s().game?.drawOfferBy).toBe('b');
    s().handleEvent({ type: 'draw_declined', by: 'w', serverNow: NOW });
    expect(s().game?.drawOfferBy).toBeNull();

    s().handleEvent({ type: 'presence', status: { w: 'online', b: 'idle' }, serverNow: NOW });
    expect(s().presence).toEqual({ w: 'online', b: 'idle' });

    s().handleEvent({ type: 'game_over', game: game({ status: 'finished', result: '0-1', endReason: 'resign' }), serverNow: NOW });
    expect(s().phase).toBe('over');
    expect(resultText(s().game!, 'w')).toEqual({ title: 'Вы проиграли', detail: 'Вы сдались' });
  });

  it('реконнект: GET заменяет ходы целиком и помечает сверку — сцена ставит позицию без анимации', async () => {
    mocked.getGame.mockResolvedValue({ game: game(), moves: [mv(1, 'e2e4', 'e4')] });
    await useOnlineStore.getState().open('g1', null);
    const opened = useOnlineStore.getState().synced;
    expect(opened).toBeGreaterThan(0);
    expect(useOnlineStore.getState().presence).toBeNull();

    // За время обрыва соперник ответил и мы ещё раз сходили — события пропущены.
    const missed = [mv(1, 'e2e4', 'e4'), mv(2, 'e7e5', 'e5'), mv(3, 'g1f3', 'Nf3')];
    mocked.getGame.mockResolvedValue({ game: game(), moves: missed });
    await useOnlineStore.getState().resync();
    expect(useOnlineStore.getState().moves).toEqual(missed);
    expect(useOnlineStore.getState().synced).toBe(opened + 1);

    // Ход соперника по сокету — обычное событие, не сверка.
    useOnlineStore.getState().handleEvent({ type: 'move', move: mv(4, 'b8c6', 'Nc6'), game: { currentFen: '', status: 'active', result: '*', endReason: null, clock: null, clockRunningSince: null }, serverNow: NOW });
    expect(useOnlineStore.getState().synced).toBe(opened + 1);
  });

  it('serverNow из события сдвигает часы клиента', async () => {
    __resetServerOffset();
    mocked.getGame.mockResolvedValue({ game: game(), moves: [] });
    await useOnlineStore.getState().open('g1', null);
    const ahead = new Date(Date.now() + 60_000).toISOString();
    useOnlineStore.getState().handleEvent({ type: 'presence', status: { w: 'online', b: 'offline' }, serverNow: ahead });
    expect(serverNow() - Date.now()).toBeGreaterThan(59_000);
    __resetServerOffset();
  });
});

describe('onlineStore: реванш (CHE-76)', () => {
  const FINISHED = { status: 'finished' as const, result: '1-0' as const, endReason: 'resign' as const };
  async function finished(over: Partial<Game> = {}) {
    mocked.getGame.mockResolvedValue({ game: game({ ...FINISHED, ...over }), moves: [] });
    await useOnlineStore.getState().open('g1', null);
  }
  const ev = (e: Record<string, unknown>) => useOnlineStore.getState().handleEvent({ serverNow: NOW, ...e } as never);

  it('события rematch_* меняют поля партии; rematch — id новой партии', async () => {
    await finished();
    ev({ type: 'rematch_offer', by: 'b' });
    expect(useOnlineStore.getState().game!.rematchOfferBy).toBe('b');
    ev({ type: 'rematch_cancelled', by: 'b' });
    expect(useOnlineStore.getState().game!.rematchOfferBy).toBeNull();
    ev({ type: 'rematch_offer', by: 'w' });
    ev({ type: 'rematch_declined', by: 'b' });
    expect(useOnlineStore.getState().game).toMatchObject({ rematchOfferBy: null, rematchDeclined: true });
    expect(useOnlineStore.getState().rematchDeclinedBy).toBe('b');
    ev({ type: 'rematch', gameId: 'g2' });
    expect(useOnlineStore.getState().game!.rematchGameId).toBe('g2');
  });

  it('rematch(action) шлёт действие и берёт старую партию из ответа', async () => {
    await finished();
    mocked.rematch.mockResolvedValue(game({ ...FINISHED, rematchOfferBy: 'w' }));
    await useOnlineStore.getState().rematch('offer');
    expect(mocked.rematch).toHaveBeenCalledWith('g1', 'offer');
    expect(useOnlineStore.getState()).toMatchObject({ rematchBusy: false, game: { rematchOfferBy: 'w' } });
  });

  it('свой отказ запоминается как свой', async () => {
    await finished({ rematchOfferBy: 'b' });
    mocked.rematch.mockResolvedValue(game({ ...FINISHED, rematchDeclined: true }));
    await useOnlineStore.getState().rematch('decline');
    expect(useOnlineStore.getState().rematchDeclinedBy).toBe('w');
  });

  it('ошибка (no_offer) — сверка через GET', async () => {
    await finished();
    mocked.rematch.mockRejectedValue(new ApiRequestError(409, 'no_offer', ''));
    mocked.getGame.mockResolvedValue({ game: game({ ...FINISHED, rematchDeclined: true }), moves: [] });
    await useOnlineStore.getState().rematch('accept');
    expect(useOnlineStore.getState()).toMatchObject({ rematchBusy: false, game: { rematchDeclined: true } });
  });
});

describe('«Принять вызов»: повтор и обрыв (CHE-265)', () => {
  const invited = () =>
    useOnlineStore.setState({ ...useOnlineStore.getInitialState(), phase: 'invite', gameId: 'g1', code: 'abc12345', me });
  beforeEach(() => {
    vi.mocked(api.join).mockReset();
    vi.mocked(api.getGame).mockReset();
    invited();
  });

  it('двойное нажатие — один запрос', async () => {
    vi.mocked(api.join).mockResolvedValue(game());
    await Promise.all([useOnlineStore.getState().join(), useOnlineStore.getState().join()]);
    expect(api.join).toHaveBeenCalledTimes(1);
    expect(useOnlineStore.getState()).toMatchObject({ phase: 'playing', busy: false });
  });

  it('обрыв: приглашение на месте, повтор открывает ту же партию вместе со сделанным ходом', async () => {
    vi.mocked(api.join).mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'));
    await useOnlineStore.getState().join();
    expect(useOnlineStore.getState()).toMatchObject({ phase: 'invite', error: 'network', busy: false });
    const g = game({ whiteId: 'opp', blackId: 'me', currentFen: 'after e4' });
    vi.mocked(api.join).mockResolvedValue(g);
    vi.mocked(api.getGame).mockResolvedValue({ game: g, moves: [mv(1, 'e2e4', 'e4')] });
    await useOnlineStore.getState().join();
    await vi.waitFor(() => expect(useOnlineStore.getState().moves).toHaveLength(1));
    expect(useOnlineStore.getState()).toMatchObject({ phase: 'playing', error: null });
  });

  it('ответ пришёл, когда игрок уже ушёл: партию на другом экране не открывает', async () => {
    let answer!: (g: Game) => void;
    vi.mocked(api.join).mockImplementation(() => new Promise((r) => (answer = r)));
    const pending = useOnlineStore.getState().join();
    useOnlineStore.getState().reset();
    answer(game());
    await pending;
    expect(useOnlineStore.getState()).toMatchObject({ phase: 'loading', game: null });
  });
});

describe('ссылка-приглашение: причина и повтор (CHE-288)', () => {
  const notFound = () => new ApiRequestError(404, 'not_found', '');
  const preview = (status: Game['status'], closeReason?: 'cancelled' | 'expired' | null) => ({
    gameId: 'g1', status, creatorColor: 'b' as const, timeControl: null, closeReason,
    creator: { id: 'opp', username: 'guest_opp', displayName: 'Игрок #202', avatar: 1 as const, rating: 1200, isGuest: true },
  });
  const open = () => useOnlineStore.getState().open('g1', 'abc12345');
  const state = () => useOnlineStore.getState();

  it.each([
    ['aborted', 'expired', 'expired'],
    ['aborted', 'cancelled', 'cancelled'],
    ['aborted', undefined, 'aborted'], // прежний сервер причину не называет
    ['active', null, 'already_full'],
  ] as const)('%s, %s → %s', async (status, reason, error) => {
    mocked.getGame.mockRejectedValue(notFound());
    mocked.invite.mockResolvedValue(preview(status, reason));
    await open();
    expect(state()).toMatchObject({ phase: 'error', error });
  });

  it('пока друг читал приглашение, автор его отменил: принятие показывает отмену, а не «занято»', async () => {
    mocked.getGame.mockRejectedValue(notFound());
    mocked.invite.mockResolvedValueOnce(preview('waiting')).mockResolvedValue(preview('aborted', 'cancelled'));
    await open();
    mocked.join.mockRejectedValue(new ApiRequestError(409, 'already_full', ''));
    await state().join();
    expect(state()).toMatchObject({ phase: 'error', error: 'cancelled', busy: false });
  });

  it('обрыв при открытии: экран ошибки стоит до ответа, повтор открывает приглашение', async () => {
    mocked.getGame.mockRejectedValueOnce(new TypeError('Failed to fetch')).mockRejectedValue(notFound());
    mocked.invite.mockResolvedValue(preview('waiting'));
    await open();
    expect(state()).toMatchObject({ phase: 'error', error: 'network' });
    const again = state().retry();
    expect(state()).toMatchObject({ phase: 'error', busy: true });
    await again;
    expect(state()).toMatchObject({ phase: 'invite', error: null, busy: false });
  });

  it('ответ на принятие потерялся: приглашение на экране, повтор возвращает в начатую партию', async () => {
    mocked.getGame.mockRejectedValueOnce(notFound());
    mocked.invite.mockResolvedValue(preview('waiting'));
    await open();
    mocked.join.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await state().join();
    expect(state()).toMatchObject({ phase: 'invite', error: 'network', busy: false });
    // Повторный `join` участника — та же партия (контракт §3).
    mocked.join.mockResolvedValue(game({ whiteId: 'opp', blackId: 'me' }));
    await state().join();
    expect(state()).toMatchObject({ phase: 'playing', error: null, busy: false });
  });

  it('автор отменяет: друг успел войти — партия, обрыв — приглашение на месте и можно повторить', async () => {
    const waiting = game({ status: 'waiting', blackId: null, black: null });
    mocked.getGame.mockResolvedValue({ game: waiting, moves: [] });
    await open();
    expect(state().phase).toBe('waiting');

    mocked.abort.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    await state().abort();
    expect(state()).toMatchObject({ phase: 'waiting', abortFailed: true, busy: false });

    mocked.abort.mockRejectedValueOnce(new ApiRequestError(403, 'forbidden', ''));
    mocked.getGame.mockResolvedValue({ game: game(), moves: [] });
    await state().abort();
    expect(state()).toMatchObject({ phase: 'playing', abortFailed: false, busy: false });
  });
});

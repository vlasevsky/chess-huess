import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  AI_LEVEL_NAMES,
  AI_LEVELS,
  AVATAR_IDS,
  CHALLENGE_ACTIONS,
  CHALLENGE_CLOSE_REASONS,
  CHALLENGE_TTL_MS,
  DISPLAY_NAME_MAX_LENGTH,
  FIRST_MOVE_TIMEOUT_MS,
  IDLE_AFTER_MS,
  ACTIVITY_THROTTLE_MS,
  INVITE_CLOSE_REASONS,
  INVITE_TTL_MS,
  PRESENCE_STATUSES,
  REACTION_IDS,
  REACTION_LABELS,
  gameReactionDestination,
  isReactionId,
  SERVER_NOW_HEADER,
  TIME_CONTROL_PRESETS,
  RATED_TIME_CONTROLS,
  RATING_PROVISIONAL_GAMES,
  SEARCH_OFFLINE_TIMEOUT_MS,
  gameActivityDestination,
  isAvatarId,
  isValidDisplayName,
  timeControlLabel,
  API_ERROR_CODES,
  COLORS,
  CONTRACT_VERSION,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  USERNAME_PATTERN,
  END_REASONS,
  GAME_MODES,
  GAME_RESULTS,
  GAME_STATUSES,
  MOVE_CLASSES,
  PLAYER_OUTCOMES,
  REMATCH_ACTIONS,
  SAVED_GAME_MAX_PLIES,
  FRIEND_ACTIONS,
  FRIEND_RELATIONS,
  FRIEND_REQUEST_POLICIES,
  HISTORY_VISIBILITIES,
  PLAYER_SEARCH_MIN_LENGTH,
  gameTopic,
  playerPath,
  playerTopic,
  invitePath,
  type Analysis,
  type ApiEndpoints,
  type AppConfig,
  type AvatarId,
  type Eval,
  type Game,
  type GameEvent,
  type OpeningInfo,
  type PlayerEventType,
  type PlayerInfo,
  type PublicProfile,
  type PlayerStats,
  type PresenceStatus,
  type Profile,
  type SaveGameRequest,
  type SearchWindow,
  type GameEventType,
} from '../src/index.js';

const doc = readFileSync(fileURLToPath(new URL('../../../docs/contract.md', import.meta.url)), 'utf8');

/** Достаёт значения строкового union-типа `type Name = 'a' | 'b' ...;` из контракта. */
function unionFromDoc(name: string): string[] {
  const m = doc.match(new RegExp(`type ${name} =([^;]+);`));
  if (!m?.[1]) throw new Error(`type ${name} не найден в docs/contract.md`);
  return [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]!);
}

describe('перечисления совпадают с docs/contract.md', () => {
  it.each([
    ['Color', COLORS],
    ['GameMode', GAME_MODES],
    ['GameStatus', GAME_STATUSES],
    ['GameResult', GAME_RESULTS],
    ['EndReason', END_REASONS],
    ['MoveClass', MOVE_CLASSES],
    ['PresenceStatus', PRESENCE_STATUSES],
    ['ReactionId', REACTION_IDS],
    ['PlayerOutcome', PLAYER_OUTCOMES],
    ['FriendRelation', FRIEND_RELATIONS],
    ['FriendAction', FRIEND_ACTIONS],
    ['ChallengeAction', CHALLENGE_ACTIONS],
    ['ChallengeCloseReason', CHALLENGE_CLOSE_REASONS],
    ['InviteCloseReason', INVITE_CLOSE_REASONS],
    ['HistoryVisibility', HISTORY_VISIBILITIES],
    ['FriendRequestPolicy', FRIEND_REQUEST_POLICIES],
  ] as const)('%s', (name, values) => {
    expect([...values]).toEqual(unionFromDoc(name));
  });

  it.each([
    ['AiLevel', AI_LEVELS],
    ['AvatarId', AVATAR_IDS],
  ] as const)('%s', (name, values) => {
    const m = doc.match(new RegExp(`type ${name} = ([^;]+);`));
    expect(m?.[1]?.split('|').map((s) => Number(s.trim()))).toEqual([...values]);
  });

  it('имена уровней ИИ — как в таблице §5', () => {
    const section = doc.split('## 5.')[1]!.split('## 6.')[0]!;
    const rows = [...section.matchAll(/^\| (\d) \| ([^|]+) \|/gm)].map((m) => [Number(m[1]), m[2]!.trim()]);
    expect(rows).toEqual(AI_LEVELS.map((l) => [l, AI_LEVEL_NAMES[l]]));
  });

  it('пресеты контроля времени', () => {
    const labels = TIME_CONTROL_PRESETS.map(timeControlLabel);
    expect(labels).toEqual(['1+1', '3+2', '5+0', '10+0']);
    const line = doc.split('\n').find((l) => l.startsWith('Пресеты контроля времени'))!;
    for (const l of labels) expect(line).toContain(`\`${l}\``);
  });

  it('таймеры и лимиты из документа', () => {
    expect(doc).toContain(`за ${FIRST_MOVE_TIMEOUT_MS / 1000} с`);
    expect(doc).toContain(`живёт ${INVITE_TTL_MS / 3_600_000} часа`);
    expect(doc).toContain(`за последние ${IDLE_AFTER_MS / 1000} с`);
    expect(doc).toContain(`не чаще раза в ${ACTIVITY_THROTTLE_MS / 1000} с`);
    expect(doc).toContain(`1–${DISPLAY_NAME_MAX_LENGTH} символов после trim`);
    expect(doc).toContain(`\`${SERVER_NOW_HEADER}: ISODate\``);
    expect(doc).toContain('`SEND /app/games/{gameId}/activity`');
    expect(gameActivityDestination('g1')).toBe('/app/games/g1/activity');
  });

  it('эмоции: ровно три, фразы и адрес из документа', () => {
    expect(REACTION_LABELS).toEqual({ gl: 'Удачи!', wow: 'Вау!', oops: 'Упс!' });
    for (const id of REACTION_IDS) expect(doc).toContain(`| \`${id}\` | ${REACTION_LABELS[id]} |`);
    expect(doc).toContain('`SEND /app/games/{gameId}/reaction`');
    expect(gameReactionDestination('g1')).toBe('/app/games/g1/reaction');
    expect(isReactionId('wow')).toBe(true);
    expect(isReactionId('gg')).toBe(false);
  });

  it('isAvatarId: целые 1–20', () => {
    for (const ok of [1, 3, 4, 20]) expect(isAvatarId(ok), String(ok)).toBe(true);
    for (const bad of [0, 21, -1, 1.5, NaN, '4', null, undefined]) expect(isAvatarId(bad), String(bad)).toBe(false);
    expectTypeOf<1 | 3 | 4 | 20>().toExtend<AvatarId>();
    expectTypeOf<0>().not.toExtend<AvatarId>();
    expectTypeOf<21>().not.toExtend<AvatarId>();
    expect(doc).toContain('целое число 1–20, по умолчанию 1');
  });

  it('isValidDisplayName', () => {
    expect(isValidDisplayName('  Игрок #482  ')).toBe(true);
    expect(isValidDisplayName('Ёжик 🦔')).toBe(true);
    expect(isValidDisplayName('a'.repeat(16))).toBe(true);
    expect(isValidDisplayName('a'.repeat(17))).toBe(false);
    expect(isValidDisplayName('   ')).toBe(false);
    expect(isValidDisplayName('a\u0007b')).toBe(false);
  });

  it('коды ошибок API — ровно те, что в таблице §3', () => {
    const section = doc.split('## 3.')[1]!.split('## 4.')[0]!;
    const rows = section.split('\n').filter((l) => l.startsWith('| `'));
    const codes = new Set(
      rows.flatMap((r) => {
        const lastCell = r.split('|').at(-2) ?? '';
        return [...lastCell.matchAll(/`([a-z_]+)`/g)].map((x) => x[1]!);
      }),
    );
    // Коды, описанные в тексте §3 вне таблицы (например, 401 `unauthorized`).
    for (const m of section.matchAll(/HTTP \d{3} `([a-z_]+)`/g)) codes.add(m[1]!);
    expect(new Set(API_ERROR_CODES)).toEqual(codes);
  });

  it('версия пакета совпадает с версией документа', () => {
    expect(doc).toMatch(new RegExp(`черновик v${CONTRACT_VERSION.replace('.', '\\.')}\\)`));
  });

  it('правила валидации регистрации', () => {
    expect(doc).toContain(`\`${USERNAME_PATTERN.source}\``);
    expect(doc).toContain(`${PASSWORD_MIN_LENGTH}–${PASSWORD_MAX_LENGTH} символа`);
    expect(USERNAME_PATTERN.test('wizard_42')).toBe(true);
    expect(USERNAME_PATTERN.test('ab')).toBe(false);
  });

  it('эндпоинты — ровно те, что в таблице §3', () => {
    const section = doc.split('## 3.')[1]!.split('## 4.')[0]!;
    const endpoints = [...section.matchAll(/^\| `(GET|POST|PUT|PATCH|DELETE)\s+(\S+)`/gm)].map(
      (m) => `${m[1]} ${m[2]!.split('?')[0]}`,
    );
    const keys: (keyof ApiEndpoints)[] = [
      'POST /auth/guest',
      'POST /auth/register',
      'POST /auth/login',
      'POST /auth/google',
      'POST /auth/refresh',
      'POST /auth/logout',
      'GET /me',
      'PATCH /me',
      'POST /me/google',
      'POST /games',
      'GET /games/{id}/invite',
      'POST /games/{id}/join',
      'POST /games/{id}/abort',
      'POST /games/{id}/moves',
      'POST /games/{id}/resign',
      'POST /games/{id}/draw',
      'POST /games/{id}/takeback',
      'POST /games/{id}/rematch',
      'PUT /games/{id}',
      'GET /games/{id}',
      'GET /me/games',
      'GET /me/stats',
      'GET /players',
      'GET /players/{id}',
      'GET /players/{id}/games',
      'GET /me/friends',
      'POST /me/friends/{playerId}',
      'POST /me/challenges',
      'POST /me/challenges/{id}',
      'GET /me/privacy',
      'PATCH /me/privacy',
      'GET /me/progress',
      'POST /me/progress/actions',
      'GET /me/checks',
      'POST /me/progress/import/preview',
      'POST /me/progress/import',
      'GET /me/settings',
      'PATCH /me/settings',
      'DELETE /me',
      'GET /config',
      'GET /me/search',
      'POST /me/search',
      'DELETE /me/search',
      'PUT /games/{id}/analysis',
      'GET /games/{id}/analysis',
    ];
    expect(new Set(keys)).toEqual(new Set(endpoints));
  });

  it('типы событий WebSocket', () => {
    const block = doc.split('type GameEvent = (')[1]!.split(') & {')[0]!;
    const types = [...block.matchAll(/type: '([a-z_]+)'/g)].map((m) => m[1]);
    const ours: GameEventType[] = [
      'move',
      'joined',
      'draw_offer',
      'draw_declined',
      'takeback_offer',
      'takeback_cancelled',
      'takeback_declined',
      'takeback',
      'game_over',
      'presence',
      'rematch_offer',
      'rematch_cancelled',
      'rematch_declined',
      'rematch',
      'reaction',
    ];
    expect(ours).toEqual(types);
  });
});

describe('друзья и вызовы', () => {
  it('события личного канала', () => {
    const block = doc.split('type PlayerEvent = (')[1]!.split(') & {')[0]!;
    const types = [...block.matchAll(/type: '([a-z_]+)'/g)].map((m) => m[1]);
    const ours: PlayerEventType[] = [
      'friends_changed',
      'friend_online',
      'challenge_closed',
      'search_changed',
      'match_found',
      'progress_changed',
      'settings_changed',
    ];
    expect(ours).toEqual(types);
  });

  it('адреса и сроки из документа', () => {
    expect(playerTopic('p1')).toBe('/topic/players/p1');
    expect(playerPath('p1')).toBe('/player/p1');
    expect(doc).toContain('`/topic/players/{playerId}`');
    expect(doc).toContain('`/player/{id}`');
    expect(doc).toContain(`Действует ${CHALLENGE_TTL_MS / 60_000} минут`);
    expect(doc).toContain(`от ${PLAYER_SEARCH_MIN_LENGTH} до 20 символов`);
  });

  it('чужой профиль не раскрывает почту', () => {
    expectTypeOf<PublicProfile>().not.toHaveProperty('email');
    expectTypeOf<PublicProfile['player']>().toEqualTypeOf<PlayerInfo>();
  });
});

describe('типы', () => {
  it('Eval — дискриминированный union', () => {
    expectTypeOf<Eval>().toEqualTypeOf<{ type: 'cp'; value: number } | { type: 'mate'; value: number }>();
  });

  it('событие move несёт срез партии с часами', () => {
    type MoveEvent = Extract<GameEvent, { type: 'move' }>;
    expectTypeOf<MoveEvent['game']>().toEqualTypeOf<
      Pick<Game, 'currentFen' | 'status' | 'result' | 'endReason' | 'clock' | 'clockRunningSince' | 'ratingChange'>
    >();
    expect(doc).toContain("'endReason' | 'clock' | 'clockRunningSince' | 'ratingChange'>");
  });

  it('каждое событие несёт serverNow', () => {
    expectTypeOf<GameEvent['serverNow']>().toEqualTypeOf<string>();
    expect(doc).toContain(') & { serverNow: ISODate };');
  });

  it('presence — статусы обоих цветов', () => {
    type PresenceEvent = Extract<GameEvent, { type: 'presence' }>;
    expectTypeOf<PresenceEvent['status']>().toEqualTypeOf<{ w: PresenceStatus; b: PresenceStatus }>();
  });

  it('поля часов и профиля в Game/Profile/PlayerInfo', () => {
    expectTypeOf<Game['clock']>().toEqualTypeOf<{ w: number; b: number } | null>();
    expectTypeOf<Game['clockRunningSince']>().toEqualTypeOf<string | null>();
    expectTypeOf<PlayerInfo['avatar']>().toEqualTypeOf<AvatarId>();
    expectTypeOf<Profile['displayName']>().toEqualTypeOf<string>();
    for (const f of ['clock: {', 'clockRunningSince: ISODate | null', 'displayName: string', 'avatar: AvatarId'])
      expect(doc).toContain(f);
  });

  it('аккаунт: способы входа видны только в Profile, не в PlayerInfo', () => {
    expectTypeOf<Profile['email']>().toEqualTypeOf<string | null>();
    expectTypeOf<Profile['hasGoogle']>().toEqualTypeOf<boolean>();
    expectTypeOf<PlayerInfo>().not.toHaveProperty('email');
    for (const f of ['email: string | null', 'hasPassword: boolean', 'hasGoogle: boolean', 'created: boolean'])
      expect(doc).toContain(f);
  });

  it('ошибки эндпоинта — подмножество кодов', () => {
    expectTypeOf<ApiEndpoints['POST /games/{id}/moves']['errors']>().toEqualTypeOf<
      'not_your_turn' | 'illegal_move' | 'stale_ply' | 'game_over'
    >();
  });

  it('реванш: поля Game, действия, событие и ошибки', () => {
    expectTypeOf<Game['rematchOfferBy']>().toEqualTypeOf<'w' | 'b' | null>();
    expectTypeOf<Game['rematchDeclined']>().toEqualTypeOf<boolean>();
    expectTypeOf<Game['rematchGameId']>().toEqualTypeOf<string | null>();
    for (const f of ['rematchOfferBy: Color | null', 'rematchDeclined: boolean', 'rematchGameId: UUID | null'])
      expect(doc).toContain(f);
    expect(doc).toContain(`{ action: ${REMATCH_ACTIONS.map((a) => `'${a}'`).join(' \\| ')} }`);
    type RematchEvent = Extract<GameEvent, { type: 'rematch' }>;
    expectTypeOf<RematchEvent['gameId']>().toEqualTypeOf<string>();
    expectTypeOf<ApiEndpoints['POST /games/{id}/rematch']['errors']>().toEqualTypeOf<
      'no_offer' | 'game_not_finished' | 'rematch_declined' | 'forbidden'
    >();
  });

  it('история: сохранение партии с ИИ, фильтры и статистика', () => {
    expectTypeOf<Game['finishedAt']>().toEqualTypeOf<string | null>();
    expectTypeOf<SaveGameRequest['moves']>().toEqualTypeOf<string[]>();
    expectTypeOf<PlayerStats['online']>().toEqualTypeOf<PlayerStats['vsAi']>();
    for (const f of [
      'finishedAt: ISODate | null',
      `1–${SAVED_GAME_MAX_PLIES} полуходов`,
      'interface PlayerStats { online: ScoreLine; vsAi: ScoreLine }',
    ])
      expect(doc).toContain(f);
  });

  it('рейтинговая игра: контроли, калибровка, срок поиска', () => {
    for (const tc of RATED_TIME_CONTROLS) expect(TIME_CONTROL_PRESETS).toContainEqual(tc);
    const line = doc.split('\n').find((l) => l.startsWith('- **Поиск:** `timeControl`'))!;
    expect([...line.matchAll(/`(\d+\+\d+)`/g)].map((m) => m[1])).toEqual(RATED_TIME_CONTROLS.map(timeControlLabel));
    expect(doc).toContain(`пока рейтинговых партий меньше ${RATING_PROVISIONAL_GAMES}`);
    expect(doc).toContain(`дольше ${SEARCH_OFFLINE_TIMEOUT_MS / 1000} с`);
  });

  it('окно поиска: правило отдаёт сервер, поле необязательное', () => {
    expectTypeOf<AppConfig>().toEqualTypeOf<{ rated: boolean; searchWindow?: SearchWindow }>();
    expectTypeOf<SearchWindow>().toEqualTypeOf<{ start: number; step: number; everyMs: number; max: number }>();
    for (const f of [
      'searchWindow?: SearchWindow;',
      'interface SearchWindow { start: number; step: number; everyMs: number; max: number }',
      '`min(max, start + floor(ждём / everyMs) × step)`',
    ])
      expect(doc).toContain(f);
  });

  it('рейтинг: точность наружу не отдаётся, ИИ-игрок не помечен', () => {
    expectTypeOf<PlayerInfo>().not.toHaveProperty('ratingDeviation');
    expectTypeOf<PlayerInfo>().not.toHaveProperty('isBot');
    expectTypeOf<Game['ratingChange']>().toEqualTypeOf<
      { w: { before: number; after: number }; b: { before: number; after: number } } | null | undefined
    >();
  });

  it('gameTopic', () => {
    expect(gameTopic('abc')).toBe('/topic/games/abc');
  });

  it('Analysis.opening и 11 классов ходов', () => {
    expect(MOVE_CLASSES).toHaveLength(11);
    expectTypeOf<Analysis['opening']>().toEqualTypeOf<OpeningInfo | undefined>();
    expect(doc).toContain('opening?: OpeningInfo;');
    expect(doc).toContain('multiPv?: number;');
    expect(doc).toContain('secondBestEp?: number;');
  });

  it('invitePath совпадает с форматом ссылки из документа', () => {
    expect(doc).toContain('`/play/{id}?code={inviteCode}`');
    expect(invitePath('g1', 'abc12345')).toBe('/play/g1?code=abc12345');
  });
});

import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  AI_LEVELS,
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
  gameTopic,
  invitePath,
  type ApiEndpoints,
  type Eval,
  type Game,
  type GameEvent,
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
  ] as const)('%s', (name, values) => {
    expect([...values]).toEqual(unionFromDoc(name));
  });

  it('AiLevel', () => {
    const m = doc.match(/type AiLevel = ([^;]+);/);
    expect(m?.[1]?.split('|').map((s) => Number(s.trim()))).toEqual([...AI_LEVELS]);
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
    const endpoints = [...section.matchAll(/^\| `(GET|POST|PUT|DELETE)\s+(\S+)`/gm)].map(
      (m) => `${m[1]} ${m[2]!.split('?')[0]}`,
    );
    const keys: (keyof ApiEndpoints)[] = [
      'POST /auth/guest',
      'POST /auth/register',
      'POST /auth/login',
      'POST /auth/refresh',
      'GET /me',
      'POST /games',
      'GET /games/{id}/invite',
      'POST /games/{id}/join',
      'POST /games/{id}/abort',
      'POST /games/{id}/moves',
      'POST /games/{id}/resign',
      'POST /games/{id}/draw',
      'PUT /games/{id}',
      'GET /games/{id}',
      'GET /me/games',
      'PUT /games/{id}/analysis',
      'GET /games/{id}/analysis',
    ];
    expect(new Set(keys)).toEqual(new Set(endpoints));
  });

  it('типы событий WebSocket', () => {
    const block = doc.split('type GameEvent =')[1]!.split('```')[0]!;
    const types = [...block.matchAll(/type: '([a-z_]+)'/g)].map((m) => m[1]);
    const ours: GameEventType[] = ['move', 'joined', 'draw_offer', 'draw_declined', 'game_over', 'presence'];
    expect(ours).toEqual(types);
  });
});

describe('типы', () => {
  it('Eval — дискриминированный union', () => {
    expectTypeOf<Eval>().toEqualTypeOf<{ type: 'cp'; value: number } | { type: 'mate'; value: number }>();
  });

  it('событие move несёт срез партии', () => {
    type MoveEvent = Extract<GameEvent, { type: 'move' }>;
    expectTypeOf<MoveEvent['game']>().toEqualTypeOf<
      Pick<Game, 'currentFen' | 'status' | 'result' | 'endReason'>
    >();
  });

  it('ошибки эндпоинта — подмножество кодов', () => {
    expectTypeOf<ApiEndpoints['POST /games/{id}/moves']['errors']>().toEqualTypeOf<
      'not_your_turn' | 'illegal_move' | 'stale_ply' | 'game_over'
    >();
  });

  it('gameTopic', () => {
    expect(gameTopic('abc')).toBe('/topic/games/abc');
  });

  it('invitePath совпадает с форматом ссылки из документа', () => {
    expect(doc).toContain('`/play/{id}?code={inviteCode}`');
    expect(invitePath('g1', 'abc12345')).toBe('/play/g1?code=abc12345');
  });
});

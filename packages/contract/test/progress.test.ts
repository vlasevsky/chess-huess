import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, expectTypeOf, it } from 'vitest';
import {
  AI_LEVEL_MONSTERS,
  ALBUM_STEP_REWARDS,
  ALBUM_STEPS,
  AVATAR_IDS,
  BACKGROUND_SKIN_IDS,
  BOARD_SKIN_IDS,
  BONUS_DAYS,
  BONUS_REWARDS,
  BRAIN_REASONS,
  BRILLIANT_MONSTER,
  FIRST_MONSTER,
  FRIEND_MONSTER,
  IMPORT_BRAINS_MAX,
  IMPORT_STATUSES,
  IMPORT_UNKNOWN_BRAINS_MAX,
  MONSTER_PRICE,
  MOVE_CHECK_PRICES,
  MOVE_TIME_MAX_MS,
  NOTATION_STYLES,
  PIECE_SET_IDS,
  PIECE_SKIN_IDS,
  PUZZLE_DIFFICULTIES,
  PUZZLE_REWARDS,
  QUEST_IDS,
  QUEST_REWARDS,
  SECRET_MONSTERS,
  SKIN_CATEGORIES,
  SKIN_PRICES,
  START_BRAINS,
  TAKEBACKS_MAX,
  moveCheckPrice,
  previewGuestImport,
  type AccountSettings,
  type AvatarId,
  type BonusDay,
  type Game,
  type GuestImport,
  type GuestProgress,
  type ImportAccount,
  type Move,
  type ProgressActionType,
  type SaveGameRequest,
  type SkinRef,
} from '../src/index.js';

const read = (path: string) => readFileSync(fileURLToPath(new URL(`../../../${path}`, import.meta.url)), 'utf8');
const doc = read('docs/contract.md');
const rawUnion = (name: string) => doc.match(new RegExp(`type ${name} =([^;]+);`))![1]!;
const row = (start: string) => doc.split('\n').find((l) => l.startsWith(`| ${start}`))!;

interface FixtureGuest {
  balance: number;
  startBalance: 50 | 100 | null;
  testGranted: number;
  testUnknown: boolean;
  monsters: AvatarId[];
  skins: SkinRef[];
  bonusDay: BonusDay;
}
const fixture = JSON.parse(read('fixtures/guest-import.json')) as {
  defaults: { guest: FixtureGuest; account: ImportAccount };
  cases: { name: string; guest: Partial<FixtureGuest>; account: Partial<ImportAccount>; expect: GuestImport }[];
};

const guestOf = ({ balance, startBalance, testGranted, testUnknown, monsters, skins, bonusDay }: FixtureGuest): GuestProgress => ({
  brains: { balance, startBalance, testGranted, testUnknown },
  monsters,
  albumRewards: [],
  skins: { owned: skins, equipped: { board: 'cyan', pieces: 'fluffy', background: 'light' } },
  dailyBonus: { day: bonusDay, lastClaimDate: null },
  quests: { date: null, done: [], claimed: [] },
  dailyPuzzle: { date: null, difficulty: null, hintUsed: false, solved: false },
});

describe('перенос прогресса гостя', () => {
  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_, c) => {
    const guest = guestOf({ ...fixture.defaults.guest, ...c.guest });
    expect(previewGuestImport(guest, { ...fixture.defaults.account, ...c.account })).toEqual(c.expect);
  });

  it('лимиты и статусы из документа', () => {
    expect(doc).toContain(`\`balance − testGranted − startBalance\`, от 0 до ${IMPORT_BRAINS_MAX}`);
    expect(doc).toContain(`\`balance − testGranted\`, от 0 до ${IMPORT_UNKNOWN_BRAINS_MAX} | 0 |`);
  });
});

describe('прогресс совпадает с docs/contract.md', () => {
  it.each([
    ['SkinCategory', SKIN_CATEGORIES],
    ['BoardSkinId', BOARD_SKIN_IDS],
    ['PieceSkinId', PIECE_SKIN_IDS],
    ['BackgroundSkinId', BACKGROUND_SKIN_IDS],
    ['QuestId', QUEST_IDS],
    ['PuzzleDifficulty', PUZZLE_DIFFICULTIES],
    ['BrainReason', BRAIN_REASONS],
    ['ImportStatus', IMPORT_STATUSES],
    ['NotationStyle', NOTATION_STYLES],
    ['PieceSetId', PIECE_SET_IDS],
  ] as const)('%s', (name, values) => {
    expect([...rawUnion(name).matchAll(/'([^']+)'/g)].map((m) => m[1])).toEqual([...values]);
  });

  it.each([
    ['AlbumStep', ALBUM_STEPS],
    ['BonusDay', BONUS_DAYS],
  ] as const)('%s', (name, values) => {
    expect(rawUnion(name).split('|').map(Number)).toEqual([...values]);
  });

  it('действия: одни и те же в типе, в таблице и в документе', () => {
    const block = doc.split('type ProgressAction =')[1]!.split('interface ProgressActionRequest')[0]!;
    const inDoc = [...block.matchAll(/type: '([a-z_]+)'/g)].map((m) => m[1]!);
    const ours: Record<ProgressActionType, true> = {
      claim_bonus: true,
      claim_quest: true,
      claim_album_reward: true,
      choose_puzzle: true,
      use_puzzle_hint: true,
      solve_puzzle: true,
      buy_skin: true,
      equip_skin: true,
      buy_monster: true,
      pay_check: true,
      brilliant_move: true,
      mark_seen: true,
    };
    expect(inDoc).toEqual(Object.keys(ours));
    for (const a of inDoc) expect(row(`\`${a}\` |`), a).toBeDefined();
  });

  it('цены и награды — как в таблице', () => {
    const skins = (prices: Record<string, number | null>) =>
      Object.entries(prices).map(([id, p]) => (p === null ? `\`${id}\` — за` : `\`${id}\` ${p}`));
    for (const s of skins(SKIN_PRICES.board)) expect(row('Доски')).toContain(s);
    for (const s of skins(SKIN_PRICES.pieces)) expect(row('Фигуры')).toContain(s);
    for (const s of skins(SKIN_PRICES.background)) expect(row('Фоны')).toContain(s);
    expect(row('Случайный монстр')).toContain(`| ${MONSTER_PRICE} |`);
    expect(row('Проверка хода')).toContain(`${MOVE_CHECK_PRICES.slice(0, -1).join(', ')}, дальше ${MOVE_CHECK_PRICES.at(-1)}`);
    expect(row('Подарок дня')).toContain(Object.values(BONUS_REWARDS).map((n) => `+${n}`).join(', '));
    expect(row('Задачи `win`')).toContain(`+${QUEST_REWARDS.win} и +${QUEST_REWARDS.friend}`);
    for (const d of PUZZLE_DIFFICULTIES) expect(row('Задача дня')).toContain(`\`${d}\` +${PUZZLE_REWARDS[d]}`);
    expect(ALBUM_STEP_REWARDS[5]).toEqual({ brains: 50 });
    expect(row('5 монстров')).toContain('+50');
    expect(doc).toContain(`${START_BRAINS} мозгов (\`start\`)`);
    expect(doc).toContain(`Секретные монстры: ${SECRET_MONSTERS.join(', ')}.`);
  });

  it('каждый монстр альбома открывается ровно одним способом', () => {
    const all = [FIRST_MONSTER, FRIEND_MONSTER, BRILLIANT_MONSTER, ...Object.values(AI_LEVEL_MONSTERS), ...SECRET_MONSTERS];
    expect(all.sort((a, b) => a - b)).toEqual([...AVATAR_IDS]);
  });

  it('цена проверки хода растёт до последней', () => {
    expect([0, 1, 2, 3, 4, 5, 6, 50].map(moveCheckPrice)).toEqual([0, 1, 3, 5, 7, 10, 10, 10]);
  });
});

describe('настройки и партия против ИИ', () => {
  it('звука в общих настройках нет', () => {
    expectTypeOf<AccountSettings>().not.toHaveProperty('sound');
  });

  it('время ходов и отмены необязательны: старые записи и клиенты читаются', () => {
    expectTypeOf<SaveGameRequest['moveTimesMs']>().toEqualTypeOf<number[] | undefined>();
    expectTypeOf<SaveGameRequest['takebacks']>().toEqualTypeOf<number | undefined>();
    expectTypeOf<Move['timeMs']>().toEqualTypeOf<number | null | undefined>();
    expectTypeOf<Game['takebacks']>().toEqualTypeOf<number | null | undefined>();
    for (const f of ['moveTimesMs?: number[];', 'takebacks?: number;', 'timeMs?: number | null;', 'takebacks?: number | null;'])
      expect(doc).toContain(f);
    expect(doc).toContain(`до ${MOVE_TIME_MAX_MS.toLocaleString('ru-RU').replace(/\s/g, ' ')} (24 часа`);
    expect(doc).toContain(`целое 0–${TAKEBACKS_MAX}`);
  });
});

/**
 * Прогресс аккаунта, перенос прогресса гостя и общие настройки. Источник истины — docs/contract.md §3,
 * «Прогресс игрока». Цены и награды здесь — те, по которым считает сервер; веб-каталоги обязаны с ними совпадать.
 */
import type { AiLevel, AvatarId, FEN, ISODate, MoveClass, UCI, UUID } from './index';

/** Местная дата игрока `YYYY-MM-DD`. */
export type LocalDate = string;

// ───────────────────────── Каталоги и цены ─────────────────────────

/** Стартовый баланс нового аккаунта. */
export const START_BRAINS = 50;

export const SKIN_CATEGORIES = ['board', 'pieces', 'background'] as const;
export type SkinCategory = (typeof SKIN_CATEGORIES)[number];
export const BOARD_SKIN_IDS = ['cyan', 'classic', 'magic', 'factory', 'stickers'] as const;
export type BoardSkinId = (typeof BOARD_SKIN_IDS)[number];
export const PIECE_SKIN_IDS = ['fluffy', 'workers', 'aliens', 'dragons', 'album'] as const;
export type PieceSkinId = (typeof PIECE_SKIN_IDS)[number];
export const BACKGROUND_SKIN_IDS = ['light', 'lab', 'space', 'castle', 'album'] as const;
export type BackgroundSkinId = (typeof BACKGROUND_SKIN_IDS)[number];

export type SkinRef =
  | { category: 'board'; id: BoardSkinId }
  | { category: 'pieces'; id: PieceSkinId }
  | { category: 'background'; id: BackgroundSkinId };

export interface EquippedSkins {
  board: BoardSkinId;
  pieces: PieceSkinId;
  background: BackgroundSkinId;
}

/** Цена в мозгах. `0` — есть у всех с начала, `null` — не продаётся: награда альбома. */
export const SKIN_PRICES = {
  board: { cyan: 0, classic: 50, magic: 100, factory: 200, stickers: null },
  pieces: { fluffy: 0, workers: 100, aliens: 200, dragons: 300, album: null },
  background: { light: 0, lab: 75, space: 150, castle: 350, album: null },
} as const satisfies {
  board: Record<BoardSkinId, number | null>;
  pieces: Record<PieceSkinId, number | null>;
  background: Record<BackgroundSkinId, number | null>;
};

export const skinPrice = ({ category, id }: SkinRef): number | null =>
  (SKIN_PRICES[category] as Record<string, number | null>)[id] ?? null;

/** Случайный ненайденный секретный монстр в магазине. */
export const MONSTER_PRICE = 100;
/** Рожок: есть у всех с начала. */
export const FIRST_MONSTER = 1 satisfies AvatarId;
/** Ушастик: законченная нерейтинговая онлайн-партия. */
export const FRIEND_MONSTER = 10 satisfies AvatarId;
/** Огонёк: победа над ИИ с «Блестящим» ходом. */
export const BRILLIANT_MONSTER = 18 satisfies AvatarId;
/** Победа над уровнем ИИ открывает этого монстра. */
export const AI_LEVEL_MONSTERS: Readonly<Record<AiLevel, AvatarId>> = { 1: 4, 2: 5, 3: 6, 4: 7, 5: 8 };
/** Секретные: 7-й день подарка, сложная задача дня и магазин. */
export const SECRET_MONSTERS = [2, 3, 9, 11, 12, 13, 14, 15, 16, 17, 19, 20] as const satisfies readonly AvatarId[];

export const ALBUM_STEPS = [5, 10, 15, 20] as const;
/** Сколько монстров нужно для награды альбома. */
export type AlbumStep = (typeof ALBUM_STEPS)[number];
export const ALBUM_STEP_REWARDS: Readonly<Record<AlbumStep, { brains: number } | { skin: SkinRef }>> = {
  5: { brains: 50 },
  10: { skin: { category: 'board', id: 'stickers' } },
  15: { skin: { category: 'background', id: 'album' } },
  20: { skin: { category: 'pieces', id: 'album' } },
};

export const BONUS_DAYS = [1, 2, 3, 4, 5, 6, 7] as const;
export type BonusDay = (typeof BONUS_DAYS)[number];
/** Мозги за день подарка. На 7-й день — ещё секретный монстр. */
export const BONUS_REWARDS: Readonly<Record<BonusDay, number>> = { 1: 5, 2: 5, 3: 10, 4: 10, 5: 15, 6: 20, 7: 40 };

export const QUEST_IDS = ['win', 'friend'] as const;
export type QuestId = (typeof QUEST_IDS)[number];
export const QUEST_REWARDS: Readonly<Record<QuestId, number>> = { win: 5, friend: 5 };

export const PUZZLE_DIFFICULTIES = ['easy', 'medium', 'hard'] as const;
export type PuzzleDifficulty = (typeof PUZZLE_DIFFICULTIES)[number];
/** Мозги за задачу дня. За сложную — ещё секретный монстр. */
export const PUZZLE_REWARDS: Readonly<Record<PuzzleDifficulty, number>> = { easy: 5, medium: 10, hard: 20 };

/** Цена первой, второй, третьей… проверки хода в партии. Дальше — последняя. */
export const MOVE_CHECK_PRICES = [0, 1, 3, 5, 7, 10] as const;
/** Цена следующей проверки, если в партии уже сделано `done`. */
export const moveCheckPrice = (done: number): number =>
  MOVE_CHECK_PRICES[Math.min(done, MOVE_CHECK_PRICES.length - 1)]!;

// ───────────────────────── Состояние ─────────────────────────

export interface OwnedMonster {
  no: AvatarId;
  obtainedAt: ISODate;
  /** Уже смотрели в альбоме. */
  seen: boolean;
}
export interface AlbumReward {
  step: AlbumStep;
  claimedAt: ISODate;
  /** Окно награды уже показано. */
  seen: boolean;
}
export interface DailyPuzzleState {
  /** `null` — сегодня ещё не выбрана. */
  difficulty: PuzzleDifficulty | null;
  hintUsed: boolean;
  solved: boolean;
}

export interface PlayerProgress {
  /** Растёт с каждым изменением: ответ с меньшим номером клиент отбрасывает. */
  revision: number;
  brains: number;
  monsters: OwnedMonster[];
  albumRewards: AlbumReward[];
  skins: { owned: SkinRef[]; equipped: EquippedSkins };
  /** `day` — какой день серии выдаст следующий подарок. */
  dailyBonus: { day: BonusDay; claimedToday: boolean };
  /** `carried` — сколько начислено сегодня за прошлые награды, которые не забрали. */
  quests: { done: QuestId[]; claimed: QuestId[]; carried: number };
  dailyPuzzle: DailyPuzzleState;
  /** Сегодня у игрока, по времени сервера. */
  today: LocalDate;
  /** Ближайшая местная полночь. */
  nextDayAt: ISODate;
  /** Пояс IANA, по которому сервер считает день. */
  timeZone: string;
  /** Перенос прогресса гостя ещё не использован. */
  importAvailable: boolean;
}

/** За что изменился баланс. `purchase` — на будущее, для настоящих платежей. */
export const BRAIN_REASONS = [
  'start',
  'guest_import',
  'daily_bonus',
  'quest',
  'daily_puzzle',
  'album_reward',
  'skin',
  'monster',
  'move_check',
  'purchase',
] as const;
export type BrainReason = (typeof BRAIN_REASONS)[number];

// ───────────────────────── Действия ─────────────────────────

/** `price` — цена, которую видел игрок. На сервере другая → `price_changed`, ничего не списано. */
export type ProgressAction =
  | { type: 'claim_bonus' }
  | { type: 'claim_quest'; quest: QuestId }
  | { type: 'claim_album_reward'; step: AlbumStep }
  | { type: 'choose_puzzle'; difficulty: PuzzleDifficulty }
  | { type: 'use_puzzle_hint' }
  | { type: 'solve_puzzle' }
  /** Покупает и сразу надевает. */
  | { type: 'buy_skin'; skin: SkinRef; price: number }
  | { type: 'equip_skin'; skin: SkinRef }
  | { type: 'buy_monster'; price: number }
  /** Проверка удалась: оплатить и показать оценку. `ply` — с 1, как в `Move`. */
  | { type: 'pay_check'; gameId: UUID; ply: number; fenBefore: FEN; uci: UCI; classification: MoveClass; price: number }
  /** Разбор нашёл «Блестящий» ход в сохранённой победе над ИИ. */
  | { type: 'brilliant_move'; gameId: UUID }
  | { type: 'mark_seen'; monsters: AvatarId[]; albumRewards: AlbumStep[] };
export type ProgressActionType = ProgressAction['type'];

/** Повтор с тем же `opId` возвращает прежний итог и ничего не меняет. */
export interface ProgressActionRequest {
  opId: UUID;
  action: ProgressAction;
}
export interface ProgressActionResult {
  progress: PlayerProgress;
  /** На сколько это действие изменило баланс: награда больше нуля, трата меньше. */
  brains: number;
  /** Монстр, которого открыло это действие. */
  monster: AvatarId | null;
}

/** Оплаченная проверка хода. */
export interface MoveCheck {
  gameId: UUID;
  ply: number;
  fenBefore: FEN;
  uci: UCI;
  classification: MoveClass;
  price: number;
  createdAt: ISODate;
}

// ───────────────────────── Перенос прогресса гостя ─────────────────────────

/** Больше за один перенос не зачисляется. */
export const IMPORT_BRAINS_MAX = 1000;
/** Больше не зачисляется с баланса, у которого неизвестен старт или тестовые начисления. */
export const IMPORT_UNKNOWN_BRAINS_MAX = 100;

/** Прогресс гостя из браузера, как он есть: считает и проверяет сервер. */
export interface GuestProgress {
  brains: {
    balance: number;
    /** С какой суммы начал гость. `null` — неизвестно, по балансу не угадываем. */
    startBalance: 50 | 100 | null;
    /** Сколько за всё время выдал тестовый магазин. */
    testGranted: number;
    /** Тестовые мозги выдавались и до учёта: сколько, неизвестно. */
    testUnknown: boolean;
  };
  monsters: AvatarId[];
  albumRewards: AlbumStep[];
  skins: { owned: SkinRef[]; equipped: EquippedSkins };
  dailyBonus: { day: BonusDay; lastClaimDate: LocalDate | null };
  quests: { date: LocalDate | null; done: QuestId[]; claimed: QuestId[] };
  dailyPuzzle: DailyPuzzleState & { date: LocalDate | null };
}

/** `ready` — есть что перенести, `empty` — нечего (попытка цела), `used` — перенос уже был. */
export const IMPORT_STATUSES = ['ready', 'empty', 'used'] as const;
export type ImportStatus = (typeof IMPORT_STATUSES)[number];

export interface GuestImport {
  status: ImportStatus;
  /** Монстры и скины, которых в аккаунте ещё нет. */
  monsters: AvatarId[];
  skins: SkinRef[];
  /** Сколько мозгов гостя переносится. */
  brains: number;
  /** Баланс аккаунта после переноса. */
  balanceAfter: number;
  /** День серии подарка после переноса. */
  bonusDay: BonusDay;
}

export interface GuestImportRequest {
  opId: UUID;
  guest: GuestProgress;
  /** `brains` из предрасчёта, который видел игрок. Сумма другая → `import_changed`. */
  expectedBrains: number;
}
export interface GuestImportResult {
  import: GuestImport;
  progress: PlayerProgress;
}

/** Что сервер знает об аккаунте перед переносом. */
export interface ImportAccount {
  /** Новый: в журнале мозгов нет ничего, кроме старта. */
  fresh: boolean;
  /** Перенос уже был. */
  used: boolean;
  brains: number;
  monsters: readonly AvatarId[];
  skins: readonly SkinRef[];
  bonusDay: BonusDay;
}

const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
const sameSkin = (a: SkinRef, b: SkinRef) => a.category === b.category && a.id === b.id;

/** Сколько мозгов гостя переносится в новый (`fresh`) или в существующий аккаунт. */
export function importedBrains({ balance, startBalance, testGranted, testUnknown }: GuestProgress['brains'], fresh: boolean): number {
  const own = balance - testGranted;
  if (startBalance === null || testUnknown) return fresh ? clamp(own, IMPORT_UNKNOWN_BRAINS_MAX) : 0;
  return clamp(fresh ? own : own - startBalance, IMPORT_BRAINS_MAX);
}

/**
 * Предрасчёт переноса — эталон для сервера: он обязан давать то же на примерах `fixtures/guest-import.json`.
 * Входные данные уже проверены по каталогу.
 */
export function previewGuestImport(guest: GuestProgress, account: ImportAccount): GuestImport {
  const nothing = { monsters: [], skins: [], brains: 0, balanceAfter: account.brains, bonusDay: account.bonusDay };
  if (account.used) return { status: 'used', ...nothing };

  const monsters = [...new Set(guest.monsters)].filter((no) => !account.monsters.includes(no));
  const skins = guest.skins.owned.filter(
    (s, i, all) =>
      all.findIndex((x) => sameSkin(x, s)) === i &&
      !account.skins.some((x) => sameSkin(x, s)) &&
      // Купленное там, где выдавались тестовые мозги, не переносим. Награды альбома не покупают.
      !(guest.brains.testGranted > 0 && (skinPrice(s) ?? 0) > 0),
  );
  const brains = importedBrains(guest.brains, account.fresh);
  const balanceAfter = account.fresh ? brains : account.brains + brains;
  const longer = guest.dailyBonus.day > account.bonusDay;
  if (monsters.length === 0 && skins.length === 0 && !longer && balanceAfter <= account.brains) {
    return { status: 'empty', ...nothing };
  }
  return {
    status: 'ready',
    monsters,
    skins,
    brains,
    balanceAfter,
    bonusDay: longer ? guest.dailyBonus.day : account.bonusDay,
  };
}

// ───────────────────────── Настройки игры ─────────────────────────

export const NOTATION_STYLES = ['figurine', 'ru'] as const;
export type NotationStyle = (typeof NOTATION_STYLES)[number];
export const PIECE_SET_IDS = ['master-hall', 'cburnett'] as const;
export type PieceSetId = (typeof PIECE_SET_IDS)[number];

/** Общие для всех устройств аккаунта. Звука здесь нет: он свой на каждом устройстве. */
export interface AccountSettings {
  showMoves: boolean;
  autoQueen: boolean;
  premoves: boolean;
  notation: NotationStyle;
  showCoords: boolean;
  pieceSet: PieceSetId;
}
export const DEFAULT_ACCOUNT_SETTINGS: Readonly<AccountSettings> = {
  showMoves: true,
  autoQueen: false,
  premoves: true,
  notation: 'figurine',
  showCoords: true,
  pieceSet: 'master-hall',
};

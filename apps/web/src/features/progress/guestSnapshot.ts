'use client';

import type {
  AlbumStep,
  AvatarId,
  BackgroundSkinId,
  BoardSkinId,
  BonusDay,
  GuestProgress,
  PieceSkinId,
  PuzzleDifficulty,
  QuestId,
  SkinRef,
  UUID,
} from '@chess/contract';
import { ALBUM_STEPS, BONUS_DAYS, FIRST_MONSTER, START_BRAINS } from '@chess/contract';
import { ALBUM_REWARDS_KEY, useAlbumRewards } from '@/features/album/albumRewards';
import { ALBUM_KEY, useAlbumStore } from '@/features/album/albumStore';
import { DAILY_BONUS_KEY, useDailyBonusStore } from '@/features/daily/dailyStore';
import { QUESTS_KEY, useQuestsStore } from '@/features/dailyQuests/questsStore';
import { DAILY_TASKS_KEY, useDailyTasksStore } from '@/features/dailyTasks/dailyTasksStore';
import { applySkinsToDocument, INVENTORY_KEY, useInventoryStore } from '@/features/inventory/inventoryStore';
import { DEFAULT_SETTINGS, useSettings } from '@/features/settings/settingsStore';
import { BRAINS_KEY, useBrainStore } from '@/features/shop/brainStore';
import { rehydrate } from '@/features/shop/syncTabs';
import { GUEST_HINTS_KEY, useGuestHints } from './guestHints';

export const PENDING_IMPORT_KEY = 'chess.guestImport.pending';

export interface PendingGuestImport {
  opId: UUID;
  guest: GuestProgress;
}

function makeUuid(): UUID {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return '00000000-0000-4000-8000-' + Math.random().toString(16).slice(2, 14).padEnd(12, '0');
}

function clampBonusDay(n: number): BonusDay {
  return (BONUS_DAYS.includes(n as BonusDay) ? n : 1) as BonusDay;
}

/** Собирает текущий прогресс гостя из сторов браузера в формат контракта `GuestProgress` (CHE-229). */
export function snapshotGuestProgress(): GuestProgress {
  rehydrate(useBrainStore);
  rehydrate(useAlbumStore);
  rehydrate(useAlbumRewards);
  rehydrate(useInventoryStore);
  rehydrate(useDailyBonusStore);
  rehydrate(useQuestsStore);
  rehydrate(useDailyTasksStore);

  const b = useBrainStore.getState();
  const a = useAlbumStore.getState();
  const ar = useAlbumRewards.getState();
  const inv = useInventoryStore.getState();
  const daily = useDailyBonusStore.getState();
  const q = useQuestsStore.getState();
  const t = useDailyTasksStore.getState();

  const ownedSkins: SkinRef[] = [
    ...inv.ownedBoards.map((id): SkinRef => ({ category: 'board', id: id as BoardSkinId })),
    ...inv.ownedPieces.map((id): SkinRef => ({ category: 'pieces', id: id as PieceSkinId })),
    ...inv.ownedBackgrounds.map((id): SkinRef => ({ category: 'background', id: id as BackgroundSkinId })),
  ];

  const startBalance: 50 | 100 | null = b.startBalance === 50 || b.startBalance === 100 ? b.startBalance : null;
  const monsters = [...new Set(a.owned)].filter((n) => n >= 1 && n <= 20) as AvatarId[];
  const albumRewards = ar.claimed.filter((s) => ALBUM_STEPS.includes(s as AlbumStep)) as AlbumStep[];

  return {
    brains: {
      balance: Math.max(0, Math.floor(b.balance)),
      startBalance,
      testGranted: Math.max(0, Math.floor(b.testGranted)),
      testUnknown: Boolean(b.testUnknown),
    },
    monsters: monsters.length ? monsters : [FIRST_MONSTER],
    albumRewards,
    skins: {
      owned: ownedSkins,
      equipped: {
        board: inv.board as BoardSkinId,
        pieces: inv.pieces as PieceSkinId,
        background: inv.background as BackgroundSkinId,
      },
    },
    dailyBonus: {
      day: clampBonusDay(daily.streakDay),
      lastClaimDate: daily.lastClaimDate,
    },
    quests: {
      date: q.date,
      done: q.done as QuestId[],
      claimed: q.claimed as QuestId[],
    },
    dailyPuzzle: {
      date: t.date,
      difficulty: (t.chosenDifficulty ?? null) as PuzzleDifficulty | null,
      hintUsed: Boolean(t.hintUsed),
      solved: Boolean(t.solved),
    },
  };
}

/** Сохраняет снимок гостя до входа с устойчивым `opId`, чтобы обрыв связи не потерял данные (CHE-229). */
export function savePendingGuestImport(): PendingGuestImport | null {
  if (typeof localStorage === 'undefined') return null;
  const existing = readPendingGuestImport();
  if (existing) return existing;
  const pending: PendingGuestImport = { opId: makeUuid(), guest: snapshotGuestProgress() };
  try {
    localStorage.setItem(PENDING_IMPORT_KEY, JSON.stringify(pending));
  } catch {
    return null;
  }
  return pending;
}

export function readPendingGuestImport(): PendingGuestImport | null {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem(PENDING_IMPORT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingGuestImport>;
    if (typeof parsed.opId === 'string' && parsed.guest) return parsed as PendingGuestImport;
  } catch {
    // ignore corrupt pending record
  }
  return null;
}

export function clearPendingGuestImport(): void {
  if (typeof localStorage === 'undefined') return;
  try {
    localStorage.removeItem(PENDING_IMPORT_KEY);
  } catch {
    // ignore
  }
}

/**
 * Очищает весь прогресс в браузере при выходе и удалении аккаунта (CHE-229).
 * Следующий игрок начинает с чистого листа и не получает чужие мозги, монстров, скины или награды.
 * Локальный звук (`sound`) и `reduceMotion` сохраняются за устройством.
 */
export function resetLocalProgress(): void {
  if (typeof localStorage !== 'undefined') {
    for (const key of [
      BRAINS_KEY,
      ALBUM_KEY,
      ALBUM_REWARDS_KEY,
      INVENTORY_KEY,
      DAILY_BONUS_KEY,
      QUESTS_KEY,
      DAILY_TASKS_KEY,
      GUEST_HINTS_KEY,
      PENDING_IMPORT_KEY,
    ]) {
      try {
        localStorage.removeItem(key);
      } catch {
        // ignore
      }
    }
    try {
      const checkKeys: string[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k && k.startsWith('chess.check.')) checkKeys.push(k);
      }
      for (const k of checkKeys) localStorage.removeItem(k);
    } catch {
      // ignore
    }
  }

  useBrainStore.setState({
    balance: START_BRAINS,
    startBalance: START_BRAINS,
    testGranted: 0,
    testUnknown: false,
    shopOpen: false,
  });
  useAlbumStore.setState({ owned: [FIRST_MONSTER], unseen: false, open: false, card: null });
  useAlbumRewards.setState({ claimed: [], queue: [] });
  useInventoryStore.setState({
    board: 'cyan',
    pieces: 'fluffy',
    background: 'light',
    preview: {},
    ownedBoards: ['cyan'],
    ownedPieces: ['fluffy'],
    ownedBackgrounds: ['light'],
    open: false,
  });
  applySkinsToDocument({ board: 'cyan', pieces: 'fluffy', background: 'light' });
  useDailyBonusStore.setState({
    streakDay: 1,
    lastClaimDate: null,
    open: false,
    lastRewardText: null,
    toastText: null,
    lastMonster: null,
  });
  useQuestsStore.setState({ date: null, done: [], claimed: [], carried: 0 });
  useDailyTasksStore.setState({
    date: null,
    chosenDifficulty: null,
    solved: false,
    hintUsed: false,
    lastMonster: null,
    modalOpen: false,
  });
  useGuestHints.setState({ seen: {} });

  // Сбрасываем общие настройки игры, сохраняя локальный звук и reduceMotion устройства.
  const { sound, reduceMotion } = useSettings.getState();
  useSettings.getState().setSettings({ ...DEFAULT_SETTINGS, sound, reduceMotion });
}

'use client';

import type {
  AccountSettings,
  AlbumStep,
  AvatarId,
  BackgroundSkinId,
  BoardSkinId,
  GuestImport,
  LocalDate,
  PieceSkinId,
  PlayerEvent,
  PlayerProgress,
  ProgressAction,
  ProgressActionResult,
  UUID,
} from '@chess/contract';
import { FIRST_MONSTER } from '@chess/contract';
import { create } from 'zustand';
import { setAlbumRewardSyncHandlers, useAlbumRewards } from '@/features/album/albumRewards';
import { useAlbumStore } from '@/features/album/albumStore';
import { useDailyBonusStore } from '@/features/daily/dailyStore';
import { useQuestsStore } from '@/features/dailyQuests/questsStore';
import { useDailyTasksStore } from '@/features/dailyTasks/dailyTasksStore';
import { applySkinsToDocument, useInventoryStore } from '@/features/inventory/inventoryStore';
import { api, errorCode, getSession } from '@/features/online/api';
import { setSettingsSyncHandler, useSettings } from '@/features/settings/settingsStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { clearPendingGuestImport, readPendingGuestImport } from './guestSnapshot';

export type ProgressSyncStatus = 'idle' | 'loading' | 'ready' | 'error';

interface ProgressSyncState {
  status: ProgressSyncStatus;
  accountId: string | null;
  revision: number;
  serverToday: LocalDate | null;
  unseenMonsters: AvatarId[];
  error: string | null;
  busy: boolean;
  actionError: string | null;
  importPreview: GuestImport | null;
  importOpen: boolean;
  importBusy: boolean;
  importError: string | null;
  clearActionError: () => void;
  reset: () => void;
}

const INITIAL: Omit<ProgressSyncState, 'clearActionError' | 'reset'> = {
  status: 'idle',
  accountId: null,
  revision: -1,
  serverToday: null,
  unseenMonsters: [],
  error: null,
  busy: false,
  actionError: null,
  importPreview: null,
  importOpen: false,
  importBusy: false,
  importError: null,
};

export const useProgressSync = create<ProgressSyncState>()((set) => ({
  ...INITIAL,
  clearActionError: () => set({ actionError: null }),
  reset: () => {
    dismissedAlbumRewards.clear();
    claimingAlbumSteps.clear();
    set(INITIAL);
  },
}));

const claimingAlbumSteps = new Set<AlbumStep>();
/** Ступени наград альбома, которые игрок уже закрыл в этой сессии: защищает от повторного всплытия при гонке запросов (CHE-303). */
const dismissedAlbumRewards = new Set<number>();

const CHANNEL_NAME = 'chess.progress.v1';
let channel: BroadcastChannel | null = null;
let suppressingSettingsPush = false;

function getChannel(): BroadcastChannel | null {
  if (typeof BroadcastChannel === 'undefined') return null;
  if (!channel) channel = new BroadcastChannel(CHANNEL_NAME);
  return channel;
}

function makeOpId(): UUID {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return '00000000-0000-4000-8000-' + Math.random().toString(16).slice(2, 14).padEnd(12, '0');
}

function localTimeZone(): string | undefined {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || undefined;
  } catch {
    return undefined;
  }
}

export function isAccountSession(): boolean {
  return getSession().status === 'account';
}

/** true, когда для аккаунта запущена или завершена синхронизация прогресса с сервером (CHE-228). */
export function isServerProgressActive(): boolean {
  return isAccountSession() && useProgressSync.getState().status !== 'idle';
}

export function progressErrorMessage(e: unknown): string {
  const code = errorCode(e);
  if (code === 'not_enough_brains' || code === 'insufficient_brains') return 'Не хватает мозгов. Мозги не списаны.';
  if (code === 'price_changed') return 'Цена обновилась. Обновите экран и попробуйте ещё раз.';
  if (code === 'import_changed') return 'Расчёт переноса изменился. Проверьте обновлённые цифры.';
  if (code === 'already_claimed') return 'Награда уже получена.';
  if (code === 'session_expired' || code === 'unauthorized') return 'Сессия закончилась. Войдите снова.';
  return 'Нет связи с сервером. Мозги не списаны, попробуйте ещё раз.';
}

/** Применяет состояние прогресса с сервера ко всем локальным сторам (CHE-228). Ответ со старым revision игнорируется. */
export function applyServerProgress(p: PlayerProgress, accId: string, broadcast = true): void {
  const cur = useProgressSync.getState();
  if (cur.accountId && cur.accountId !== accId) {
    dismissedAlbumRewards.clear();
    claimingAlbumSteps.clear();
  }
  if (cur.accountId === accId && p.revision < cur.revision) return;

  useBrainStore.setState({
    balance: p.brains,
    startBalance: null,
    testGranted: 0,
    testUnknown: false,
  });

  const ownedMonsters = [...new Set([FIRST_MONSTER, ...p.monsters.map((m) => m.no)])];
  const unseenMonsters = p.monsters.filter((m) => !m.seen).map((m) => m.no);
  const unseen = unseenMonsters.length > 0;
  useAlbumStore.setState({ owned: ownedMonsters, unseen });

  const claimedSteps = p.albumRewards.map((r) => r.step);
  const unseenSteps = p.albumRewards.filter((r) => !r.seen && !dismissedAlbumRewards.has(r.step)).map((r) => r.step);
  useAlbumRewards.setState({ claimed: claimedSteps, queue: unseenSteps });

  const ownedBoards = [...new Set<BoardSkinId>(['cyan', ...p.skins.owned.filter((s) => s.category === 'board').map((s) => s.id as BoardSkinId)])];
  const ownedPieces = [...new Set<PieceSkinId>(['fluffy', ...p.skins.owned.filter((s) => s.category === 'pieces').map((s) => s.id as PieceSkinId)])];
  const ownedBackgrounds = [
    ...new Set<BackgroundSkinId>(['light', ...p.skins.owned.filter((s) => s.category === 'background').map((s) => s.id as BackgroundSkinId)]),
  ];
  useInventoryStore.setState({
    board: p.skins.equipped.board,
    pieces: p.skins.equipped.pieces,
    background: p.skins.equipped.background,
    ownedBoards,
    ownedPieces,
    ownedBackgrounds,
  });
  applySkinsToDocument(p.skins.equipped);

  useDailyBonusStore.setState({
    streakDay: p.dailyBonus.day,
    lastClaimDate: p.dailyBonus.claimedToday ? p.today : null,
  });

  useQuestsStore.setState({
    date: p.today,
    done: [...p.quests.done],
    claimed: [...p.quests.claimed],
    carried: p.quests.carried,
  });

  useDailyTasksStore.setState({
    date: p.today,
    chosenDifficulty: p.dailyPuzzle.difficulty,
    hintUsed: p.dailyPuzzle.hintUsed,
    solved: p.dailyPuzzle.solved,
  });

  useProgressSync.setState({
    status: 'ready',
    accountId: accId,
    revision: p.revision,
    serverToday: p.today,
    unseenMonsters,
    error: null,
  });

  if (broadcast) {
    try {
      getChannel()?.postMessage({ type: 'progress', accountId: accId, progress: p });
    } catch {
      // ignore broadcast errors
    }
  }
}

/** Применяет общие настройки аккаунта с сервера, не трогая локальный звук и reduceMotion (CHE-228). */
export function applyServerSettings(s: AccountSettings): void {
  suppressingSettingsPush = true;
  try {
    const cur = useSettings.getState();
    cur.setSettings({
      showMoves: s.showMoves,
      autoQueen: s.autoQueen,
      premoves: s.premoves,
      notation: s.notation,
      showCoords: s.showCoords,
      pieceSet: s.pieceSet,
      sound: cur.sound,
      reduceMotion: cur.reduceMotion,
    });
  } finally {
    suppressingSettingsPush = false;
  }
}

/** Отправляет изменение общих настроек на сервер для аккаунта (звук не отправляется, CHE-228). */
export function pushAccountSettings(patch: Partial<AccountSettings>): void {
  if (suppressingSettingsPush || !isServerProgressActive()) return;
  if (Object.keys(patch).length === 0) return;
  void api
    .updateAccountSettings(patch)
    .then((saved) => {
      try {
        getChannel()?.postMessage({ type: 'settings', settings: saved });
      } catch {
        // ignore
      }
    })
    .catch(() => {
      // Не ломаем локальный UX при кратковременном обрыве.
    });
}

setSettingsSyncHandler(pushAccountSettings);

let inflightLoad: Promise<void> | null = null;

/** Загружает прогресс и настройки аккаунта с сервера, а при наличии гостевого снимка проверяет перенос (CHE-228, CHE-229). */
export async function loadAccountProgress({ force = false }: { force?: boolean } = {}): Promise<void> {
  const session = getSession();
  if (session.status !== 'account') {
    useProgressSync.getState().reset();
    return;
  }
  const accId = session.profile.id;
  const cur = useProgressSync.getState();
  if (!force && cur.accountId === accId && cur.status === 'ready') return;
  if (inflightLoad && !force) return inflightLoad;

  useProgressSync.setState({ status: 'loading', accountId: accId, error: null });

  const task = (async () => {
    try {
      const [progress, settings] = await Promise.all([
        api.progress(localTimeZone()),
        api.accountSettings().catch(() => null),
      ]);
      // Пока шёл запрос, игрок мог выйти или сменить аккаунт.
      const nowSession = getSession();
      if (nowSession.status !== 'account' || nowSession.profile.id !== accId) return;

      applyServerProgress(progress, accId);
      if (settings) applyServerSettings(settings);

      // Если есть отложенный прогресс гостя и перенос доступен — запрашиваем серверный предрасчёт (CHE-229).
      const pending = readPendingGuestImport();
      if (pending) {
        if (!progress.importAvailable) {
          clearPendingGuestImport();
        } else {
          try {
            const preview = await api.previewGuestImport(pending.guest);
            if (preview.status === 'ready') {
              useProgressSync.setState({ importPreview: preview, importOpen: true, importError: null });
            } else {
              clearPendingGuestImport();
            }
          } catch {
            // При обрыве связи снимок остаётся в localStorage и повторится при следующей загрузке.
          }
        }
      }
    } catch (e) {
      const nowSession = getSession();
      if (nowSession.status !== 'account' || nowSession.profile.id !== accId) return;
      if (errorCode(e) === 'not_found') {
        useProgressSync.setState({ status: 'idle', error: null });
        return;
      }
      useProgressSync.setState({
        status: 'error',
        error: progressErrorMessage(e),
      });
    } finally {
      inflightLoad = null;
    }
  })();
  inflightLoad = task;
  return task;
}

/** Выполняет серверное действие прогресса с идемпотентным `opId` (CHE-228). При ошибке баланс не меняется. */
export async function runAccountAction(action: ProgressAction, opId: UUID = makeOpId()): Promise<ProgressActionResult | null> {
  const session = getSession();
  if (session.status !== 'account') return null;
  const accId = session.profile.id;
  useProgressSync.setState({ busy: true, actionError: null });
  try {
    const res = await api.progressAction({ opId, action });
    if (getSession().status === 'account' && getSession().profile?.id === accId) {
      applyServerProgress(res.progress, accId);
    }
    useProgressSync.setState({ busy: false, actionError: null });
    return res;
  } catch (e) {
    useProgressSync.setState({ busy: false, actionError: progressErrorMessage(e) });
    return null;
  }
}

/** Подтверждение переноса прогресса гостя (CHE-229): локальный снимок стирается только после 200 ответа сервера. */
export async function confirmGuestImport(): Promise<boolean> {
  const session = getSession();
  if (session.status !== 'account') return false;
  const accId = session.profile.id;
  const pending = readPendingGuestImport();
  const preview = useProgressSync.getState().importPreview;
  if (!pending || !preview) {
    useProgressSync.setState({ importOpen: false, importPreview: null });
    return false;
  }
  useProgressSync.setState({ importBusy: true, importError: null });
  try {
    const res = await api.importGuestProgress({
      opId: pending.opId,
      guest: pending.guest,
      expectedBrains: preview.brains,
    });
    clearPendingGuestImport();
    applyServerProgress(res.progress, accId);
    useProgressSync.setState({ importBusy: false, importOpen: false, importPreview: null, importError: null });
    return true;
  } catch (e) {
    const code = errorCode(e);
    if (code === 'import_changed') {
      try {
        const nextPreview = await api.previewGuestImport(pending.guest);
        if (nextPreview.status !== 'ready') {
          clearPendingGuestImport();
          useProgressSync.setState({ importBusy: false, importOpen: false, importPreview: null, importError: null });
          return false;
        }
        useProgressSync.setState({
          importBusy: false,
          importPreview: nextPreview,
          importError: progressErrorMessage(e),
        });
        return false;
      } catch {
        // fallback below
      }
    }
    useProgressSync.setState({ importBusy: false, importError: progressErrorMessage(e) });
    return false;
  }
}

/** Отказ от переноса гостевого прогресса: закрывает окно и очищает отложенный снимок. */
export function declineGuestImport(): void {
  clearPendingGuestImport();
  useProgressSync.setState({ importOpen: false, importPreview: null, importBusy: false, importError: null });
}

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const pendingBrilliantGames = new Set<UUID>();

/** Запрашивает на сервере заслуженные награды альбома (5/10/15/20), не дублируя запросы (CHE-228, CHE-303). */
export async function claimServerAlbumRewards(steps: readonly AlbumStep[]): Promise<void> {
  if (!isServerProgressActive()) return;
  for (const step of steps) {
    if (claimingAlbumSteps.has(step) || dismissedAlbumRewards.has(step)) continue;
    if (useAlbumRewards.getState().claimed.includes(step)) continue;
    claimingAlbumSteps.add(step);
    try {
      await runAccountAction({ type: 'claim_album_reward', step });
    } finally {
      claimingAlbumSteps.delete(step);
    }
  }
}

/** Помечает на сервере непросмотренных монстров альбома как просмотренных (CHE-228). */
export async function markAlbumMonstersSeen(): Promise<void> {
  if (!isServerProgressActive()) return;
  const unseen = useProgressSync.getState().unseenMonsters;
  if (unseen.length === 0) return;
  useProgressSync.setState({ unseenMonsters: [] });
  await runAccountAction({ type: 'mark_seen', monsters: unseen, albumRewards: [] });
}

/** Помечает на сервере закрытое окно награды альбома как показанное, чтобы оно не всплывало повторно (CHE-228, CHE-303). */
export async function markAlbumRewardSeen(step: AlbumStep): Promise<void> {
  dismissedAlbumRewards.add(step);
  if (!isServerProgressActive()) return;
  await runAccountAction({ type: 'mark_seen', monsters: [], albumRewards: [step] });
}

setAlbumRewardSyncHandlers({
  isActive: isServerProgressActive,
  isReady: () => isAccountSession() && useProgressSync.getState().status === 'ready',
  claimSteps: (steps) => {
    void claimServerAlbumRewards(steps);
  },
  markSeen: (step) => {
    void markAlbumRewardSeen(step);
  },
});

/** Сообщает серверу о «Блестящем» ходе в победе над ИИ; если партия ещё не загружена — повторит после сохранения (CHE-228). */
export async function reportBrilliantMove(gameId: string): Promise<void> {
  if (!isServerProgressActive() || !UUID_RE.test(gameId)) return;
  const session = getSession();
  if (session.status !== 'account') return;
  try {
    const res = await api.progressAction({ opId: makeOpId(), action: { type: 'brilliant_move', gameId } });
    pendingBrilliantGames.delete(gameId);
    if (getSession().status === 'account' && getSession().profile?.id === session.profile.id) {
      applyServerProgress(res.progress, session.profile.id);
    }
  } catch (e) {
    if (errorCode(e) === 'not_found') {
      pendingBrilliantGames.add(gameId);
    }
  }
}

/** После сохранения партии с ИИ на сервере обновляет прогресс и доотправляет отложенный «Блестящий» ход (CHE-228). */
export function onAiGameSavedOnServer(gameId: UUID): void {
  if (!isServerProgressActive()) return;
  if (pendingBrilliantGames.has(gameId)) {
    void reportBrilliantMove(gameId);
  } else {
    void loadAccountProgress({ force: true });
  }
}

/** События личного STOMP-канала `/topic/players/{id}`: живое обновление прогресса и настроек (CHE-228). */
export function handleProgressEvent(e: PlayerEvent): void {
  if (!isAccountSession()) return;
  if (e.type === 'progress_changed') {
    void loadAccountProgress({ force: true });
  } else if (e.type === 'settings_changed') {
    void api
      .accountSettings()
      .then((s) => {
        if (s && isAccountSession()) applyServerSettings(s);
      })
      .catch(() => {});
  }
}

/** Синхронизация прогресса и настроек между вкладками одного аккаунта (CHE-228). */
export function watchAccountProgress(): () => void {
  const ch = getChannel();
  const onMsg = (ev: MessageEvent) => {
    const data = ev.data as
      | { type: 'progress'; accountId: string; progress: PlayerProgress }
      | { type: 'settings'; settings: AccountSettings }
      | undefined;
    if (!data) return;
    const s = getSession();
    if (s.status !== 'account') return;
    if (data.type === 'progress' && data.accountId === s.profile.id) {
      applyServerProgress(data.progress, s.profile.id, false);
    } else if (data.type === 'settings') {
      applyServerSettings(data.settings);
    }
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible' && isAccountSession()) {
      void loadAccountProgress({ force: true });
    }
  };
  ch?.addEventListener('message', onMsg);
  document.addEventListener('visibilitychange', onVisible);
  return () => {
    ch?.removeEventListener('message', onMsg);
    document.removeEventListener('visibilitychange', onVisible);
  };
}

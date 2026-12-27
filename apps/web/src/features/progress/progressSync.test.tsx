import { START_FEN } from '@chess/chess-core';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { previewGuestImport, type PlayerProgress } from '@chess/contract';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { GuestBadge } from '@/components/profile/GuestBadge';
import { useAlbumRewards } from '@/features/album/albumRewards';
import { useAlbumStore } from '@/features/album/albumStore';
import { localDateKey, useDailyBonusStore } from '@/features/daily/dailyStore';
import { DailyQuests } from '@/features/dailyQuests/DailyQuests';
import { useQuestsStore } from '@/features/dailyQuests/questsStore';
import { useInventoryStore } from '@/features/inventory/inventoryStore';
import { fakeEngine } from '@/features/moveCheck/fakeEngine';
import { setCheckEngineFactory, useMoveCheck } from '@/features/moveCheck/moveCheckStore';
import { __resetAuth, api, ApiRequestError } from '@/features/online/api';
import { DEFAULT_SETTINGS, useSettings } from '@/features/settings/settingsStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { GuestHintBanner } from './GuestHintBanner';
import { useGuestHints } from './guestHints';
import { GuestImportModal } from './GuestImportModal';
import {
  clearPendingGuestImport,
  readPendingGuestImport,
  resetLocalProgress,
  savePendingGuestImport,
  snapshotGuestProgress,
} from './guestSnapshot';
import {
  applyServerProgress,
  confirmGuestImport,
  handleProgressEvent,
  loadAccountProgress,
  markAlbumMonstersSeen,
  onAiGameSavedOnServer,
  reportBrilliantMove,
  runAccountAction,
  useProgressSync,
} from './progressSync';

const ACC_ID = '00000000-0000-4000-8000-0000000000a1';
const NOW = '2026-12-26T12:00:00Z';

function signInMock(id = ACC_ID) {
  const profile = {
    id,
    username: 'tester',
    displayName: 'Игрок',
    avatar: 1 as const,
    rating: 1200,
    ratingProvisional: true,
    isGuest: false,
    avatarUrl: null,
    createdAt: NOW,
    email: 't@example.com',
    hasPassword: true,
    hasGoogle: false,
  };
  localStorage.setItem(
    'chess.auth',
    JSON.stringify({ accessToken: `x.${btoa(JSON.stringify({ exp: 4102444800 }))}.x`, refreshToken: 'r', profile }),
  );
  __resetAuth();
}

function sampleProgress(over: Partial<PlayerProgress> = {}): PlayerProgress {
  return {
    revision: 3,
    brains: 240,
    monsters: [
      { no: 1, obtainedAt: NOW, seen: true },
      { no: 4, obtainedAt: NOW, seen: false },
    ],
    albumRewards: [],
    skins: {
      owned: [
        { category: 'board', id: 'cyan' },
        { category: 'board', id: 'classic' },
        { category: 'pieces', id: 'fluffy' },
        { category: 'background', id: 'light' },
      ],
      equipped: { board: 'classic', pieces: 'fluffy', background: 'light' },
    },
    dailyBonus: { day: 3, claimedToday: true },
    quests: { done: ['win'], claimed: ['win'], carried: 0 },
    dailyPuzzle: { difficulty: 'medium', hintUsed: true, solved: false },
    today: '2026-12-26',
    nextDayAt: '2026-12-27T00:00:00Z',
    timeZone: 'UTC',
    importAvailable: true,
    ...over,
  };
}

beforeEach(() => {
  localStorage.clear();
  __resetAuth();
  resetLocalProgress();
  useMoveCheck.getState().bind(null);
  setCheckEngineFactory(null);
  useProgressSync.getState().reset();
  vi.restoreAllMocks();
});

describe('Прогресс и настройки аккаунта с сервера (CHE-228)', () => {
  it('подгружает мозги, монстров, скины и настройки с сервера, не трогая локальный звук', async () => {
    signInMock();
    useSettings.getState().setSound(false);
    vi.spyOn(api, 'progress').mockResolvedValue(sampleProgress());
    vi.spyOn(api, 'accountSettings').mockResolvedValue({
      showMoves: false,
      autoQueen: true,
      premoves: false,
      notation: 'ru',
      showCoords: false,
      pieceSet: 'master-hall',
    });

    await loadAccountProgress({ force: true });

    expect(useBrainStore.getState().balance).toBe(240);
    expect(useAlbumStore.getState().owned).toEqual([1, 4]);
    expect(useInventoryStore.getState().board).toBe('classic');
    expect(useInventoryStore.getState().ownedBoards).toContain('classic');
    expect(useSettings.getState()).toMatchObject({
      showMoves: false,
      autoQueen: true,
      premoves: false,
      notation: 'ru',
      showCoords: false,
      sound: false, // локальный звук не перезаписан
    });
  });

  it('отбрасывает устаревший revision и не обнуляет баланс при ошибке сети', async () => {
    signInMock();
    applyServerProgress(sampleProgress({ revision: 5, brains: 300 }), ACC_ID, false);
    applyServerProgress(sampleProgress({ revision: 2, brains: 10 }), ACC_ID, false);
    expect(useBrainStore.getState().balance).toBe(300);

    vi.spyOn(api, 'progressAction').mockRejectedValue(new TypeError('Failed to fetch'));
    const res = await runAccountAction({ type: 'buy_monster', price: 100 });
    expect(res).toBeNull();
    expect(useBrainStore.getState().balance).toBe(300);
    expect(useProgressSync.getState().actionError).toContain('Мозги не списаны');
  });

  it('награда альбома аккаунта не всплывает повторно после закрытия и не выдаётся локально до загрузки (CHE-303)', async () => {
    signInMock();
    useAlbumStore.setState({ owned: [1, 2, 3, 4, 5], unseen: false });
    // Пока серверный прогресс загружается (status === 'loading'), локальная выдача для аккаунта не запускается.
    useProgressSync.setState({ status: 'loading', accountId: ACC_ID });
    useAlbumRewards.getState().claimDue();
    expect(useAlbumRewards.getState().queue).toEqual([]);
    expect(useAlbumRewards.getState().claimed).toEqual([]);

    // Сервер вернул награду за 5 монстров как непросмотренную.
    applyServerProgress(
      sampleProgress({
        revision: 6,
        monsters: [1, 2, 3, 4, 5].map((no) => ({ no: no as 1 | 2 | 3 | 4 | 5, obtainedAt: NOW, seen: true })),
        albumRewards: [{ step: 5, claimedAt: NOW, seen: false }],
      }),
      ACC_ID,
      false,
    );
    expect(useAlbumRewards.getState().queue).toEqual([5]);

    const actSpy = vi.spyOn(api, 'progressAction').mockResolvedValue({
      brains: 0,
      monster: null,
      progress: sampleProgress({
        revision: 7,
        monsters: [1, 2, 3, 4, 5].map((no) => ({ no: no as 1 | 2 | 3 | 4 | 5, obtainedAt: NOW, seen: true })),
        albumRewards: [{ step: 5, claimedAt: NOW, seen: true }],
      }),
    });

    // Закрываем окно («Забрать»): уходит mark_seen, и даже гонка со старым ответом (seen: false) не открывает окно снова.
    useAlbumRewards.getState().next();
    expect(useAlbumRewards.getState().queue).toEqual([]);
    applyServerProgress(
      sampleProgress({
        revision: 6,
        monsters: [1, 2, 3, 4, 5].map((no) => ({ no: no as 1 | 2 | 3 | 4 | 5, obtainedAt: NOW, seen: true })),
        albumRewards: [{ step: 5, claimedAt: NOW, seen: false }],
      }),
      ACC_ID,
      false,
    );
    expect(useAlbumRewards.getState().queue).toEqual([]);
    await vi.waitFor(() =>
      expect(actSpy).toHaveBeenCalledWith(
        expect.objectContaining({ action: { type: 'mark_seen', monsters: [], albumRewards: [5] } }),
      ),
    );
  });

  it('проверка хода (pay_check) у аккаунта идёт через сервер и при ошибке не списывает мозги', async () => {
    const GAME_ID = '00000000-0000-4000-8000-0000000000b1';
    signInMock();
    applyServerProgress(sampleProgress({ revision: 6, brains: 50 }), ACC_ID, false);
    vi.spyOn(api, 'moveChecks').mockResolvedValue([
      {
        gameId: GAME_ID,
        ply: 1,
        fenBefore: START_FEN,
        uci: 'e2e4',
        classification: 'good',
        price: 0,
        createdAt: NOW,
      },
    ]);
    setCheckEngineFactory(() => fakeEngine());
    useMoveCheck.getState().bind(GAME_ID, 'w', START_FEN);
    await vi.waitFor(() => expect(useMoveCheck.getState().slots.w.checks).toHaveLength(1));

    // Ошибка оплаты (`not_enough_brains`): баланс не тронут, оценка не показана, текст ошибки сохранён.
    const actSpy = vi
      .spyOn(api, 'progressAction')
      .mockRejectedValueOnce(new ApiRequestError(409, 'not_enough_brains', 'Not enough brains'));
    await useMoveCheck.getState().check('w', { fenBefore: START_FEN, uci: 'd2d4', ply: 2 });
    expect(useBrainStore.getState().balance).toBe(50);
    expect(useMoveCheck.getState().slots.w.failedPly).toBe(2);
    expect(useMoveCheck.getState().slotError.w).toContain('Не хватает мозгов');
    expect(useMoveCheck.getState().slots.w.checks).toHaveLength(1);

    // Повтор успешен: сервер списал 1 мозг (50 -> 49) и оценка показана.
    actSpy.mockResolvedValueOnce({
      brains: -1,
      monster: null,
      progress: sampleProgress({ revision: 7, brains: 49 }),
    });
    await useMoveCheck.getState().check('w', { fenBefore: START_FEN, uci: 'd2d4', ply: 2 });
    expect(actSpy).toHaveBeenLastCalledWith(
      expect.objectContaining({
        action: expect.objectContaining({ type: 'pay_check', gameId: GAME_ID, ply: 3, uci: 'd2d4', price: 1 }),
      }),
    );
    expect(useBrainStore.getState().balance).toBe(49);
    expect(useMoveCheck.getState().slots.w.checks).toHaveLength(2);
    expect(useMoveCheck.getState().slotError.w).toBeNull();
  });

  it('награды альбома, mark_seen, brilliant_move и STOMP-события прогресса/настроек работают через сервер', async () => {
    const GAME_ID = '00000000-0000-4000-8000-0000000000c2';
    signInMock();
    applyServerProgress(
      sampleProgress({
        revision: 8,
        brains: 100,
        monsters: [1, 2, 3, 4, 5].map((no) => ({ no: no as 1 | 2 | 3 | 4 | 5, obtainedAt: NOW, seen: no === 1 })),
      }),
      ACC_ID,
      false,
    );

    const actSpy = vi.spyOn(api, 'progressAction').mockResolvedValue({
      brains: 50,
      monster: null,
      progress: sampleProgress({
        revision: 9,
        brains: 150,
        albumRewards: [{ step: 5, claimedAt: NOW, seen: false }],
      }),
    });

    // claimDue для аккаунта отправляет claim_album_reward на сервер.
    useAlbumRewards.getState().claimDue();
    await vi.waitFor(() =>
      expect(actSpy).toHaveBeenCalledWith(expect.objectContaining({ action: { type: 'claim_album_reward', step: 5 } })),
    );
    expect(useBrainStore.getState().balance).toBe(150);

    // Закрытие окна награды и открытие альбома отправляют mark_seen.
    useAlbumRewards.getState().next();
    await vi.waitFor(() =>
      expect(actSpy).toHaveBeenCalledWith(
        expect.objectContaining({ action: { type: 'mark_seen', monsters: [], albumRewards: [5] } }),
      ),
    );
    applyServerProgress(
      sampleProgress({
        revision: 10,
        monsters: [
          { no: 1, obtainedAt: NOW, seen: true },
          { no: 4, obtainedAt: NOW, seen: false },
        ],
      }),
      ACC_ID,
      false,
    );
    await markAlbumMonstersSeen();
    expect(actSpy).toHaveBeenCalledWith(
      expect.objectContaining({ action: { type: 'mark_seen', monsters: [4], albumRewards: [] } }),
    );

    // Если партия с ИИ ещё не уехала на сервер (404), brilliant_move отложится и доотправится после saveGame.
    actSpy.mockRejectedValueOnce(new ApiRequestError(404, 'not_found', 'Not found'));
    await reportBrilliantMove(GAME_ID);
    actSpy.mockResolvedValueOnce({
      brains: 0,
      monster: 18,
      progress: sampleProgress({ revision: 11, brains: 150 }),
    });
    onAiGameSavedOnServer(GAME_ID);
    await vi.waitFor(() =>
      expect(actSpy).toHaveBeenCalledWith(
        expect.objectContaining({ action: { type: 'brilliant_move', gameId: GAME_ID } }),
      ),
    );

    // STOMP-события личного канала обновляют прогресс и настройки в реальном времени.
    const progSpy = vi.spyOn(api, 'progress').mockResolvedValue(sampleProgress({ revision: 12, brains: 320 }));
    const setSpy = vi.spyOn(api, 'accountSettings').mockResolvedValue({
      showMoves: true,
      autoQueen: true,
      premoves: true,
      notation: 'figurine',
      showCoords: true,
      pieceSet: 'master-hall',
    });
    handleProgressEvent({ type: 'progress_changed', serverNow: NOW });
    handleProgressEvent({ type: 'settings_changed', serverNow: NOW });
    await vi.waitFor(() => expect(useBrainStore.getState().balance).toBe(320));
    expect(progSpy).toHaveBeenCalled();
    expect(setSpy).toHaveBeenCalled();
    expect(useSettings.getState().notation).toBe('figurine');
  });
});

describe('Перенос прогресса гостя и чистый выход (CHE-229, CHE-230)', () => {
  it('контрольные примеры переноса (50→65, 100→115, 100→80, новый 65, повтор=0)', () => {
    const base = snapshotGuestProgress();
    const acc = { fresh: false, used: false, brains: 200, monsters: [1 as const], skins: [], bonusDay: 1 as const };
    expect(previewGuestImport({ ...base, brains: { balance: 65, startBalance: 50, testGranted: 0, testUnknown: false } }, acc).brains).toBe(15);
    expect(previewGuestImport({ ...base, brains: { balance: 115, startBalance: 100, testGranted: 0, testUnknown: false } }, acc).brains).toBe(15);
    expect(previewGuestImport({ ...base, brains: { balance: 80, startBalance: 100, testGranted: 0, testUnknown: false } }, acc).brains).toBe(0);
    expect(
      previewGuestImport(
        { ...base, brains: { balance: 65, startBalance: 50, testGranted: 0, testUnknown: false } },
        { ...acc, fresh: true, brains: 50 },
      ).balanceAfter,
    ).toBe(65);
    expect(previewGuestImport(base, { ...acc, used: true })).toMatchObject({ status: 'used', brains: 0 });
  });

  it('показывает окно переноса; при обрыве сохраняет снимок и переносит при повторе; выход очищает браузер', async () => {
    useBrainStore.setState({ balance: 65, startBalance: 50, testGranted: 0, testUnknown: false });
    useAlbumStore.setState({ owned: [1, 4], unseen: true });
    useDailyBonusStore.setState({ streakDay: 2, lastClaimDate: '2026-12-26' });
    savePendingGuestImport();
    expect(readPendingGuestImport()).not.toBeNull();

    signInMock();
    useProgressSync.setState({
      importOpen: true,
      importPreview: {
        status: 'ready',
        monsters: [4],
        skins: [{ category: 'board', id: 'classic' }],
        brains: 15,
        balanceAfter: 65,
        bonusDay: 2,
      },
    });

    render(<GuestImportModal />);
    expect(screen.getByTestId('guest-import-summary')).toHaveTextContent('Перенесём: 1 монстр, 1 скин, 15 мозгов');

    // Обрыв связи: снимок НЕ стирается.
    const spy = vi.spyOn(api, 'importGuestProgress').mockRejectedValueOnce(new TypeError('offline'));
    await act(async () => {
      await confirmGuestImport();
    });
    expect(readPendingGuestImport()).not.toBeNull();
    expect(screen.getByTestId('guest-import-error')).toBeInTheDocument();

    // Повтор: сервер отвечает 200 — снимок стирается, прогресс применяется.
    spy.mockResolvedValueOnce({
      import: { status: 'ready', monsters: [4], skins: [{ category: 'board', id: 'classic' }], brains: 15, balanceAfter: 65, bonusDay: 2 },
      progress: sampleProgress({ revision: 4, brains: 65 }),
    });
    await act(async () => {
      await confirmGuestImport();
    });
    expect(readPendingGuestImport()).toBeNull();
    expect(useBrainStore.getState().balance).toBe(65);

    // Выход: браузер полностью очищен, следующий игрок не видит чужих данных.
    resetLocalProgress();
    expect(useBrainStore.getState().balance).toBe(50);
    expect(useAlbumStore.getState().owned).toEqual([1]);
    expect(useInventoryStore.getState().board).toBe('cyan');
    expect(useSettings.getState().notation).toBe(DEFAULT_SETTINGS.notation);
    clearPendingGuestImport();
  });
});

describe('Подсказки гостю и метка «!» на аватаре (CHE-226)', () => {
  it('показывает одноразовые подсказки гостю и скрывает их после закрытия или входа', () => {
    const { rerender } = render(
      <>
        <GuestBadge />
        <GuestHintBanner kind="monster" />
        <GuestHintBanner kind="bonusDay2" />
        <GuestHintBanner kind="skin" />
      </>,
    );
    expect(screen.getByTestId('guest-unsaved-badge')).toHaveTextContent('!');
    expect(screen.getByTestId('guest-hint-monster')).toHaveTextContent('Сохраните альбом — войдите, чтобы не потерять монстров');
    expect(screen.getByTestId('guest-hint-bonusDay2')).toHaveTextContent('Ваша серия хранится только в этом браузере');
    expect(screen.getByTestId('guest-hint-skin')).toHaveTextContent('Создайте аккаунт, чтобы скин был на всех устройствах');

    // Закрытие одной подсказки одним нажатием.
    fireEvent.click(screen.getAllByRole('button', { name: 'Закрыть подсказку' })[0]!);
    expect(useGuestHints.getState().seen.monster).toBe(true);
    expect(screen.queryByTestId('guest-hint-monster')).toBeNull();

    // После входа в аккаунт все гостевые подсказки и метка «!» исчезают.
    act(() => {
      signInMock();
    });
    vi.spyOn(api, 'progress').mockResolvedValue(sampleProgress());
    vi.spyOn(api, 'accountSettings').mockResolvedValue(null);
    rerender(
      <>
        <GuestBadge />
        <GuestHintBanner kind="bonusDay2" />
        <GuestHintBanner kind="skin" />
      </>,
    );
    expect(screen.queryByTestId('guest-unsaved-badge')).toBeNull();
    expect(screen.queryByTestId('guest-hint-bonusDay2')).toBeNull();
    expect(screen.queryByTestId('guest-hint-skin')).toBeNull();
  });

  it('сервер ещё не хранит прогресс: цели браузера начинают новый день и отдают вчерашнюю награду', async () => {
    signInMock();
    vi.spyOn(api, 'progress').mockRejectedValue(new ApiRequestError(404, 'not_found', ''));
    vi.spyOn(api, 'accountSettings').mockResolvedValue(null);
    useBrainStore.setState({ balance: 50 });
    useQuestsStore.setState({ date: '2020-01-01', done: ['win'], claimed: [], carried: 0 });
    const loading = loadAccountProgress({ force: true });
    render(<DailyQuests onAction={vi.fn()} disabled={false} />);
    expect(useBrainStore.getState().balance).toBe(50); // пока сервер не ответил, за него не считаем
    await act(() => loading);
    expect(useQuestsStore.getState()).toMatchObject({ date: localDateKey(), done: [], carried: 5 });
    expect(useBrainStore.getState().balance).toBe(55);
    expect(screen.getByText(/Прошлая награда уже у вас/)).toBeInTheDocument();
  });
});

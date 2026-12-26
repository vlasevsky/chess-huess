import {
  AI_LEVEL_MONSTERS,
  ALBUM_STEP_REWARDS,
  BONUS_REWARDS,
  BRILLIANT_MONSTER,
  DEFAULT_ACCOUNT_SETTINGS,
  FIRST_MONSTER,
  FRIEND_MONSTER,
  MONSTER_PRICE,
  moveCheckPrice,
  PIECE_SET_IDS,
  PUZZLE_REWARDS,
  QUEST_REWARDS,
  SECRET_MONSTERS,
  SKIN_PRICES,
  START_BRAINS,
} from '@chess/contract';
import { describe, expect, it } from 'vitest';
import { PIECE_SETS } from '@/components/board/theme';
import * as album from '@/features/album/albumStore';
import { ALBUM_REWARDS } from '@/features/album/albumRewards';
import { DAILY_REWARDS } from '@/features/daily/dailyStore';
import { QUESTS } from '@/features/dailyQuests/questsStore';
import { TASK_DIFFICULTIES } from '@/features/dailyTasks/puzzlesDb';
import { BG_SKINS, BOARD_SKINS, PIECE_SKINS, type SkinItem } from '@/features/inventory/inventoryStore';
import { checkPrice } from '@/features/moveCheck/moveCheckStore';
import { DEFAULT_SETTINGS } from '@/features/settings/settingsStore';
import * as brains from './brainStore';
import * as shop from './buyMonster';

/** Гость играет по каталогам веба, аккаунт — по ценам сервера из контракта: они обязаны совпадать (CHE-223). */
describe('каталоги веба совпадают с контрактом', () => {
  const prices = (list: readonly SkinItem[]) =>
    Object.fromEntries(list.map((s) => [s.id, s.albumMonsters === undefined ? s.price : null]));

  it('скины и магазин', () => {
    expect({ board: prices(BOARD_SKINS), pieces: prices(PIECE_SKINS), background: prices(BG_SKINS) }).toEqual(SKIN_PRICES);
    expect(brains.START_BRAINS).toBe(START_BRAINS);
    expect(shop.MONSTER_PRICE).toBe(MONSTER_PRICE);
    const done = [0, 1, 2, 3, 4, 5, 6, 20];
    expect(done.map(checkPrice)).toEqual(done.map(moveCheckPrice));
  });

  it('монстры', () => {
    expect(album.AI_LEVEL_MONSTER).toEqual(AI_LEVEL_MONSTERS);
    expect([album.FIRST_MONSTER, album.FRIEND_MONSTER, album.BRILLIANT_MONSTER]).toEqual([FIRST_MONSTER, FRIEND_MONSTER, BRILLIANT_MONSTER]);
    expect(album.SECRET_MONSTERS.map((m) => m.no)).toEqual([...SECRET_MONSTERS]);
  });

  it('награды', () => {
    expect(Object.fromEntries(DAILY_REWARDS.map((r) => [r.day, r.brains]))).toEqual(BONUS_REWARDS);
    expect(Object.fromEntries(QUESTS.map((q) => [q.id, q.reward]))).toEqual(QUEST_REWARDS);
    expect(Object.fromEntries(TASK_DIFFICULTIES.map((d) => [d.id, d.reward]))).toEqual(PUZZLE_REWARDS);
    expect(Object.fromEntries(ALBUM_REWARDS.map((r) => [r.count, r.brains ? { brains: r.brains } : { skin: r.skin }]))).toEqual(ALBUM_STEP_REWARDS);
  });

  it('настройки: те же, кроме звука и «Уменьшить анимации» — они свои на каждом устройстве', () => {
    const { sound, reduceMotion, ...shared } = DEFAULT_SETTINGS;
    expect(sound).toBe(true);
    expect(reduceMotion).toBe(false);
    expect(shared).toEqual(DEFAULT_ACCOUNT_SETTINGS);
    expect(Object.keys(PIECE_SETS)).toEqual([...PIECE_SET_IDS]);
  });
});

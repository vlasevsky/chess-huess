'use client';

import { monsterByNo, monsterImage, useAlbumStore } from './albumStore';

/** Награда открыла монстра: показываем его и ведём в альбом. */
export function NewMonsterNote({ no }: { no: number }) {
  const monster = monsterByNo(no);
  if (!monster) return null;
  return (
    <button
      type="button"
      className="album-new"
      data-testid="album-new"
      onClick={() => useAlbumStore.getState().setOpen(true)}
    >
      <img src={monsterImage(no)} alt="" width={52} height={52} draggable={false} />
      <span>
        Новый монстр в альбоме
        <b>{monster.name}</b>
      </span>
    </button>
  );
}

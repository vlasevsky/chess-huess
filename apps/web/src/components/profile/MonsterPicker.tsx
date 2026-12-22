'use client';

import { ALBUM, monsterByNo, useAlbumStore } from '@/features/album/albumStore';
import { isSharedAvatar } from '@/features/profile/profile';
import { Avatar } from './Avatar';

/** Выбор аватарки из монстров, открытых в альбоме (CHE-181): слева выбранный крупно, справа полка из 20 мест. */
export function MonsterPicker({ value, onChange }: { value: number; onChange: (no: number) => void }) {
  const owned = useAlbumStore((s) => s.owned);
  const current = monsterByNo(value);
  const count = ALBUM.filter((m) => owned.includes(m.no)).length;
  return (
    <fieldset className="group">
      <legend className="label">Аватарка</legend>
      <div className="mpick">
        <div className="mpick-now">
          <span key={value} className="mpick-face" aria-hidden>
            <Avatar id={value} size={128} />
          </span>
          <b>{current?.name}</b>
          {current && (
            <span className="album-stars" role="img" aria-label={`Редкость: ${current.stars} из 3`}>
              {'★'.repeat(current.stars)}
            </span>
          )}
        </div>
        <div className="mpick-grid">
          {ALBUM.map((m) =>
            owned.includes(m.no) ? (
              <label key={m.no} className={`mpick-one${value === m.no ? ' on' : ''}`} title={m.name}>
                <input
                  type="radio"
                  name="avatar"
                  value={m.no}
                  aria-label={m.name}
                  checked={value === m.no}
                  onChange={() => onChange(m.no)}
                  className="visually-hidden"
                />
                <Avatar id={m.no} size={52} />
              </label>
            ) : (
              <span key={m.no} className="mpick-one locked" title="Ещё не найден" aria-hidden>
                {m.no}
              </span>
            ),
          )}
        </div>
      </div>
      <p className="hint-text">
        {isSharedAvatar(value)
          ? `Открыто ${count} из ${ALBUM.length}. Новых дают победы над ИИ, 7-й день бонуса и сложная задача дня.`
          : 'Этого монстра пока видите только вы, соперникам показываем Рожка.'}
      </p>
    </fieldset>
  );
}

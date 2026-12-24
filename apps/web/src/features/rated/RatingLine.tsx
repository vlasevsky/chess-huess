import type { PlayerInfo } from '@chess/contract';

/** «Рейтинг 1247» в карточке игрока. */
export function RatingLine({ player }: { player: Pick<PlayerInfo, 'rating'> }) {
  return (
    <p className="rating-line">
      <span>
        Рейтинг <b>{player.rating}</b>
      </span>
    </p>
  );
}

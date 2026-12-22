import type { PlayerInfo } from '@chess/contract';
import { ratingText } from './rating';

/** «Рейтинг 1247» в карточке игрока. */
export function RatingLine({ player }: { player: Pick<PlayerInfo, 'rating' | 'ratingProvisional'> }) {
  return (
    <p className="rating-line" title={player.ratingProvisional ? 'Первые 10 партий рейтинг уточняется' : undefined}>
      <span>
        Рейтинг <b>{ratingText(player)}</b>
      </span>
    </p>
  );
}

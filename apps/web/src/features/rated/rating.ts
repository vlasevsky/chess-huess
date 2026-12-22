import type { PlayerInfo } from '@chess/contract';

type Rated = Pick<PlayerInfo, 'rating' | 'ratingProvisional'>;

/** «1247», в калибровке «1247?». */
export const ratingText = (p: Rated): string => `${p.rating}${p.ratingProvisional ? '?' : ''}`;

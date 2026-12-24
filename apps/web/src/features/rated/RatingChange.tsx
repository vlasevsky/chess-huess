import type { RatingChange } from '@chess/contract';

/** «+14», «−2», «0»: знак есть всегда, смысл не только в цвете. */
export function ratingDelta({ before, after }: RatingChange): string {
  const diff = after - before;
  return diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : '0';
}

/** «1261 (+14)» в итоге партии. */
export function RatingResult({ change, provisional }: { change: RatingChange; provisional: boolean }) {
  const diff = change.after - change.before;
  return (
    <div className="rating-result" data-testid="rating-result">
      <p>
        <span className="visually-hidden">Ваш рейтинг </span>
        {change.after} <span className={diff > 0 ? 'up' : diff < 0 ? 'down' : undefined}>({ratingDelta(change)})</span>
      </p>
      {provisional && <small>Первые 10 партий рейтинг уточняется</small>}
    </div>
  );
}

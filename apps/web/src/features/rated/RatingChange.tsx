import type { RatingChange } from '@chess/contract';

/** «1261 (+14)» в итоге партии. Знак есть всегда: смысл не только в цвете. */
export function RatingResult({ change, provisional }: { change: RatingChange; provisional: boolean }) {
  const diff = change.after - change.before;
  const text = diff > 0 ? `+${diff}` : diff < 0 ? `−${-diff}` : '0';
  return (
    <div className="rating-result" data-testid="rating-result">
      <p>
        <span className="visually-hidden">Ваш рейтинг </span>
        {change.after}
        {provisional && '?'} <span className={diff > 0 ? 'up' : diff < 0 ? 'down' : undefined}>({text})</span>
      </p>
      {provisional && <small>Первые 10 партий рейтинг уточняется</small>}
    </div>
  );
}

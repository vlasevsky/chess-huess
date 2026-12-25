/** «Реванш» на первом шаге конца партии: подпись и, если нужно, строка пояснения под ней. */
export function RematchChip({
  label = 'Реванш',
  note,
  title,
  gold = false,
  disabled = false,
  busy = false,
  onClick,
}: {
  label?: string;
  note?: string;
  title?: string;
  gold?: boolean;
  disabled?: boolean;
  busy?: boolean;
  onClick?: () => void;
}) {
  return (
    <button type="button" className={`btn end-rematch${gold ? ' gold' : ''}`} disabled={disabled || busy} aria-busy={busy} title={title} onClick={onClick}>
      {label}
      {note && <small role="status">{note}</small>}
    </button>
  );
}

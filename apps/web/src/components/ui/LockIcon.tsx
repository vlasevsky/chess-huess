/** Замок «ещё закрыто»: размер — от шрифта рядом. */
export function LockIcon() {
  return (
    <svg className="lock-icon" viewBox="0 0 12 14" aria-hidden>
      <path fill="none" stroke="currentColor" strokeWidth="2" d="M3 7V4.5a3 3 0 0 1 6 0V7" />
      <rect x="1" y="6" width="10" height="7.5" rx="2" fill="currentColor" />
    </svg>
  );
}

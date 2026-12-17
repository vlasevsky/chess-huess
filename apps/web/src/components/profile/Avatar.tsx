import type { AvatarId } from '@chess/contract';
import { useId } from 'react';
import { AVATARS } from '@/features/profile/profile';

/**
 * Палитры пресетов (Art §4): Страж — золото и сталь, Алхимик — глубокий синий со свечением,
 * Плут — изумруд и медь. Портреты — заглушки, рисуем сами простыми фигурами.
 */
const PALETTE: Record<AvatarId, { bg: [string, string]; ring: string; main: string; trim: string }> = {
  1: { bg: ['#3b3f4a', '#1c1e25'], ring: '#d9b45a', main: '#b9c0cc', trim: '#e6c46a' },
  2: { bg: ['#2b4a9a', '#0f1838'], ring: '#7fb4ff', main: '#24357a', trim: '#bfe0ff' },
  3: { bg: ['#1f6b52', '#0b2a22'], ring: '#c9834a', main: '#1d4d3d', trim: '#d9945a' },
};

/** Силуэт: шлем с гребнем, остроконечная шляпа со звездой, капюшон с маской. */
function Figure({ id, p }: { id: AvatarId; p: (typeof PALETTE)[AvatarId] }) {
  if (id === 1) {
    return (
      <g>
        <path d="M16 46 C16 30 22 20 32 20 C42 20 48 30 48 46 Z" fill={p.main} />
        <path d="M30 12 C34 14 36 18 34 22 L30 22 Z" fill={p.trim} />
        <rect x="21" y="33" width="22" height="4" rx="2" fill="#1c1e25" />
        <rect x="31" y="33" width="2" height="11" fill="#1c1e25" />
        <path d="M12 50 C18 44 46 44 52 50 L52 56 L12 56 Z" fill={p.trim} />
      </g>
    );
  }
  if (id === 2) {
    return (
      <g>
        <circle cx="32" cy="38" r="9" fill="#e9d3b8" />
        <path d="M14 34 L50 34 L44 30 L34 8 L26 26 L20 30 Z" fill={p.main} stroke={p.trim} strokeWidth="1.5" />
        <path d="M33 16 l1.4 3 3.2 .4 -2.4 2.2 .6 3.2 -2.8 -1.6 -2.8 1.6 .6 -3.2 -2.4 -2.2 3.2 -.4 Z" fill={p.trim} />
        <path d="M12 56 C14 46 22 44 32 44 C42 44 50 46 52 56 Z" fill={p.main} />
        <path d="M27 46 L32 54 L37 46" fill="none" stroke={p.trim} strokeWidth="1.5" />
      </g>
    );
  }
  return (
    <g>
      <path d="M14 56 C14 36 20 16 32 14 C44 16 50 36 50 56 Z" fill={p.main} />
      <path d="M22 50 C22 34 26 26 32 26 C38 26 42 34 42 50 Z" fill="#0b1a15" />
      <rect x="23" y="34" width="18" height="5" rx="2.5" fill={p.trim} />
      <circle cx="28" cy="36.5" r="1.3" fill="#0b1a15" />
      <circle cx="36" cy="36.5" r="1.3" fill="#0b1a15" />
      <path d="M14 56 C20 50 26 48 32 50 C38 48 44 50 50 56 Z" fill={p.trim} opacity="0.85" />
    </g>
  );
}

/** Портрет аватара в круглой рамке. `id` вне 1..3 (старый сервер без поля) — нейтральный кружок. */
export function Avatar({ id, size = 32, className }: { id: AvatarId | null | undefined; size?: number; className?: string }) {
  // Символы useId (двоеточия, «») ломают url(#…) в части браузеров.
  const uid = 'av' + useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const name = AVATARS.find((a) => a.id === id)?.name;
  if (!id || !name) {
    return <span className={`avatar avatar-empty ${className ?? ''}`} style={{ width: size, height: size }} aria-hidden />;
  }
  const p = PALETTE[id];
  const bg = `${uid}-bg`;
  const glow = `${uid}-glow`;
  return (
    <svg
      className={`avatar ${className ?? ''}`}
      width={size}
      height={size}
      viewBox="0 0 64 64"
      role="img"
      aria-label={`Аватар: ${name}`}
      data-avatar={id}
    >
      <defs>
        <radialGradient id={bg} cx="50%" cy="35%" r="70%">
          <stop offset="0" stopColor={p.bg[0]} />
          <stop offset="1" stopColor={p.bg[1]} />
        </radialGradient>
        <radialGradient id={glow} cx="50%" cy="30%" r="45%">
          <stop offset="0" stopColor={p.ring} stopOpacity={id === 2 ? 0.55 : 0.18} />
          <stop offset="1" stopColor={p.ring} stopOpacity="0" />
        </radialGradient>
        <clipPath id={`${uid}-clip`}>
          <circle cx="32" cy="32" r="29" />
        </clipPath>
      </defs>
      <circle cx="32" cy="32" r="29" fill={`url(#${bg})`} />
      <g clipPath={`url(#${uid}-clip)`}>
        <circle cx="32" cy="26" r="26" fill={`url(#${glow})`} />
        <Figure id={id} p={p} />
      </g>
      <circle cx="32" cy="32" r="29.5" fill="none" stroke={p.ring} strokeWidth="3" />
    </svg>
  );
}

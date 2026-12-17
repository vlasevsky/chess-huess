import type { AvatarId } from '@chess/contract';
import { AVATARS } from '@/features/profile/profile';

/** Портреты темы «Зал Мастера» (контракт: 1 — рыцарь, 2 — маг, 3 — плут), уже в круглой золотой рамке. */
export const AVATAR_SRC: Record<AvatarId, string> = {
  1: '/assets/theme/master-hall/avatar-knight.webp',
  2: '/assets/theme/master-hall/avatar-mage.webp',
  3: '/assets/theme/master-hall/avatar-rogue.webp',
};

/** Портрет аватара. `id` вне 1..3 (старый сервер без поля) — нейтральный пустой круг. */
export function Avatar({ id, size = 32, className }: { id: AvatarId | null | undefined; size?: number; className?: string }) {
  const name = AVATARS.find((a) => a.id === id)?.name;
  if (!id || !name) {
    return <span className={`avatar avatar-empty ${className ?? ''}`} style={{ width: size, height: size }} aria-hidden />;
  }
  return (
    <img
      className={`avatar ${className ?? ''}`}
      src={AVATAR_SRC[id]}
      width={size}
      height={size}
      alt={`Аватар: ${name}`}
      data-avatar={id}
      draggable={false}
    />
  );
}

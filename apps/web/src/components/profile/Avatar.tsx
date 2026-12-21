import { AI_LEVEL_NAMES, type AiLevel, type AvatarId } from '@chess/contract';
import { AVATARS } from '@/features/profile/profile';

/** Портреты темы «Зал Мастера» (CHE-136: 1 — рыцарь, 2 — маг, 3 — плут), в круглой золотой рамке. */
export const AVATAR_SRC: Record<AvatarId, string> = {
  1: '/assets/theme/master-hall/avatar-knight.png',
  2: '/assets/theme/master-hall/avatar-mage.png',
  3: '/assets/theme/master-hall/avatar-rogue.png',
};

/** 5 портретов уровней ИИ «Зала Мастера» (CHE-86, CHE-88, CHE-136). */
export const AI_AVATAR_SRC: Record<AiLevel, string> = {
  1: '/assets/theme/master-hall/ai-1.png',
  2: '/assets/theme/master-hall/ai-2.png',
  3: '/assets/theme/master-hall/ai-3.png',
  4: '/assets/theme/master-hall/ai-4.png',
  5: '/assets/theme/master-hall/ai-5.png',
};

/** Портрет аватара гостя. `id` вне 1..3 — нейтральный пустой круг. */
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

/** Портрет соперника-ИИ по уровню (1..5). */
export function AiAvatar({ level = 3, size = 32, className }: { level?: AiLevel; size?: number; className?: string }) {
  return (
    <img
      className={`avatar ai-portrait ${className ?? ''}`}
      src={AI_AVATAR_SRC[level]}
      width={size}
      height={size}
      alt={`ИИ: ${AI_LEVEL_NAMES[level]}`}
      data-ai-level={level}
      draggable={false}
    />
  );
}

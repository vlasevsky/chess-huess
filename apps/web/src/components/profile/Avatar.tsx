import { AI_LEVEL_NAMES, type AiLevel, type AvatarId } from '@chess/contract';
import { AVATARS } from '@/features/profile/profile';

/** Портреты-монстрики аватаров (1..3, ?v=2 для сброса кэша CDN). */
export const AVATAR_SRC: Record<AvatarId, string> = {
  1: '/assets/theme/monsters/avatar-1.svg?v=2',
  2: '/assets/theme/monsters/avatar-2.svg?v=2',
  3: '/assets/theme/monsters/avatar-3.svg?v=2',
};

/** 5 портретов-монстриков уровней ИИ (1 — Ученик в каске … 5 — Архимаг). */
export const AI_AVATAR_SRC: Record<AiLevel, string> = {
  1: '/assets/theme/monsters/ai-1.svg?v=2',
  2: '/assets/theme/monsters/ai-2.svg?v=2',
  3: '/assets/theme/monsters/ai-3.svg?v=2',
  4: '/assets/theme/monsters/ai-4.svg?v=2',
  5: '/assets/theme/monsters/ai-5.svg?v=2',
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

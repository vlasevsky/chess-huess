import { AI_LEVEL_NAMES, type AiLevel } from '@chess/contract';
import { monsterByNo } from '@/features/album/albumStore';

/** Портрет монстра альбома: та же картинка, что на карточке, но без рамки и номера. */
export const avatarSrc = (no: number): string => `/assets/avatars/monsters/m${String(no).padStart(2, '0')}.webp`;

/** 5 портретов-монстриков уровней ИИ (1 — Ученик … 5 — Архимаг). */
export const AI_AVATAR_SRC: Record<AiLevel, string> = {
  1: '/assets/avatars/ai-1.png',
  2: '/assets/avatars/ai-2.png',
  3: '/assets/avatars/ai-3.png',
  4: '/assets/avatars/ai-4.png',
  5: '/assets/avatars/ai-5.png',
};

/** Аватар игрока: `id` — номер монстра альбома. Неизвестный номер — нейтральный пустой круг. */
export function Avatar({ id, size = 32, className }: { id: number | null | undefined; size?: number; className?: string }) {
  const name = id ? monsterByNo(id)?.name : undefined;
  if (!id || !name) {
    return <span className={`avatar avatar-empty ${className ?? ''}`} style={{ width: size, height: size }} aria-hidden />;
  }
  return (
    <img
      className={`avatar ${className ?? ''}`}
      src={avatarSrc(id)}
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

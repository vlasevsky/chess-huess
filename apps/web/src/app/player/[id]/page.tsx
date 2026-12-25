import type { Metadata } from 'next';
import { linkPreview, SITE_NAME } from '@/features/about/brand';
import { PlayerScreen } from '@/features/friends/PlayerScreen';

const DESCRIPTION = 'Откройте мой профиль и сыграйте со мной в шахматы.';

export const metadata: Metadata = {
  title: 'Профиль игрока',
  description: DESCRIPTION,
  ...linkPreview(`Добавьте меня в друзья на ${SITE_NAME}`, DESCRIPTION),
  robots: { index: false },
};

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlayerScreen playerId={id} />;
}

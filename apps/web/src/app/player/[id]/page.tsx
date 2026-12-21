import type { Metadata } from 'next';
import { PlayerScreen } from '@/features/friends/PlayerScreen';

export const metadata: Metadata = {
  title: 'Игрок',
  description: 'Добавьте игрока в друзья и сыграйте с ним партию в Chess-Huess.',
  openGraph: {
    title: 'Добавьте меня в друзья — Chess-Huess',
    description: 'Откройте страницу игрока и сыграйте с ним партию в шахматы.',
    type: 'website',
    locale: 'ru_RU',
  },
  robots: { index: false },
};

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlayerScreen playerId={id} />;
}

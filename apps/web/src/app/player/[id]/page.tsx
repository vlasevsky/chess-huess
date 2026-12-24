import type { Metadata } from 'next';
import { linkPreview, SITE_NAME } from '@/features/about/brand';
import { PlayerScreen } from '@/features/friends/PlayerScreen';

const DESCRIPTION = 'Open my profile and play a game of chess with me.';

export const metadata: Metadata = {
  title: 'Player',
  description: DESCRIPTION,
  ...linkPreview(`Add me as a friend on ${SITE_NAME}`, DESCRIPTION),
  robots: { index: false },
};

export default async function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PlayerScreen playerId={id} />;
}

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { AlbumGoalScreen } from '@/features/album/AlbumGoalScreen';
import { GOAL_NUMBERS, isAlbumPlay, monsterGoal } from '@/features/album/goals';

interface Props {
  params: Promise<{ no: string }>;
}

/** Страниц ровно столько, сколько целей. Вариант выключен — ни одной, адрес отвечает 404 (CHE-297). */
export const dynamicParams = false;
export const generateStaticParams = () => (isAlbumPlay() ? GOAL_NUMBERS.map((no) => ({ no: String(no) })) : []);

export const metadata: Metadata = {
  title: 'Монстр из альбома',
  description: 'Партия, которая может открыть нового монстра в альбоме.',
  robots: { index: false },
};

export default async function AlbumGoalPage({ params }: Props) {
  const no = Number((await params).no);
  if (!isAlbumPlay() || !monsterGoal(no)) notFound();
  return <AlbumGoalScreen key={no} no={no} />;
}

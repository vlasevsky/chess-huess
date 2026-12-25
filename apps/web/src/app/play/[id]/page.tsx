import type { Metadata } from 'next';
import { linkPreview } from '@/features/about/brand';
import { fetchInvite, inviteTexts } from '@/features/online/invitePreview';
import { OnlineGame } from '@/features/online/OnlineGame';

interface Props {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ code?: string | string[] }>;
}

export async function generateMetadata({ params, searchParams }: Props): Promise<Metadata> {
  const { id } = await params;
  const { code } = await searchParams;
  const { title, description } = inviteTexts(typeof code === 'string' ? await fetchInvite(id, code) : null);
  return { title: 'Приглашение в партию', description, ...linkPreview(title, description, 'ru'), robots: { index: false } };
}

export default async function OnlineGamePage({ params, searchParams }: Props) {
  const { id } = await params;
  const { code } = await searchParams;
  return <OnlineGame gameId={id} code={typeof code === 'string' ? code : null} />;
}

import type { Metadata } from 'next';
import { OnlineGame } from '@/features/online/OnlineGame';

export const metadata: Metadata = {
  title: 'Приглашение на партию',
  description: 'Откройте ссылку, чтобы присоединиться к шахматной партии в Chess-Huess.',
  openGraph: {
    title: 'Вас зовут на партию — Chess-Huess',
    description: 'Откройте ссылку, чтобы сесть за доску и сыграть партию без регистрации.',
    type: 'website',
    locale: 'ru_RU',
  },
  twitter: {
    card: 'summary',
    title: 'Вас зовут на партию — Chess-Huess',
    description: 'Откройте ссылку, чтобы сесть за доску без регистрации.',
  },
};

export default async function OnlineGamePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const { id } = await params;
  const { code } = await searchParams;
  return <OnlineGame gameId={id} code={typeof code === 'string' ? code : null} />;
}

import { OnlineGame } from '@/features/online/OnlineGame';

export default async function OnlineGamePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ code?: string | string[] }>;
}) {
  const { id } = await params;
  const { code } = await searchParams;
  return (
    <main>
      <header>
        <h1>Магические шахматы</h1>
      </header>
      <OnlineGame gameId={id} code={typeof code === 'string' ? code : null} />
    </main>
  );
}

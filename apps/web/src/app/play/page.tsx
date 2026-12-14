import { CreateGame } from '@/features/online/CreateGame';

export default function PlayPage() {
  return (
    <main>
      <header>
        <h1>Магические шахматы</h1>
      </header>
      <section className="play-page">
        <CreateGame />
      </section>
    </main>
  );
}

import { SceneLoader } from '@/components/scene/SceneLoader';

export default function HomePage() {
  return (
    <main>
      <header>
        <h1>Chess Huess</h1>
      </header>
      <section className="scene" aria-label="3D-сцена">
        <SceneLoader />
      </section>
    </main>
  );
}

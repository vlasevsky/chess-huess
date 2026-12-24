'use client';

import type { TimeControl } from '@chess/contract';
import { useRouter } from 'next/navigation';
import { useRated } from './ratedStore';

/** «Новая партия» после рейтинговой: сразу новый поиск с тем же временем, его видно на главной. */
export function NewRatedGame({ timeControl, primary = false }: { timeControl: TimeControl; primary?: boolean }) {
  const router = useRouter();
  const busy = useRated((s) => s.busy);
  return (
    <button
      type="button"
      className={`btn block${primary ? ' primary' : ''}`}
      disabled={busy}
      aria-busy={busy}
      onClick={async () => {
        await useRated.getState().start(timeControl);
        router.push('/');
      }}
    >
      Новая партия
    </button>
  );
}

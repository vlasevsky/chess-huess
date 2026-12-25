'use client';

import type { TimeControl } from '@chess/contract';
import { useRouter } from 'next/navigation';
import { useAlive } from '@/components/ui/useAlive';
import { useRated } from './ratedStore';

/** «Новая партия» после рейтинговой: сразу новый поиск с тем же временем, его видно на главной. */
export function NewRatedGame({ timeControl, primary = false }: { timeControl: TimeControl; primary?: boolean }) {
  const router = useRouter();
  const alive = useAlive();
  const busy = useRated((s) => s.busy);
  return (
    <button
      type="button"
      className={`btn block${primary ? ' primary' : ' wait'}`}
      disabled={busy}
      aria-busy={busy}
      onClick={async () => {
        await useRated.getState().start(timeControl);
        if (alive()) router.push('/');
      }}
    >
      Новая партия
    </button>
  );
}

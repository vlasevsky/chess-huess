// @vitest-environment node
// Ручной замер «Проверки хода» (долго, в CI не запускается):
//   MOVE_CHECK_BENCH=1 pnpm --filter @chess/web exec vitest run check.bench
// Как в браузере: на каждую проверку — новый движок (запуск WASM + две оценки), потом dispose.
import { createGame } from '@chess/chess-core';
import { createNodeEngine } from '@chess/chess-core/node';
import { describe, expect, it } from 'vitest';
import { runMoveCheck } from './check';

// Фишер — Спасский, 1972, 6-я партия (как в бенчмарке разбора chess-core).
const SANS = `c4 e6 Nf3 d5 d4 Nf6 Nc3 Be7 Bg5 O-O e3 h6 Bh4 b6 cxd5 Nxd5 Bxe7 Qxe7 Nxd5 exd5 Rc1 Be6
Qa4 c5 Qa3 Rc8 Bb5 a6 dxc5 bxc5 O-O Ra7 Be2 Nd7 Nd4 Qf8 Nxe6 fxe6 e4 d4 f4 Qe7 e5 Rb8 Bc4 Kh8
Qh3 Nf8 b3 a5 f5 exf5 Rxf5 Nh7 Rcf1 Qd8 Qg3 Re7 h4 Rbb7 e6 Rbc7 Qe5 Qe8 a4 Qd8`.split(/\s+/);

function positions() {
  const g = createGame();
  const out: { fenBefore: string; uci: string; ply: number }[] = [];
  SANS.forEach((san, ply) => {
    const fenBefore = g.fen();
    const uci = g.legalMoves().find((m) => m.san === san)!.uci;
    g.move(uci);
    out.push({ fenBefore, uci, ply });
  });
  return out;
}

describe.skipIf(!process.env['MOVE_CHECK_BENCH'])('замер проверки хода', () => {
  it.each([12, 10])('depth %i', async (depth) => {
    const all = positions();
    // Каждый 4-й полуход: дебют, миттельшпиль, эндшпиль.
    const sample = all.filter((_, i) => i % 4 === 0);
    const times: number[] = [];
    for (const p of sample) {
      const t0 = performance.now();
      const r = await runMoveCheck(p, () => createNodeEngine(), { depth });
      times.push(performance.now() - t0);
      expect(Object.keys(r).sort()).toEqual(['cls', 'ply']);
    }
    times.sort((a, b) => a - b);
    const avg = times.reduce((s, t) => s + t, 0) / times.length;
    const p90 = times[Math.floor(times.length * 0.9)]!;
    console.log(
      `depth ${depth}: ${times.length} проверок, среднее ${(avg / 1000).toFixed(2)} с, ` +
        `p90 ${(p90 / 1000).toFixed(2)} с, максимум ${(times.at(-1)! / 1000).toFixed(2)} с`,
    );
  }, 600_000);
});

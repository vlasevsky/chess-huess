// Ручной бенчмарк разбора (долго, в CI не запускается):
//   ANALYSIS_BENCH=1 pnpm --filter @chess/chess-core test -- analysis.bench
// Node-процесс со Stockfish lite single-thread — та же сборка, что в браузере (Web Worker).
import { describe, expect, it } from 'vitest';
import { REVIEW_DEPTH, analyzeGame, summarizeGame } from '../src/index';
import { createNodeEngine } from '../src/node';

// Фишер — Спасский, 1972, 6-я партия: 41 ход, 81 полуход.
const PGN = `[Result "1-0"]

1. c4 e6 2. Nf3 d5 3. d4 Nf6 4. Nc3 Be7 5. Bg5 O-O 6. e3 h6 7. Bh4 b6 8. cxd5 Nxd5
9. Bxe7 Qxe7 10. Nxd5 exd5 11. Rc1 Be6 12. Qa4 c5 13. Qa3 Rc8 14. Bb5 a6 15. dxc5 bxc5
16. O-O Ra7 17. Be2 Nd7 18. Nd4 Qf8 19. Nxe6 fxe6 20. e4 d4 21. f4 Qe7 22. e5 Rb8
23. Bc4 Kh8 24. Qh3 Nf8 25. b3 a5 26. f5 exf5 27. Rxf5 Nh7 28. Rcf1 Qd8 29. Qg3 Re7
30. h4 Rbb7 31. e6 Rbc7 32. Qe5 Qe8 33. a4 Qd8 34. R1f2 Qe8 35. R2f3 Qd8 36. Bd3 Qe8
37. Qe4 Nf6 38. Rxf6 gxf6 39. Rxf6 Kg8 40. Bc4 Kh8 41. Qf4 1-0`;

describe.skipIf(!process.env['ANALYSIS_BENCH'])('бенчмарк разбора', () => {
  it.each([REVIEW_DEPTH, 10])('41 ход, depth %i', async (depth) => {
    const engine = createNodeEngine();
    try {
      const t0 = performance.now();
      const a = await analyzeGame(PGN, { depth, engine });
      const sec = (performance.now() - t0) / 1000;
      const s = summarizeGame(a, PGN);
      console.log(
        `depth ${depth}: ${sec.toFixed(1)} с, точность w ${a.accuracy.w} / b ${a.accuracy.b}, ` +
          `титулы ${s.w.title} / ${s.b.title}`,
      );
      console.log(a.moves.map((m) => m.classification[0]).join(''));
      expect(a.moves).toHaveLength(81);
    } finally {
      engine.dispose();
    }
  }, 300_000);
});

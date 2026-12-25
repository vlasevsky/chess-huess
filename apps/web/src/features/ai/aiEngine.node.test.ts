// @vitest-environment node
// Настоящий Stockfish WASM (в дочернем процессе Node) против случайного игрока через стор режима.
import { createNodeEngine } from '@chess/chess-core/node';
import { AI_LEVELS, type AiLevel } from '@chess/contract';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { memoryStorage } from '@/test/memoryStorage';

// Своё хранилище, чтобы тест не зависел от того, есть ли localStorage в Node. Сторы ищут его при загрузке модуля.
vi.stubGlobal('localStorage', memoryStorage());
const { isAiTurn, rulesOf, useAiStore } = await import('./aiStore');

/** Детерминированный «случайный» игрок. */
function rng(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

// Случайные ходы младших уровней повторяемы. Сам Stockfish на низком уровне — нет, поэтому исход партии не проверяем.
const engine = createNodeEngine({ random: rng(251) });
afterAll(() => {
  engine.dispose();
  vi.unstubAllGlobals();
});

async function playOut(level: AiLevel, maxPlies: number, random: () => number) {
  const store = useAiStore.getState;
  store().toSetup();
  store().setLevel(level);
  store().setColorChoice('random');
  store().start(random);
  while (store().phase === 'playing' && store().moves.length < maxPlies) {
    const rules = rulesOf(store().moves);
    if (isAiTurn(store())) {
      expect(store().move(await engine.bestMove(rules.fen(), level))).toBe(true);
    } else {
      const legal = rules.legalMoves();
      store().move(legal[Math.floor(random() * legal.length)]!.uci);
    }
  }
}

describe('Против ИИ с настоящим движком', () => {
  it.each(AI_LEVELS)('уровень %i делает легальные ходы', async (level) => {
    await playOut(level, 6, rng(level));
    expect(useAiStore.getState().moves).toHaveLength(6);
  });

  it('партия доигрывается до конца (уровень 1 против случайного игрока)', async () => {
    await playOut(1, 1000, rng(7));
    const s = useAiStore.getState();
    expect(s.phase).toBe('over');
    expect(s.endReason).not.toBeNull();
  }, 120_000);
});

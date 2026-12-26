// Правила шахмат поверх chess.js (docs/contract.md §5). Владелец: Logic (CHE-5).
import { Chess, DEFAULT_POSITION, type Move as ChessJsMove, type Square } from 'chess.js';
import type { Color, EndReason, FEN, GameResult, Move, SAN, UCI } from '@chess/contract';

export const START_FEN: FEN = DEFAULT_POSITION;

export type Promotion = 'q' | 'r' | 'b' | 'n';

export interface LegalMove {
  from: string;
  to: string;
  san: SAN;
  uci: UCI;
  promotion?: Promotion;
}

/** Фигура на клетке: цвет и вид ('p', 'n', 'b', 'r', 'q', 'k'). */
export interface PieceInfo {
  color: Color;
  kind: 'p' | 'n' | 'b' | 'r' | 'q' | 'k';
}

export interface GameStatusInfo {
  over: boolean;
  result: GameResult;
  reason: EndReason | null;
  inCheck: boolean;
}

export interface ChessGame {
  fen(): FEN;
  pgn(): string;
  turn(): Color;
  legalMoves(square?: string): LegalMove[];
  pieceAt(square: string): PieceInfo | null;
  /**
   * Фигура стороны, чья очередь, так ходит, но её король остался бы под шахом (CHE-282).
   * Без `to` — есть ли у фигуры хоть один такой ход. Рокировку не рассматривает.
   */
  exposesKing(from: string, to?: string): boolean;
  /**
   * Делает ход в UCI ('e2e4', 'e7e8q'). Возвращает `Move` из контракта или `null`,
   * если ход нелегальный. `gameId` пустой, `clockMs` — null: их заполняет вызывающий.
   */
  move(uci: UCI): Move | null;
  undo(): void;
  status(): GameStatusInfo;
}

const UCI_RE = /^([a-h][1-8])([a-h][1-8])([qrbn])?$/;

function toUci(m: ChessJsMove): UCI {
  return m.from + m.to + (m.promotion ?? '');
}

function toLegal(m: ChessJsMove): LegalMove {
  const lm: LegalMove = { from: m.from, to: m.to, san: m.san, uci: toUci(m) };
  if (m.promotion) lm.promotion = m.promotion as Promotion;
  return lm;
}

/** Номер полухода, который будет сделан следующим в позиции `fen`. */
export function nextPly(fen: FEN): number {
  const parts = fen.split(' ');
  const fullmove = Number(parts[5] ?? 1);
  return (fullmove - 1) * 2 + (parts[1] === 'b' ? 2 : 1);
}

export function isValidFen(fen: FEN): boolean {
  try {
    new Chess(fen);
    return true;
  } catch {
    return false;
  }
}

/**
 * Ходы партии из текста PGN сервера (`Game.pgn`: «1. e4 e5 2. Nf3», без заголовков и комментариев).
 * Обрывается на первом ходе, которого не понял. `limit` — сколько полуходов нужно.
 */
export function movesFromPgn(movetext: string, fen: FEN = START_FEN, limit = Infinity): UCI[] {
  const chess = new Chess(fen);
  const ucis: UCI[] = [];
  for (const san of sansOf(movetext)) {
    if (ucis.length >= limit) break;
    try {
      ucis.push(toUci(chess.move(san)));
    } catch {
      break;
    }
  }
  return ucis;
}

/** Сколько полуходов в тексте PGN; ходы не проверяет. */
export const countPlies = (movetext: string): number => sansOf(movetext).length;

const sansOf = (movetext: string): string[] => movetext.split(/\s+/).filter((t) => t && !/^\d+\.+$/.test(t));

/** Куда фигура дошла бы, если не смотреть на шах своему королю. */
function reachable(chess: Chess, from: string, king: boolean): string[] {
  const own = chess.turn();
  if (king) {
    const file = from.charCodeAt(0);
    const rank = Number(from[1]);
    return [-1, 0, 1].flatMap((df) =>
      [-1, 0, 1].map((dr) => `${String.fromCharCode(file + df)}${rank + dr}`).filter((sq) => /^[a-h][1-8]$/.test(sq) && chess.get(sq as Square)?.color !== own),
    );
  }
  // На месте короля — конь: клетка занята, а chess.js без короля шахи не проверяет.
  const [board, ...rest] = chess.fen({ forceEnpassantSquare: true }).split(' ') as [string, ...string[]];
  const placed = own === 'w' ? board.replace('K', 'N') : board.replace('k', 'n');
  const probe = new Chess([placed, ...rest].join(' '), { skipValidation: true });
  return probe.moves({ square: from as Square, verbose: true }).map((m) => m.to);
}

export function createGame(fen?: FEN): ChessGame {
  const chess = new Chess(fen ?? START_FEN);

  return {
    fen: () => chess.fen(),
    pgn: () => chess.pgn(),
    turn: () => chess.turn(),

    legalMoves(square?: string) {
      const moves = square
        ? chess.moves({ square: square as Square, verbose: true })
        : chess.moves({ verbose: true });
      return moves.map(toLegal);
    },

    pieceAt(square: string) {
      const p = chess.get(square as Square);
      return p ? { color: p.color, kind: p.type } : null;
    },

    exposesKing(from: string, to?: string) {
      const piece = chess.get(from as Square);
      if (!piece || piece.color !== chess.turn()) return false;
      const legal = new Set<string>(chess.moves({ square: from as Square, verbose: true }).map((m) => m.to));
      return reachable(chess, from, piece.type === 'k').some((sq) => !legal.has(sq) && (to === undefined || sq === to));
    },

    move(uci: UCI) {
      const m = UCI_RE.exec(uci);
      if (!m) return null;
      const ply = nextPly(chess.fen());
      let made: ChessJsMove;
      try {
        made = chess.move({ from: m[1]!, to: m[2]!, promotion: m[3] });
      } catch {
        return null;
      }
      // Превращение без указания фигуры: chess.js ставит ферзя молча — считаем ход неполным.
      if (made.promotion && !m[3]) {
        chess.undo();
        return null;
      }
      return {
        gameId: '',
        ply,
        san: made.san,
        uci: toUci(made),
        fenAfter: chess.fen(),
        clockMs: null,
        createdAt: new Date().toISOString(),
      };
    },

    undo() {
      chess.undo();
    },

    status() {
      const inCheck = chess.inCheck();
      const loserWins: GameResult = chess.turn() === 'w' ? '0-1' : '1-0';
      if (chess.isCheckmate()) return { over: true, result: loserWins, reason: 'checkmate', inCheck };
      if (chess.isStalemate()) return { over: true, result: '1/2-1/2', reason: 'stalemate', inCheck };
      if (chess.isInsufficientMaterial())
        return { over: true, result: '1/2-1/2', reason: 'insufficient_material', inCheck };
      if (chess.isThreefoldRepetition())
        return { over: true, result: '1/2-1/2', reason: 'threefold', inCheck };
      if (chess.isDrawByFiftyMoves())
        return { over: true, result: '1/2-1/2', reason: 'fifty_moves', inCheck };
      return { over: false, result: '*', reason: null, inCheck };
    },
  };
}

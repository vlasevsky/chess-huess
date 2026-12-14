import { Chess } from 'chess.js';
import { writeFileSync } from 'node:fs';
const positions = [
  ['start', 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1'],
  ['kiwipete (perft 48)', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1'],
  ['perft position 3 (14)', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1'],
  ['perft position 4 (6)', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp4PP/R2Q1RK1 w kq - 0 1'],
  ['perft position 5 (44)', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8'],
  ['castling both sides', 'r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1'],
  ['castling through check is illegal', 'r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1'],
  ['en passant', 'rnbqkbnr/ppp1p1pp/8/3pPp2/8/8/PPPP1PPP/RNBQKBNR w KQkq f6 0 3'],
  ['promotion', '8/P6k/8/8/8/8/6Kp/8 w - - 0 1'],
  ['in check', 'rnbqk1nr/pppp1ppp/8/4p3/1b1P4/8/PPP1PPPP/RNBQKBNR w KQkq - 1 3'],
  ['checkmate (fool\'s mate)', 'rnb1kbnr/pppp1ppp/8/4p3/6Pq/5P2/PPPPP2P/RNBQKBNR w KQkq - 1 3'],
  ['stalemate', '7k/5Q2/6K1/8/8/8/8/8 b - - 0 1'],
  ['insufficient material K v K', '8/8/4k3/8/8/4K3/8/8 w - - 0 1'],
  ['insufficient material KB v K', '8/8/4k3/8/8/4KB2/8/8 w - - 0 1'],
  ['fifty-move rule', '8/8/4k3/8/8/4K3/4R3/8 w - - 100 80'],
];
function status(c) {
  const inCheck = c.inCheck();
  const lose = c.turn() === 'w' ? '0-1' : '1-0';
  if (c.isCheckmate()) return { over: true, result: lose, reason: 'checkmate', inCheck };
  if (c.isStalemate()) return { over: true, result: '1/2-1/2', reason: 'stalemate', inCheck };
  if (c.isInsufficientMaterial()) return { over: true, result: '1/2-1/2', reason: 'insufficient_material', inCheck };
  if (c.isThreefoldRepetition()) return { over: true, result: '1/2-1/2', reason: 'threefold', inCheck };
  if (c.isDrawByFiftyMoves()) return { over: true, result: '1/2-1/2', reason: 'fifty_moves', inCheck };
  return { over: false, result: '*', reason: null, inCheck };
}
const out = { positions: positions.map(([name, fen]) => {
  const c = new Chess(fen);
  const legal = c.moves({ verbose: true }).map((m) => m.from + m.to + (m.promotion ?? '')).sort();
  return { name, fen, legalMoves: legal, status: status(c) };
}) };
const games = [
  ['fool\'s mate', ['f2f3','e7e5','g2g4','d8h4']],
  ['scholar\'s mate', ['e2e4','e7e5','f1c4','b8c6','d1h5','g8f6','h5f7']],
  ['threefold repetition', ['g1f3','g8f6','f3g1','f6g8','g1f3','g8f6','f3g1','f6g8']],
  ['en passant capture', ['e2e4','a7a6','e4e5','d7d5','e5d6']],
  ['castling kingside', ['e2e4','e7e5','g1f3','b8c6','f1c4','g8f6','e1g1']],
];
out.games = games.map(([name, moves]) => {
  const c = new Chess();
  const sans = moves.map((u) => c.move({ from: u.slice(0,2), to: u.slice(2,4), promotion: u[4] }).san);
  return { name, moves, san: sans, finalFen: c.fen(), status: status(c) };
});
out.illegal = [
  { name: 'pawn three squares', fen: positions[0][1], uci: 'e2e5' },
  { name: 'wrong side to move', fen: positions[0][1], uci: 'e7e5' },
  { name: 'castling through check', fen: positions[6][1], uci: 'e1g1' },
  { name: 'king into check', fen: '8/8/4k3/8/8/4K3/r7/8 w - - 0 1', uci: 'e3e2' },
  { name: 'promotion without piece', fen: positions[8][1], uci: 'a7a8' },
  { name: 'garbage', fen: positions[0][1], uci: 'zz99' },
];
out.$comment = 'Общие фикстуры правил: их прогоняют packages/chess-core (Vitest) и server/ (JUnit + chesslib). legalMoves — UCI, отсортированы. Генерация: pnpm --filter @chess/chess-core fixtures (chess.js), затем проверь глазами diff';
writeFileSync(process.argv[2] ?? new URL('../../../fixtures/positions.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
for (const p of out.positions) console.log(p.name, p.legalMoves.length, JSON.stringify(p.status));
for (const g of out.games) console.log(g.name, JSON.stringify(g.status));

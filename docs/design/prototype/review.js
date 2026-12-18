// Партия для прототипа Game Review (CHE-42): ходы и оценки сняты Stockfish 19 lite (глубина 14),
// категории — макет по модели CHE-41 (5 бейджей), не результат classifyMove.
// Полуход: [SAN, откуда, куда, FEN-позиция после хода (только расстановка), оценка после хода в сантипешках со стороны белых (±1200 = решено), категория, лучший ход [откуда, куда, SAN] или null, если сыгран лучший].
const GAME = {
  plies: [
    ["e4","e2","e4","rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR",28,"good",["d2","d4","d4"]],
    ["e5","e7","e5","rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR",29,"good",["e7","e6","e6"]],
    ["Nf3","g1","f3","rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R",31,"good",null],
    ["Nc6","b8","c6","r1bqkbnr/pppp1ppp/2n5/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R",22,"good",null],
    ["Bc4","f1","c4","r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R",19,"good",["d2","d4","d4"]],
    ["Nf6","g8","f6","r1bqkb1r/pppp1ppp/2n2n2/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R",18,"good",null],
    ["Ng5","f3","g5","r1bqkb1r/pppp1ppp/2n2n2/4p1N1/2B1P3/8/PPPP1PPP/RNBQK2R",19,"good",null],
    ["d5","d7","d5","r1bqkb1r/ppp2ppp/2n2n2/3pp1N1/2B1P3/8/PPPP1PPP/RNBQK2R",19,"good",null],
    ["exd5","e4","d5","r1bqkb1r/ppp2ppp/2n2n2/3Pp1N1/2B5/8/PPPP1PPP/RNBQK2R",11,"great",null],
    ["Na5","c6","a5","r1bqkb1r/ppp2ppp/5n2/n2Pp1N1/2B5/8/PPPP1PPP/RNBQK2R",-13,"good",["b7","b5","b5"]],
    ["Bb5+","c4","b5","r1bqkb1r/ppp2ppp/5n2/nB1Pp1N1/8/8/PPPP1PPP/RNBQK2R",-13,"good",null],
    ["c6","c7","c6","r1bqkb1r/pp3ppp/2p2n2/nB1Pp1N1/8/8/PPPP1PPP/RNBQK2R",-13,"good",null],
    ["dxc6","d5","c6","r1bqkb1r/pp3ppp/2P2n2/nB2p1N1/8/8/PPPP1PPP/RNBQK2R",-13,"good",null],
    ["bxc6","b7","c6","r1bqkb1r/p4ppp/2p2n2/nB2p1N1/8/8/PPPP1PPP/RNBQK2R",0,"good",null],
    ["Be2","b5","e2","r1bqkb1r/p4ppp/2p2n2/n3p1N1/8/8/PPPPBPPP/RNBQK2R",-9,"good",["b5","d3","Bd3"]],
    ["h6","h7","h6","r1bqkb1r/p4pp1/2p2n1p/n3p1N1/8/8/PPPPBPPP/RNBQK2R",-15,"good",null],
    ["Nf3","g5","f3","r1bqkb1r/p4pp1/2p2n1p/n3p3/8/5N2/PPPPBPPP/RNBQK2R",-33,"good",["g5","h3","Nh3"]],
    ["e4","e5","e4","r1bqkb1r/p4pp1/2p2n1p/n7/4p3/5N2/PPPPBPPP/RNBQK2R",-31,"great",null],
    ["Ne5","f3","e5","r1bqkb1r/p4pp1/2p2n1p/n3N3/4p3/8/PPPPBPPP/RNBQK2R",-28,"good",null],
    ["Bd6","f8","d6","r1bqk2r/p4pp1/2pb1n1p/n3N3/4p3/8/PPPPBPPP/RNBQK2R",-2,"good",["f8","c5","Bc5"]],
    ["d4","d2","d4","r1bqk2r/p4pp1/2pb1n1p/n3N3/3Pp3/8/PPP1BPPP/RNBQK2R",-3,"good",null],
    ["exd3","e4","d3","r1bqk2r/p4pp1/2pb1n1p/n3N3/8/3p4/PPP1BPPP/RNBQK2R",-2,"good",null],
    ["Nxd3","e5","d3","r1bqk2r/p4pp1/2pb1n1p/n7/8/3N4/PPP1BPPP/RNBQK2R",2,"great",null],
    ["Qc7","d8","c7","r1b1k2r/p1q2pp1/2pb1n1p/n7/8/3N4/PPP1BPPP/RNBQK2R",22,"good",["e8","g8","O-O"]],
    ["h3","h2","h3","r1b1k2r/p1q2pp1/2pb1n1p/n7/8/3N3P/PPP1BPP1/RNBQK2R",-10,"good",["b2","b3","b3"]],
    ["O-O","e8","g8","r1b2rk1/p1q2pp1/2pb1n1p/n7/8/3N3P/PPP1BPP1/RNBQK2R",-4,"good",null],
    ["O-O","e1","g1","r1b2rk1/p1q2pp1/2pb1n1p/n7/8/3N3P/PPP1BPP1/RNBQ1RK1",-21,"good",["b1","d2","Nd2"]],
    ["Bf5","c8","f5","r4rk1/p1q2pp1/2pb1n1p/n4b2/8/3N3P/PPP1BPP1/RNBQ1RK1",16,"good",["c6","c5","c5"]],
    ["Nc3","b1","c3","r4rk1/p1q2pp1/2pb1n1p/n4b2/8/2NN3P/PPP1BPP1/R1BQ1RK1",-29,"good",["b1","a3","Na3"]],
    ["Rad8","a8","d8","3r1rk1/p1q2pp1/2pb1n1p/n4b2/8/2NN3P/PPP1BPP1/R1BQ1RK1",-18,"good",null],
    ["Be3","c1","e3","3r1rk1/p1q2pp1/2pb1n1p/n4b2/8/2NNB2P/PPP1BPP1/R2Q1RK1",-53,"good",["b2","b3","b3"]],
    ["Bxd3","f5","d3","3r1rk1/p1q2pp1/2pb1n1p/n7/8/2NbB2P/PPP1BPP1/R2Q1RK1",32,"mistake",["a5","c4","Nc4"]],
    ["Bxd3","e2","d3","3r1rk1/p1q2pp1/2pb1n1p/n7/8/2NBB2P/PPP2PP1/R2Q1RK1",15,"good",["c2","d3","cxd3"]],
    ["Bh2+","d6","h2","3r1rk1/p1q2pp1/2p2n1p/n7/8/2NBB2P/PPP2PPb/R2Q1RK1",78,"mistake",["a5","c4","Nc4"]],
    ["Kh1","g1","h1","3r1rk1/p1q2pp1/2p2n1p/n7/8/2NBB2P/PPP2PPb/R2Q1R1K",78,"good",null],
    ["Nc4","a5","c4","3r1rk1/p1q2pp1/2p2n1p/8/2n5/2NBB2P/PPP2PPb/R2Q1R1K",95,"good",null],
    ["Bc1","e3","c1","3r1rk1/p1q2pp1/2p2n1p/8/2n5/2NB3P/PPP2PPb/R1BQ1R1K",70,"good",null],
    ["Bf4","h2","f4","3r1rk1/p1q2pp1/2p2n1p/8/2n2b2/2NB3P/PPP2PP1/R1BQ1R1K",101,"good",null],
    ["Re1","f1","e1","3r1rk1/p1q2pp1/2p2n1p/8/2n2b2/2NB3P/PPP2PP1/R1BQR2K",46,"mistake",["d1","e1","Qe1"]],
    ["Qb8","c7","b8","1q1r1rk1/p4pp1/2p2n1p/8/2n2b2/2NB3P/PPP2PP1/R1BQR2K",54,"good",null],
    ["Rb1","a1","b1","1q1r1rk1/p4pp1/2p2n1p/8/2n2b2/2NB3P/PPP2PP1/1RBQR2K",72,"good",null],
    ["Be5","f4","e5","1q1r1rk1/p4pp1/2p2n1p/4b3/2n5/2NB3P/PPP2PP1/1RBQR2K",103,"good",["c4","e5","Ne5"]],
    ["Ne4","c3","e4","1q1r1rk1/p4pp1/2p2n1p/4b3/2n1N3/3B3P/PPP2PP1/1RBQR2K",103,"brilliant",null],
    ["Qb3","b8","b3","3r1rk1/p4pp1/2p2n1p/4b3/2n1N3/1q1B3P/PPP2PP1/1RBQR2K",1024,"blunder",["c4","a3","Na3"]],
    ["axb3","a2","b3","3r1rk1/p4pp1/2p2n1p/4b3/2n1N3/1P1B3P/1PP2PP1/1RBQR2K",1013,"good",null],
    ["Nd6","c4","d6","3r1rk1/p4pp1/2pn1n1p/4b3/4N3/1P1B3P/1PP2PP1/1RBQR2K",1155,"good",["c4","b6","Nb6"]],
    ["Nc3","e4","c3","3r1rk1/p4pp1/2pn1n1p/4b3/8/1PNB3P/1PP2PP1/1RBQR2K",968,"good",["e4","f6","Nxf6+"]],
    ["Rfe8","f8","e8","3rr1k1/p4pp1/2pn1n1p/4b3/8/1PNB3P/1PP2PP1/1RBQR2K",982,"good",null],
    ["Ra1","b1","a1","3rr1k1/p4pp1/2pn1n1p/4b3/8/1PNB3P/1PP2PP1/R1BQR2K",1003,"good",null],
    ["Nb7","d6","b7","3rr1k1/pn3pp1/2p2n1p/4b3/8/1PNB3P/1PP2PP1/R1BQR2K",1049,"good",null],
    ["Na4","c3","a4","3rr1k1/pn3pp1/2p2n1p/4b3/N7/1P1B3P/1PP2PP1/R1BQR2K",930,"good",["c1","e3","Be3"]],
    ["Bd4","e5","d4","3rr1k1/pn3pp1/2p2n1p/8/N2b4/1P1B3P/1PP2PP1/R1BQR2K",1037,"good",["f6","d5","Nd5"]],
    ["Rxe8+","e1","e8","3rR1k1/pn3pp1/2p2n1p/8/N2b4/1P1B3P/1PP2PP1/R1BQ3K",1050,"good",["h1","g1","Kg1"]],
    ["Rxe8","d8","e8","4r1k1/pn3pp1/2p2n1p/8/N2b4/1P1B3P/1PP2PP1/R1BQ3K",1056,"good",null],
    ["Bd2","c1","d2","4r1k1/pn3pp1/2p2n1p/8/N2b4/1P1B3P/1PPB1PP1/R2Q3K",1006,"good",["h1","g1","Kg1"]]
  ],
  startEval: 34,
  white: { avatar: 1, name: 'Игрок #482', accuracy: 91, title: 'Искра гения' },
  black: { avatar: 3, name: 'Тихий Филин', accuracy: 64, title: 'Щедрый даритель ферзей' },
  result: { winner: 'w', reason: 'Соперник сдался', reasonNeutral: 'Чёрные сдались', moves: 28, tc: '5+0', date: '18.12.2026' },
  // Главный момент каждой стороны для карточки: самый яркий ход (!!), иначе худший (??/?).
  highlight: { w: 43, b: 44 },
};

// ── Помощники разбора (общие для review.html и share-card.html) ──
const RATE = {
  brilliant: { mark: '!!', word: 'Блестящий', plural: 'Блестящие' },
  great:     { mark: '!',  word: 'Отличный',  plural: 'Отличные' },
  good:      { mark: '✓',  word: 'Хороший',   plural: 'Хорошие' },
  mistake:   { mark: '?',  word: 'Ошибка',    plural: 'Ошибки' },
  blunder:   { mark: '??', word: 'Зевок',     plural: 'Зевки' },
};
const RATE_ORDER = ['brilliant', 'great', 'good', 'mistake', 'blunder'];
const KEY_RATES = new Set(['brilliant', 'great', 'mistake', 'blunder']); // точки на графике

/** Шанс белых на победу, % (та же кривая, что у оценки точности): сантипешки → 0..100. */
const winPct = (cp) => 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1);
/** Номер хода для полухода n (1..): «22.» у белых, «22…» у чёрных. */
const moveNo = (n) => `${Math.ceil(n / 2)}${n % 2 ? '.' : '…'}`;
const plyAt = (n) => { const p = GAME.plies[n - 1]; return p && { n, san: p[0], from: p[1], to: p[2], fen: p[3], cp: p[4], rate: p[5], best: p[6], side: n % 2 ? 'w' : 'b' }; };
const fenAt = (n) => (n === 0 ? START_FEN.split(' ')[0] : GAME.plies[n - 1][3]);
function counts() {
  const c = { w: {}, b: {} };
  for (const r of RATE_ORDER) c.w[r] = c.b[r] = 0;
  GAME.plies.forEach((p, i) => { c[i % 2 ? 'b' : 'w'][p[5]]++; });
  return c;
}

/** Бейдж оценки: кружок со значком. size — класс размера. */
const rateMark = (rate, cls = '') => `<span class="rmark ${cls}" data-rate="${rate}" aria-hidden="true">${RATE[rate].mark}</span>`;

/**
 * График перелома: SVG-кривая шанса белых (светлая заливка снизу = перевес белых) + точки ключевых моментов.
 * o: { cur, interactive } → HTML. Точки — кнопки (в прототипе кликабельны).
 */
function graphHtml(o = {}) {
  const N = GAME.plies.length;
  const pts = [GAME.startEval, ...GAME.plies.map((p) => p[4])].map((cp, i) => [(i / N) * 1000, 100 - winPct(cp)]);
  const line = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(1)},${y.toFixed(1)}`).join('');
  const dots = GAME.plies.map((p, i) => {
    if (!KEY_RATES.has(p[5])) return '';
    const n = i + 1, [x, y] = pts[n];
    const lbl = `${moveNo(n)} ${p[0]} — ${RATE[p[5]].word}`;
    return `<button type="button" class="gdot${n === o.cur ? ' cur' : ''}" data-rate="${p[5]}" data-ply="${n}" style="left:${x / 10}%;top:${y}%" aria-label="${lbl}" title="${lbl}"${o.interactive ? '' : ' tabindex="-1"'}></button>`;
  }).join('');
  const cur = o.cur != null ? `<span class="gcur" style="left:${(o.cur / N) * 100}%" aria-hidden="true"></span>` : '';
  return `<div class="graph" role="group" aria-label="График перелома партии">
    <svg viewBox="0 0 1000 100" preserveAspectRatio="none" aria-hidden="true">
      <path class="gw" d="${line}L1000,100L0,100Z"/>
      <path class="gmid" d="M0,50H1000"/>
      <path class="gline" d="${line}"/>
    </svg>${cur}${dots}</div>`;
}

/** Стрелка лучшего хода в координатах окна доски (viewBox 0..80, клетка = 10). Конь — уголком. */
function arrowSvg(from, to, flip) {
  const c = (sq) => { const b = squareBox(sq, flip); return [b.left / 1.25 + 5, b.top / 1.25 + 5]; };
  const [x1, y1] = c(from), [x2, y2] = c(to);
  const dx = x2 - x1, dy = y2 - y1;
  const knight = (Math.abs(dx) === 10 && Math.abs(dy) === 20) || (Math.abs(dx) === 20 && Math.abs(dy) === 10);
  const pts = knight ? (Math.abs(dy) > Math.abs(dx) ? [[x1, y1], [x1, y2], [x2, y2]] : [[x1, y1], [x2, y1], [x2, y2]]) : [[x1, y1], [x2, y2]];
  // Укоротить конец под наконечник.
  const [px, py] = pts[pts.length - 2], len = Math.hypot(x2 - px, y2 - py), k = (len - 3.2) / len;
  pts[pts.length - 1] = [px + (x2 - px) * k, py + (y2 - py) * k];
  const d = pts.map(([x, y], i) => `${i ? 'L' : 'M'}${x.toFixed(2)},${y.toFixed(2)}`).join('');
  return `<svg class="best-arrow" viewBox="0 0 80 80" aria-hidden="true">
    <defs><marker id="ah" viewBox="0 0 10 10" refX="1.5" refY="5" markerWidth="2.6" markerHeight="2.6" orient="auto"><path d="M0,0L10,5L0,10Z" fill="var(--arrow-best)"/></marker></defs>
    <path d="${d}" fill="none" stroke="var(--arrow-best)" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#ah)"/></svg>`;
}

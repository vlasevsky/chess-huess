// Общие помощники прототипов CHE-36: доска из FEN, плашки, шапка панели, иконки.
// Только для прототипов; в приложении это React-компоненты (см. docs/design/match.md).
const ASSETS = '../../../apps/web/public/assets/';
const THEME = ASSETS + 'theme/master-hall/';
const PIECE = (c, t) => `${ASSETS}pieces/cburnett/${c}${t.toUpperCase()}.svg`;
const AVATARS = { 1: THEME + 'avatar-knight.webp', 2: THEME + 'avatar-mage.webp', 3: THEME + 'avatar-rogue.webp' };
const AVATAR_NAMES = { 1: 'Рыцарь', 2: 'Маг', 3: 'Плут' };
const PIECE_NAMES = { k: 'король', q: 'ферзь', r: 'ладья', b: 'слон', n: 'конь', p: 'пешка' };
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const params = new URLSearchParams(location.search);

/** Иконки: авторские SVG, обводка 1.75, currentColor. */
const ICON = {
  chevron: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  back: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18 9 12l6-6"/></svg>',
  // Против ИИ: хрустальный шар на подставке.
  orb: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="10" r="7"/><path d="M9 7.5a3.5 3.5 0 0 1 3-1.5"/><path d="M7 21h10l-1.5-3.5h-7z"/></svg>',
  // С другом по ссылке: два звена.
  link: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6"/><path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2"/></svg>',
  // На одном экране: два силуэта за одним столом.
  duo: '<svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="7" cy="8" r="2.6"/><circle cx="17" cy="8" r="2.6"/><path d="M2.5 17.5c.6-2.8 2.4-4.3 4.5-4.3s3.9 1.5 4.5 4.3"/><path d="M12.5 17.5c.6-2.8 2.4-4.3 4.5-4.3s3.9 1.5 4.5 4.3"/><path d="M2 20.5h20"/></svg>',
  copy: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>',
  check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  share: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3"/><path d="m7 8 5-5 5 5"/><path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6"/></svg>',
  flip: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 4v16"/><path d="m3 8 4-4 4 4"/><path d="M17 20V4"/><path d="m21 16-4 4-4-4"/></svg>',
  flag: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 21V4"/><path d="M5 4h11l-2 4 2 4H5"/></svg>',
  handshake: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 12h8"/><circle cx="12" cy="12" r="9"/></svg>',
  alert: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 7v6"/><path d="M12 16.5v.5"/></svg>',
  info: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6"/><path d="M12 7.5v.5"/></svg>',
  // Проверка хода: лупа с искрой.
  lens: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.8-4.8"/><path d="M10.5 7.5v6M7.5 10.5h6"/></svg>',
  hourglass: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 3h12M6 21h12"/><path d="M7 3c0 5 10 5 10 9s-10 4-10 9"/><path d="M17 3c0 5-10 5-10 9s10 4 10 9"/></svg>',
};

function parseFen(fen) {
  const rows = fen.split(' ')[0].split('/');
  return rows.map((r) => r.replace(/\d/g, (n) => '.'.repeat(+n)).split(''));
}
const sqName = (x, y) => 'abcdefgh'[x] + (8 - y);

/**
 * Доска: рамка board-frame.webp, клетки с кусками текстуры, фигуры cburnett, координаты на рамке.
 * o: { fen, flip, last:[from,to], sel, hints:[sq], check:sq, hover:sq, dim:[sq], interactive, me:'w'|'b' }
 */
function renderBoard(el, o = {}) {
  const grid = parseFen(o.fen || START_FEN);
  const hints = new Set(o.hints || []);
  const last = new Set(o.last || []);
  const dim = new Set(o.dim || []);
  let cells = '';
  for (let vy = 0; vy < 8; vy++) for (let vx = 0; vx < 8; vx++) {
    const x = o.flip ? 7 - vx : vx, y = o.flip ? 7 - vy : vy;
    const sq = sqName(x, y), p = grid[y][x];
    const cls = ['sq', (x + y) % 2 ? 'd' : 'l'];
    if (last.has(sq)) cls.push('last');
    if (o.sel === sq) cls.push('sel');
    if (o.check === sq) cls.push('check');
    if (o.hover === sq) cls.push('hover');
    if (dim.has(sq)) cls.push('dim');
    if (hints.has(sq)) cls.push('hint', p !== '.' ? 'cap' : '');
    const color = p === '.' ? null : p === p.toUpperCase() ? 'w' : 'b';
    if (color && color === o.me) cls.push('mine');
    const pos = `background-position:${(vx % 4) * 33.333}% ${(vy % 4) * 33.333}%`;
    const img = p === '.' ? '' : `<img class="piece" src="${PIECE(color, p)}" alt="">`;
    const label = `${sq}${p === '.' ? '' : ', ' + (color === 'w' ? 'белый ' : 'чёрный ') + PIECE_NAMES[p.toLowerCase()]}`;
    cells += `<div class="${cls.filter(Boolean).join(' ')}" style="${pos}" data-sq="${sq}" role="gridcell" aria-label="${label}">${img}</div>`;
  }
  const files = 'abcdefgh'.split(''); const ranks = '87654321'.split('');
  if (o.flip) { files.reverse(); ranks.reverse(); }
  el.classList.add('board');
  if (o.interactive) el.classList.add('interactive');
  el.innerHTML = `<div class="board-grid" role="grid" aria-label="Шахматная доска">${cells}</div>
    <img class="board-frame" src="${THEME}board-frame.webp" alt="">
    <div class="coords files" aria-hidden="true">${files.map((f) => `<span>${f}</span>`).join('')}</div>
    <div class="coords ranks" aria-hidden="true">${ranks.map((r) => `<span>${r}</span>`).join('')}</div>`;
}

/** Клетка → { left, top } в % от окна доски (для бейджей и меню превращения). */
function squareBox(sq, flip) {
  const x = 'abcdefgh'.indexOf(sq[0]), y = 8 - +sq[1];
  const vx = flip ? 7 - x : x, vy = flip ? 7 - y : y;
  return { left: vx * 12.5, top: vy * 12.5 };
}

/** Взятые фигуры и перевес по FEN. Возвращает для цвета c: какие фигуры соперника он взял и +N. */
function captured(fen) {
  const g = parseFen(fen).flat().join('');
  const full = { p: 8, n: 2, b: 2, r: 2, q: 1 };
  const val = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  const out = { w: [], b: [], adv: { w: 0, b: 0 } };
  let mat = 0;
  for (const t of 'qrbnp') {
    const wl = full[t] - (g.split(t.toUpperCase()).length - 1);
    const bl = full[t] - (g.split(t).length - 1);
    if (bl > 0) out.w.push([t, bl]); // белые взяли чёрные
    if (wl > 0) out.b.push([t, wl]);
    mat += (bl - wl) * val[t];
  }
  out.adv.w = Math.max(0, mat); out.adv.b = Math.max(0, -mat);
  return out;
}
function capsHtml(list, color) {
  // До 3 одинаковых фигур — стопкой, больше — одна фигура и «×N», чтобы строка влезала в плашку.
  return `<span class="caps">${list.map(([t, n]) => `<span class="grp">${n > 3
    ? `<img src="${PIECE(color, t)}" alt=""><span class="x">×${n}</span>`
    : Array.from({ length: n }, () => `<img src="${PIECE(color, t)}" alt="">`).join('')}</span>`).join('')}</span>`;
}
/** Плашка игрока. p: { avatar, name, tag, presence, active, sub, caps:{list,color}, adv } */
function plateHtml(p) {
  const sub = p.sub ?? `${p.caps ? capsHtml(p.caps.list, p.caps.color) : ''}${p.adv ? `<span>+${p.adv}</span>` : ''}`;
  return `<div class="plate${p.active ? ' active' : ''}" aria-label="${p.name}">
    <img class="ava" src="${AVATARS[p.avatar]}" alt="${AVATAR_NAMES[p.avatar]}">
    <div class="info">
      <div class="name"><span>${p.name}</span>${p.tag ? `<span class="tag">${p.tag}</span>` : ''}${p.presence ? `<span class="presence${p.presence === 'off' ? ' off' : ''}" title="${p.presence === 'off' ? 'не в сети' : 'в сети'}"></span>` : ''}</div>
      <div class="meta">${sub}</div>
    </div>
  </div>`;
}
function clockHtml(t, state = '') {
  return `<div class="clock ${state}" role="timer" aria-label="Осталось ${t}">${state === 'low' ? '<span class="ico" aria-hidden="true"></span>' : ''}${t}</div>`;
}

/** Шапка панели: знак + плашка гостя (открывает профиль). */
function panelHead(profile = { avatar: 1, name: 'Игрок #482' }) {
  return `<header class="panel-head">
    <a class="brand" href="home.html"><img src="${PIECE('w', 'n')}" alt="">Chess-Huess</a>
    <button class="guest" type="button" onclick="location.href='profile.html'" aria-label="Профиль и настройки: ${profile.name}">
      <img src="${AVATARS[profile.avatar]}" alt=""><span>${profile.name}</span>${ICON.chevron}
    </button>
  </header>`;
}

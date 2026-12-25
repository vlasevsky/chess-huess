import { expect, test, type Browser, type Page } from '@playwright/test';
import { game, GAME_ID, mockApi, MOVES } from './mockApi';

/**
 * Телефон стоя (CHE-262): чей ход видно без цвета, сколько стоит проверка — понятно. Раскладка — docs/design/responsive.md.
 * Сервер не нужен: партия подложена, эмоция приходит из поддельного STOMP. `E2E_SHOTS=1` — скриншоты `screenshots/turn-*.png`.
 */
interface Size {
  width: number;
  height: number;
}
const S390: Size = { width: 390, height: 664 };
/** Сторона доски до CHE-262 (main-sandbox, 306284a): указатель и бейдж её не уменьшают. */
const BOARD: [Size, number][] = [
  [S390, 390],
  [{ width: 375, height: 553 }, 375],
  [{ width: 360, height: 560 }, 360],
  [{ width: 320, height: 568 }, 320],
  [{ width: 320, height: 460 }, 292],
];

async function open(browser: Browser, baseURL: string | undefined, size: Size, storage: Record<string, unknown> = {}) {
  const context = await browser.newContext({ baseURL, viewport: size, hasTouch: true, isMobile: true, reducedMotion: 'reduce', deviceScaleFactor: 2 });
  const page = await context.newPage();
  await mockApi(page);
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' }))));
  await page.addInitScript((all) => {
    if (sessionStorage.seeded) return; // перезагрузка не возвращает подложенное
    sessionStorage.seeded = '1';
    for (const [key, value] of Object.entries(all)) localStorage.setItem(key, JSON.stringify(value));
  }, storage);
  return page;
}

const shot = async (page: Page, name: string) => {
  if (!process.env.E2E_SHOTS) return;
  await page.waitForTimeout(150); // при «меньше движения» стили приходят на кадр позже
  await page.screenshot({ path: `screenshots/turn-${name}.png` });
};
const nameOf = (size: Size) => `${size.width}x${size.height}`;
const check = (page: Page) => page.locator('.ph-bar').getByRole('button', { name: /^Провер/ });
const board = async (page: Page) => Math.round((await page.locator('.cb').boundingBox())!.width);
const move = async (page: Page, from: string, to: string) => {
  await page.locator(`[data-square=${from}]`).tap();
  await page.locator(`[data-square=${to}]`).tap();
};

/** Рейтинговая партия с длинными никами; `turn` — чей ход. Возвращает отправку эмоции «от сервера». */
async function openRated(page: Page, turn: 'mine' | 'theirs') {
  const mine = turn === 'mine';
  const g = { ...game('active'), rated: true, ...(mine ? {} : { currentFen: 'rnb1kbnr/ppp1pppp/8/8/8/2N5/PPPP1PBP/R1BQK1NR b KQkq - 0 4' }) };
  const moves = MOVES.slice(0, mine ? 8 : 7).map(([uci, san], i) => ({ gameId: GAME_ID, ply: i + 1, san, uci, fenAfter: g.initialFen, clockMs: 500_000, createdAt: g.createdAt }));
  await page.route(`**/api/v1/games/${GAME_ID}`, (route) => route.fulfill({ json: { game: g, moves } }));
  const topics: ((body: unknown) => void)[] = [];
  await page.routeWebSocket(/\/ws$/, (ws) => {
    ws.onMessage((data) => {
      const frame = String(data);
      if (frame.startsWith('CONNECT')) ws.send('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
      const topic = /\ndestination:(\S*games\S*)/.exec(frame)?.[1];
      const id = /\nid:(\S+)/.exec(frame)?.[1];
      if (frame.startsWith('SUBSCRIBE') && topic) {
        topics.push((body) => ws.send(`MESSAGE\nsubscription:${id}\nmessage-id:${Date.now()}\ndestination:${topic}\n\n${JSON.stringify(body)}\0`));
      }
    });
  });
  await page.goto(`/play/${GAME_ID}`);
  await expect(page.locator('.ph-bar')).toBeVisible();
  await expect.poll(() => topics.length).toBeGreaterThan(0);
  return (by: 'w' | 'b', code: string) => topics.forEach((send) => send({ type: 'reaction', by, code }));
}

/** Что в строке плашки обрезано, наехало на соседа или вышло за экран. */
const overlaps = (page: Page) =>
  page.evaluate(() => {
    const found: string[] = [];
    for (const row of document.querySelectorAll('.plate-row')) {
      const parts = [...row.querySelectorAll('.ava, .ph-turn, .nm, .tag.rating, .presence, .play-material, .emote, .clock')]
        .map((el) => ({ el: el.className.toString() || el.tagName, r: el.getBoundingClientRect() }))
        .filter((p) => p.r.width > 1);
      if (!parts.some((p) => p.el.includes('clock'))) found.push('нет часов');
      parts.forEach((p, i) => {
        if (p.r.left < 0 || p.r.right > innerWidth) found.push(`${p.el} за краем`);
        const next = parts[i + 1];
        if (next && p.r.right > next.r.left + 0.5) found.push(`${p.el} на ${next.el}: ${p.r.right} > ${next.r.left}`);
      });
      const material = row.querySelector('.play-material')?.getBoundingClientRect();
      const last = row.querySelector('.play-advantage')?.getBoundingClientRect();
      if (material?.width && last && last.right > material.right + 0.5) found.push(`перевес обрезан: ${last.right} > ${material.right}`);
      const name = row.querySelector('.nm')!.getBoundingClientRect().width;
      if (name < 40) found.push(`имя сжато: ${name}`);
    }
    return found;
  });
/** «Ваш ход» текстом поместился: строка одна. */
const turnTextFits = (page: Page) => page.getByTestId('turn-text').evaluate((el) => el.clientWidth > 0 && el.scrollHeight <= el.clientHeight);

for (const [size, side] of BOARD) {
  test(`очередь хода и часы видны при длинном нике, рейтинге и эмоции, доска прежняя (${nameOf(size)})`, async ({ browser, baseURL }) => {
    for (const turn of ['mine', 'theirs'] as const) {
      const page = await open(browser, baseURL, size, { 'chess.profile': { state: { displayName: 'Максимилиан Гро', avatar: 1 }, version: 1 } });
      const react = await openRated(page, turn);
      const plate = page.getByTestId(turn === 'mine' ? 'plate-bottom' : 'plate-top');
      const pointer = plate.getByRole('img', { name: turn === 'mine' ? 'Ваш ход' : 'Ход соперника', exact: true });
      const visible = async () => {
        await expect(page.getByTestId('turn-mark')).toHaveCount(1); // только у того, чей ход
        await expect(pointer).toBeInViewport({ ratio: 1 });
        for (const clock of await page.getByRole('timer').all()) await expect(clock).toBeInViewport({ ratio: 1 });
        await expect(page.getByRole('timer')).toHaveText(['0:28', '9:05']);
        expect(await overlaps(page)).toEqual([]);
        expect(await board(page)).toBe(side);
      };
      await visible();
      await shot(page, `${nameOf(size)}-${turn}`);
      for (const by of ['w', 'b'] as const) {
        react(by, 'gl');
        await expect(page.getByTestId(`reaction-bubble-${by}`)).toHaveText('Удачи!');
      }
      await visible();
      await shot(page, `${nameOf(size)}-${turn}-emote`);
      if (turn === 'theirs') {
        // «Скрыть до конца партии» занимает место имени, но не указателя.
        await page.getByTestId('reaction-bubble-b').tap();
        const hide = page.getByRole('button', { name: 'Скрыть до конца партии' });
        await expect(hide).toBeInViewport({ ratio: 1 });
        await expect(pointer).toBeVisible();
        const [h, p] = [(await hide.boundingBox())!, (await pointer.boundingBox())!];
        expect(h.x).toBeGreaterThanOrEqual(p.x + p.width);
        expect(await hide.evaluate((el) => el.scrollHeight <= el.clientHeight && el.scrollWidth <= el.clientWidth)).toBe(true);
        await shot(page, `${nameOf(size)}-hide`);
      }
      await page.context().close();
    }
  });
}

test('«Ваш ход» текстом — когда есть место, иначе остаётся указатель', async ({ browser, baseURL }) => {
  for (const [displayName, width, fits] of [['Кот', 390, true], ['Кот', 320, true], ['Максимилиан Гро', 320, false]] as const) {
    const page = await open(browser, baseURL, { width, height: 568 }, {
      'chess.profile': { state: { displayName, avatar: 1 }, version: 1 },
      'chess.ai': { v: 1, level: 1, colorChoice: 'w', me: 'w', moves: [], preset: '5+0', clock: { w: 300_000, b: 300_000, running: false } },
    });
    await page.goto('/ai');
    await expect(page.getByRole('timer')).toHaveCount(2);
    await expect(page.getByTestId('plate-me').getByRole('img', { name: 'Ваш ход' })).toBeInViewport({ ratio: 1 });
    expect(await turnTextFits(page), `${displayName}, ${width}px`).toBe(fits);
    expect(await overlaps(page)).toEqual([]);
    await shot(page, `text-${width}-${fits ? 'fits' : 'long'}`);
    await page.context().close();
  }
});

const AI = { v: 1, id: 'g262', level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5', 'd1h5', 'b8c6'] };
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
/** Уже сделано `n` проверок: ходы, которых в партии нет, — только счётчик. */
const doneChecks = (n: number) => ({ v: 1, ply: 0, cls: 'good', all: Array.from({ length: n }, () => ({ ply: 0, cls: 'good', move: `${START} a2a3` })) });
const balance = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('chess.brains.v1')!).state.balance as number);
const brains = (n: number) => ({ state: { balance: n }, version: 0 });

for (const [size, side] of BOARD) {
  test(`цена проверки: «Бесплатно», потом отдельно оценка и следующая цена (${nameOf(size)})`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, size, { 'chess.ai': AI, 'chess.brains.v1': brains(50) });
    await page.goto('/ai');
    await expect(check(page)).toHaveAccessibleName('Проверить ход, бесплатно');
    const badge = page.locator('.ph-bar-badge');
    await expect(badge).toHaveText('Бесплатно');
    // Бейдж не задевает соседние иконки и подписи и стоит внутри панели.
    const clear = await badge.evaluate((el) => {
      const b = el.getBoundingClientRect();
      const bar = el.closest('.ph-bar')!;
      const others = [...bar.querySelectorAll('.ph-bar-icon')].filter((i) => !i.contains(el)).map((i) => i.getBoundingClientRect());
      return b.top >= bar.getBoundingClientRect().top && el.scrollWidth <= el.clientWidth && others.every((o) => o.right <= b.left || o.left >= b.right);
    });
    expect(clear).toBe(true);
    await shot(page, `price-${nameOf(size)}-free`);

    await check(page).tap();
    await expect(page.getByTestId('move-check-verdict')).toBeVisible({ timeout: 30_000 });
    const note = page.locator('.ph-note');
    await expect(page.getByTestId('next-check-price')).toHaveText('Следующая проверка: 1\u00a0мозг');
    await expect(check(page)).toHaveAccessibleName('Проверено. Следующая проверка: 1\u00a0мозг');
    await expect(check(page)).toHaveText('Проверено'); // цены следующей на кнопке нет
    await expect(check(page)).toBeDisabled();
    for (const part of ['.ph-verdict', '.ph-next-price']) await expect(note.locator(part)).toBeInViewport({ ratio: 1 });
    expect(await note.evaluate((el) => [el.scrollWidth <= el.clientWidth, el.scrollHeight <= el.clientHeight + 1])).toEqual([true, true]);
    expect(await board(page)).toBe(side);
    expect(await balance(page)).toBe(50);
    await shot(page, `price-${nameOf(size)}-checked`);
    await page.context().close();
  });
}

test('шкала 1, 3, 5, 7, 10, 10 на кнопке', async ({ browser, baseURL }) => {
  for (const [done, price] of [[1, 1], [2, 3], [3, 5], [4, 7], [5, 10], [6, 10]] as const) {
    const page = await open(browser, baseURL, S390, { 'chess.ai': AI, 'chess.brains.v1': brains(50), 'chess.check.g262.w': doneChecks(done) });
    await page.goto('/ai');
    await expect(check(page)).toHaveAccessibleName(new RegExp(`^Проверить ход, цена: ${price}\u00a0мозг`));
    await expect(page.locator('.ph-bar-badge')).toHaveText(String(price));
    if (done === 5) await shot(page, 'price-390x664-10');
    await page.context().close();
  }
});

test('повтор хода после отмены: счётчик не сбрасывается, второй раз не платим', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, S390, { 'chess.ai': { ...AI, moves: ['e2e4', 'e7e5'] }, 'chess.brains.v1': brains(50) });
  await page.goto('/ai');
  await check(page).tap();
  await expect(check(page)).toHaveAccessibleName(/^Проверено\. Следующая проверка: 1/, { timeout: 30_000 });

  // Тот же ход: всё ещё проверен.
  await page.getByRole('button', { name: 'Отменить' }).tap();
  await expect(page.locator('.play-moves')).toContainText('Ходов пока нет');
  await move(page, 'e2', 'e4');
  await expect(check(page)).toHaveAccessibleName(/^Проверено\. Следующая проверка: 1/);
  expect(await balance(page)).toBe(50);

  // Другой ход на том же месте: уже за 1, а не бесплатно.
  await page.getByRole('button', { name: 'Отменить' }).tap();
  await expect(page.locator('.play-moves')).toContainText('Ходов пока нет');
  await move(page, 'd2', 'd4');
  await expect(check(page)).toHaveAccessibleName(/^Проверить ход, цена: 1/);
  await check(page).tap();
  await expect(check(page)).toHaveAccessibleName(/^Проверено\. Следующая проверка: 3/, { timeout: 30_000 });
  expect(await balance(page)).toBe(49);
  await page.context().close();
});

test('не хватает мозгов: магазин открылся и закрылся, позиция и баланс прежние', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, S390, { 'chess.ai': AI, 'chess.brains.v1': brains(2), 'chess.check.g262.w': doneChecks(2) });
  await page.goto('/ai');
  await expect(check(page)).toHaveAccessibleName('Проверить ход, цена: 3\u00a0мозга, у вас 2. Откроется магазин');
  const state = () =>
    page.evaluate(() => ({
      pieces: [...document.querySelectorAll('[data-square]')].map((el) => el.getAttribute('aria-label')),
      moves: document.querySelector('.play-moves')!.textContent,
      game: JSON.parse(localStorage.getItem('chess.ai')!).moves,
      checks: localStorage.getItem('chess.check.g262.w'),
      balance: JSON.parse(localStorage.getItem('chess.brains.v1')!).state.balance,
    }));
  const before = await state();
  expect(before.pieces).toHaveLength(64);
  expect(before.balance).toBe(2);
  await check(page).tap();
  const shop = page.locator('.shop-modal');
  await expect(shop).toBeVisible();
  await shop.getByRole('button', { name: /Закрыть/ }).first().tap();
  await expect(shop).toHaveCount(0);
  expect(await state()).toEqual(before);
  await expect(check(page)).toHaveAccessibleName(/цена: 3/);
  await expect(page.getByTestId('turn-mark')).toHaveCount(1);
  await page.context().close();
});

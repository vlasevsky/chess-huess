import { expect, test, type Browser, type BrowserContext, type Page, type WebSocketRoute } from '@playwright/test';
import { FRIEND_ID, game, GAME_ID, mockApi } from './mockApi';

/**
 * Реванш, когда соперник пропал (CHE-290, docs/design/review.md, «Реванш»): обрыв, уход, снятое предложение, возврат.
 * Две сессии и общий сервер в тесте: реванш и `presence` по контракту (§3, §4), поэтому 30 секунд не ждём, а проматываем.
 * То же с настоящим сервером — в online-rematch.spec.ts.
 */
type Color = 'w' | 'b';
const NEXT_ID = GAME_ID.replace('49', '77');
const PHONE = { width: 390, height: 664 };
const DESKTOP = { width: 1280, height: 720 };
const other = (c: Color): Color => (c === 'w' ? 'b' : 'w');

class Server {
  offerBy: Color | null = null;
  nextId: string | null = null;
  requests: string[] = [];
  private sockets = new Map<Color, { ws: WebSocketRoute; sub: string }>();

  game() {
    return { ...game('finished'), rematchOfferBy: this.offerBy, rematchGameId: this.nextId };
  }
  private send(event: object) {
    const body = JSON.stringify({ serverNow: new Date().toISOString(), ...event });
    for (const { ws, sub } of this.sockets.values()) ws.send(`MESSAGE\nsubscription:${sub}\nmessage-id:1\ndestination:/topic/games/${GAME_ID}\n\n${body}\0`);
  }
  private presence() {
    const status = (c: Color) => (this.sockets.has(c) ? 'online' : 'offline');
    this.send({ type: 'presence', status: { w: status('w'), b: status('b') } });
  }
  socket(color: Color, ws: WebSocketRoute) {
    ws.onMessage((raw) => {
      const text = raw.toString();
      if (text.startsWith('CONNECT') || text.startsWith('STOMP')) ws.send('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
      const topic = /^SUBSCRIBE[\s\S]*destination:\/topic\/games\/(\S+)/.exec(text)?.[1];
      if (topic === GAME_ID) {
        this.sockets.set(color, { ws, sub: /\nid:(\S+)/.exec(text)![1]! });
        this.presence();
      }
    });
    ws.onClose(() => {
      void ws.close(); // со своим обработчиком Playwright не сообщает странице о закрытии сам
      if (this.sockets.get(color)?.ws !== ws) return;
      this.sockets.delete(color);
      this.presence();
    });
  }
  rematch(by: Color, action: string) {
    this.requests.push(`${by} ${action}`);
    if (action === 'cancel') {
      this.offerBy = null;
      this.send({ type: 'rematch_cancelled', by });
    } else if (action === 'accept' || this.offerBy === other(by)) {
      this.offerBy = null;
      this.nextId = NEXT_ID;
      this.send({ type: 'rematch', gameId: NEXT_ID });
    } else {
      this.offerBy = by;
      this.send({ type: 'rematch_offer', by });
    }
    return this.game();
  }
}

/** Игрок `color` на экране законченной партии, карточка итога открыта. */
async function join(browser: Browser, baseURL: string | undefined, server: Server, color: Color, viewport = DESKTOP) {
  const context = await browser.newContext({ baseURL, viewport, reducedMotion: 'reduce', hasTouch: viewport.width < 600, isMobile: viewport.width < 600 });
  const page = await context.newPage();
  await page.clock.install();
  await mockApi(page, { kind: 'finished' });
  if (color === 'b') {
    const { black } = game('finished');
    const profile = { ...black, id: FRIEND_ID, avatarUrl: null, createdAt: '', email: 'b@example.com', hasPassword: true, hasGoogle: false };
    await page.addInitScript((p) => {
      const auth = JSON.parse(localStorage.getItem('chess.auth')!);
      localStorage.setItem('chess.auth', JSON.stringify({ ...auth, profile: p }));
    }, profile);
    await page.route('**/api/v1/me', (r) => r.fulfill({ json: profile }));
  }
  const next = { ...game('active'), id: NEXT_ID, whiteId: FRIEND_ID, blackId: game('active').whiteId, white: game('active').black, black: game('active').white };
  await page.route(`**/api/v1/games/${GAME_ID}`, async (route) => {
    const moves = await moveList;
    return route.fulfill({ json: { game: server.game(), moves } });
  });
  await page.route(`**/api/v1/games/${NEXT_ID}`, (r) => r.fulfill({ json: { game: next, moves: [] } }));
  await page.route('**/rematch', (r) => r.fulfill({ json: server.rematch(color, r.request().postDataJSON().action) }));
  await page.routeWebSocket(/\/ws$/, (ws) => server.socket(color, ws));
  await page.goto(`/play/${GAME_ID}`);
  if (viewport.width < 600) await page.getByRole('button', { name: 'Итоги и разбор' }).click();
  await expect(card(page)).toBeVisible();
  return { context, page };
}
const FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const moveList = Promise.resolve(
  [['e2e4', 'e4'], ['d7d5', 'd5'], ['e4d5', 'exd5'], ['d8d5', 'Qxd5'], ['b1c3', 'Nc3'], ['d5g2', 'Qxg2'], ['f1g2', 'Bxg2'], ['b8c6', 'Nc6']].map(([uci, san], i) => ({
    gameId: GAME_ID, ply: i + 1, san, uci, fenAfter: FEN, clockMs: 500_000, createdAt: '',
  })),
);

/** Игрок закрыл страницу партии: сервер видит отписку. Одно закрытие контекста Playwright до него не доводит. */
async function leave(player: { context: BrowserContext; page: Page }) {
  await player.page.goto('about:blank');
  await player.context.close();
}

const card = (p: Page) => p.getByRole('dialog', { name: 'Итог партии' });
const button = (p: Page, name = 'Реванш') => card(p).getByRole('button', { name, exact: true });
const note = (p: Page) => card(p).getByTestId('rematch-note');

/** Причина рядом с кнопкой, доска и действия открыты: по каждому элементу попадает палец. */
async function expectClear(p: Page, viewport: { width: number; height: number }) {
  const row = (await button(p).boundingBox())!;
  const text = (await note(p).boundingBox())!;
  expect(text.y - (row.y + row.height), 'причина сразу под кнопкой').toBeLessThan(16);
  expect(text.y + text.height).toBeLessThanOrEqual(viewport.height);
  const targets = [note(p), card(p).getByRole('link', { name: 'Новая партия' }), card(p).getByRole('button', { name: /Разобрать партию/ })];
  if (viewport.width >= 600) targets.push(p.locator('[data-square="d8"]'), p.locator('[data-square="e4"]'));
  for (const t of targets) {
    expect(
      await t.evaluate((el) => {
        const b = el.getBoundingClientRect();
        const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
        return !!hit && (el.contains(hit) || hit.contains(el));
      }),
    ).toBe(true);
  }
}

for (const [device, viewport] of [['телефон', PHONE], ['телефон 320×568', { width: 320, height: 568 }], ['компьютер', DESKTOP]] as const) {
  test(`уход до запроса и возврат (${device})`, async ({ browser, baseURL }) => {
    const server = new Server();
    const w = await join(browser, baseURL, server, 'w', viewport);
    const b = await join(browser, baseURL, server, 'b');
    await expect(button(w.page)).toBeEnabled();
    await expect(note(w.page)).toBeEmpty();

    await leave(b);
    await expect(note(w.page)).toHaveText('Соперник не на связи, ждём до 30 секунд.');
    await expect(button(w.page)).toBeDisabled();
    await expectClear(w.page, viewport);
    await w.page.clock.fastForward(30_000);
    await expect(note(w.page)).toHaveText('Соперник ушёл. Реванш откроется, если он вернётся.');
    await expect(button(w.page)).toBeDisabled();
    await expectClear(w.page, viewport);
    await expect(w.page.getByTestId('rematch-banner')).toHaveCount(0);

    const back = await join(browser, baseURL, server, 'b');
    await expect(note(w.page)).toBeEmpty();
    await expect(button(w.page)).toBeEnabled();
    expect(server.requests).toEqual([]);
    await back.context.close();
    await w.context.close();
  });

  test(`уход в ожидании: возврат до срока, истечение и повторный матч (${device})`, async ({ browser, baseURL }) => {
    const server = new Server();
    const w = await join(browser, baseURL, server, 'w', viewport);
    let b = await join(browser, baseURL, server, 'b');
    await button(w.page).click();
    await expect(card(w.page).getByText('Ждём ответа соперника…')).toBeVisible();
    await expect(button(b.page, 'Принять реванш')).toBeVisible();

    // Вернулся до срока: предложение на месте у обоих.
    await leave(b);
    await expect(note(w.page)).toHaveText('Соперник не на связи. Не вернётся за 30 секунд — предложение снимется.');
    await w.page.clock.fastForward(20_000);
    b = await join(browser, baseURL, server, 'b');
    await expect(note(w.page)).toBeEmpty();
    await w.page.clock.fastForward(20_000);
    await expect(card(w.page).getByText('Ждём ответа соперника…')).toBeVisible();
    await expect(button(b.page, 'Принять реванш')).toBeVisible();

    // Не вернулся: предложение снято и на сервере, вернувшийся его не видит.
    await leave(b);
    await expect(note(w.page)).toContainText('не на связи');
    await w.page.clock.fastForward(30_000);
    await expect(note(w.page)).toHaveText('Соперник ушёл, предложение снято. Реванш откроется, если он вернётся.');
    await expectClear(w.page, viewport);
    expect(server.requests).toEqual(['w offer', 'w cancel']);
    b = await join(browser, baseURL, server, 'b');
    await expect(button(b.page)).toBeEnabled();

    // Повторный матч.
    await expect(button(w.page)).toBeEnabled();
    await button(w.page).click();
    await button(b.page, 'Принять реванш').click();
    for (const p of [w.page, b.page]) await expect(p).toHaveURL(new RegExp(`/play/${NEXT_ID}`));
    await b.context.close();
    await w.context.close();
  });
}

test('обрыв у меня: своя связь, а не уход соперника; потом всё как на сервере', async ({ browser, baseURL }) => {
  const server = new Server();
  const w = await join(browser, baseURL, server, 'w');
  const b = await join(browser, baseURL, server, 'b');
  await expect(button(w.page)).toBeEnabled();
  await w.context.setOffline(true);
  await expect(note(w.page)).toHaveText('Нет связи. Реванш откроется, когда она вернётся.');
  await expect(button(w.page)).toBeDisabled();
  // Соперник тем временем зовёт: у него я «не на связи», предложение ждёт меня на сервере.
  await expect(note(b.page)).toContainText('не на связи');
  server.offerBy = 'b';
  await w.context.setOffline(false);
  await w.page.clock.fastForward(5_000);
  await expect(button(w.page, 'Принять реванш')).toBeVisible();
  await b.context.close();
  await w.context.close();
});

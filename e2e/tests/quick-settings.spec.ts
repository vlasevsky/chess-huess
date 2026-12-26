import { expect, test, type Browser, type Page } from '@playwright/test';
import { game, GAME_ID, mockApi, MOVES } from './mockApi';

/**
 * Быстрые настройки в «Ещё» (CHE-283): звук, координаты и анимации без выхода из партии, часы видны и в меню.
 * Сервер не нужен: партия подложена, события приходят из поддельного STOMP.
 * `E2E_SHOTS=1` — скриншоты `screenshots/quick-*.png`. Раскладка — docs/design/responsive.md.
 */
const SIZES = [
  { width: 390, height: 664 },
  { width: 320, height: 568 },
  { width: 320, height: 460 },
];
type Size = (typeof SIZES)[number];
const nameOf = (s: Size) => `${s.width}x${s.height}`;

async function open(browser: Browser, baseURL: string | undefined, size: Size, { ai, touch = true }: { ai?: object; touch?: boolean } = {}) {
  const context = await browser.newContext({ baseURL, viewport: size, hasTouch: touch, isMobile: touch, deviceScaleFactor: 2 });
  const page = await context.newPage();
  await mockApi(page);
  await page.addInitScript((save) => {
    if (save && !sessionStorage.seeded) localStorage.setItem('chess.ai', JSON.stringify(save));
    sessionStorage.seeded = '1';
    // Считаем тоны, которые правда звучат: контекст запущен.
    const start = OscillatorNode.prototype.start;
    Object.assign(window, { tones: 0 });
    OscillatorNode.prototype.start = function (...args) {
      if (this.context.state === 'running') (window as unknown as { tones: number }).tones++;
      return start.apply(this, args);
    };
  }, ai);
  return page;
}

/** Ход чёрных в партии с часами. Возвращает отправку событий «от сервера». */
async function openOnline(page: Page) {
  const now = () => new Date().toISOString();
  const g = {
    ...game('active'),
    currentFen: 'rnb1kbnr/ppp1pppp/8/8/8/2N5/PPPP1PBP/R1BQK1NR b KQkq - 0 4',
    clock: { w: 300_000, b: 200_000 },
    clockRunningSince: now(),
  };
  const all = MOVES.map(([uci, san], i) => ({ gameId: GAME_ID, ply: i + 1, san, uci, fenAfter: g.initialFen, clockMs: 300_000, createdAt: g.createdAt }));
  let state = { game: g as object, moves: all.slice(0, 7) }; // ответ на сверку позиции
  await page.route(`**/api/v1/games/${GAME_ID}`, (route) => route.fulfill({ json: state }));
  const topics: ((body: object) => void)[] = [];
  await page.routeWebSocket(/\/ws$/, (ws) => {
    ws.onMessage((data) => {
      const frame = String(data);
      if (frame.startsWith('CONNECT')) ws.send('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
      const topic = /\ndestination:(\S*games\S*)/.exec(frame)?.[1];
      const id = /\nid:(\S+)/.exec(frame)?.[1];
      if (frame.startsWith('SUBSCRIBE') && topic) {
        topics.push((body) => ws.send(`MESSAGE\nsubscription:${id}\nmessage-id:${Date.now()}\ndestination:${topic}\n\n${JSON.stringify({ ...body, serverNow: now() })}\0`));
      }
    });
  });
  await page.goto(`/play/${GAME_ID}`);
  await expect(page.getByRole('timer').first()).toBeVisible();
  await expect.poll(() => topics.length).toBeGreaterThan(0);
  const send = (body: object) => topics.forEach((t) => t(body));
  return {
    react: (code: string) => send({ type: 'reaction', by: 'b', code }),
    move: () => {
      const next = { currentFen: game('active').currentFen, status: 'active', result: '*', endReason: null, clock: { w: 300_000, b: 190_000 }, clockRunningSince: now() };
      state = { game: { ...g, ...next }, moves: all };
      send({ type: 'move', move: all[7], game: next });
    },
    over: () => {
      state = { ...state, game: { ...state.game, status: 'finished', result: '1-0', endReason: 'resign', clockRunningSince: null, finishedAt: now() } };
      send({ type: 'game_over', game: state.game });
    },
  };
}

const more = (page: Page) => page.locator('.ph-bar').getByRole('button', { name: 'Ещё' });
const menu = (page: Page) => page.getByRole('dialog', { name: 'Ещё' });
const toggle = (page: Page, name: string) => menu(page).getByRole('switch', { name });
const tones = (page: Page) => page.evaluate(() => (window as unknown as { tones: number }).tones);
const shot = async (page: Page, name: string) => {
  if (!process.env.E2E_SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `screenshots/quick-${name}.png` });
};
/** Видно целиком и ничем не накрыто. */
const onTop = (page: Page, css: string) =>
  page.locator(css).evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
      return r.top >= 0 && r.bottom <= innerHeight && r.left >= 0 && r.right <= innerWidth && el.contains(hit);
    }),
  );

for (const size of SIZES) {
  test(`онлайн: настройки действуют сразу, часы видны, ход соперника и конец партии (${nameOf(size)})`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, size);
    const server = await openOnline(page);
    await expect(page.locator('.ph-bar-btn')).toHaveText([/Проверить/, 'Ничья', 'Реакция', 'Ещё']);
    await shot(page, `${nameOf(size)}-before`);

    await more(page).tap();
    await expect(menu(page)).toBeVisible();
    await expect(menu(page).getByText('Меню не ставит партию на паузу: часы идут.')).toBeInViewport({ ratio: 1 });
    await page.waitForTimeout(300); // меню выехало
    expect(await onTop(page, '.ph-sheet .clock')).toEqual([true, true]);
    const theirs = menu(page).getByRole('timer', { name: 'Часы соперника' });
    const was = await theirs.textContent();
    await expect(theirs).not.toHaveText(was!); // идут
    await shot(page, `${nameOf(size)}-menu`);

    // Часы остаются на месте, когда меню прокручено до «Сдаться».
    await menu(page).getByRole('button', { name: 'Сдаться' }).scrollIntoViewIfNeeded();
    expect(await onTop(page, '.ph-sheet .clock')).toEqual([true, true]);
    await expect(menu(page).getByRole('button', { name: 'Сдаться' })).toBeInViewport({ ratio: 0.99 });
    expect(await menu(page).evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0);
    for (const row of await menu(page).locator('.ph-sheet-item').all()) expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);

    await expect(page.locator('.cb-c-rank').first()).toBeAttached();
    await toggle(page, 'Координаты').tap();
    await expect(page.locator('.cb-c-rank')).toHaveCount(0);
    await toggle(page, 'Уменьшить анимации').tap();
    await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
    await toggle(page, 'Звук').tap();
    await expect(page.locator('.sound-btn')).toHaveAttribute('aria-label', 'Включить звук');
    await shot(page, `${nameOf(size)}-changed`);

    // Ход соперника встаёт на доску под меню, часы переходят ко мне.
    server.move();
    const [from, to] = [MOVES[7]![0].slice(0, 2), MOVES[7]![0].slice(2, 4)];
    await expect(page.locator(`[data-square=${to}]`)).toHaveAttribute('aria-label', /чёрн/);
    await expect(page.locator(`[data-square=${from}]`)).not.toHaveAttribute('aria-label', /чёрн/);
    await expect(menu(page).locator('.clock').nth(1)).toHaveClass(/run/);
    await expect(menu(page)).toBeVisible();
    await menu(page).getByRole('button', { name: 'Закрыть' }).tap();
    await expect(menu(page)).toHaveCount(0);
    await expect(more(page)).toBeFocused();
    await expect(page.locator(`[data-square=${to}]`)).toHaveAttribute('aria-label', /чёрн/);
    await shot(page, `${nameOf(size)}-closed`);

    // Партия закончилась при открытом меню.
    await more(page).tap();
    server.over();
    await expect(menu(page)).toHaveCount(0);
    await expect(page.locator('.scrim')).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Итоги и разбор' })).toBeFocused();
    await shot(page, `${nameOf(size)}-over`);
    await page.context().close();
  });
}

test('звук из меню: реакция слышна, без звука только видна, скрытая не видна и не слышна', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, SIZES[1]!);
  const server = await openOnline(page);
  const bubble = page.getByTestId('reaction-bubble-b');
  const gone = () => expect(bubble).toHaveCount(0, { timeout: 5000 });
  const setSound = async (on: boolean) => {
    await more(page).tap();
    await toggle(page, 'Звук').setChecked(on);
    await page.keyboard.press('Escape');
    await expect(menu(page)).toHaveCount(0);
  };
  await setSound(false);
  await setSound(true);
  server.react('gl'); // первый звук только запускает контекст
  await expect(bubble).toBeVisible();
  await gone();

  let before = await tones(page);
  server.react('wow');
  await expect(bubble).toHaveText('Вау!');
  await expect.poll(() => tones(page)).toBeGreaterThan(before);
  await gone();

  await setSound(false);
  before = await tones(page);
  server.react('oops');
  await expect(bubble).toHaveText('Упс!');
  await page.waitForTimeout(500);
  expect(await tones(page)).toBe(before);

  await bubble.tap();
  await page.getByRole('button', { name: 'Скрыть до конца партии' }).tap();
  await setSound(true);
  before = await tones(page);
  await more(page).tap(); // и при открытом меню
  server.react('gl');
  await page.waitForTimeout(700);
  await expect(bubble).toHaveCount(0);
  expect(await tones(page)).toBe(before);
  // Звук при этом включён: ход соперника слышен.
  server.move();
  await expect.poll(() => tones(page)).toBeGreaterThan(before);
  await page.context().close();
});

test('превращение: «Ещё» ждёт выбора фигуры и не закрывает его (320×568)', async ({ browser, baseURL }) => {
  const ai = { v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'h7h6'], preset: '5+0', clock: { w: 300_000, b: 300_000, running: true } };
  const page = await open(browser, baseURL, SIZES[1]!, { ai });
  await page.goto('/ai');
  // Мышью: касание по клетке превращения сейчас сразу попадает в «Ферзя» открывшегося меню (ошибка была до CHE-283).
  await page.locator('[data-square=b7]').click();
  await page.locator('[data-square=a8]').click();
  const promo = page.getByRole('dialog', { name: 'Превращение пешки' });
  await expect(promo).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ещё, сначала выберите фигуру' })).toBeDisabled();
  await shot(page, '320x568-promotion');
  await promo.getByRole('button', { name: 'Ферзь' }).tap();
  await expect(promo).toHaveCount(0);
  await expect(page.locator('[data-square=a8]')).toHaveAttribute('aria-label', /белый ферзь/);
  // С ИИ и часами таймеры в меню тоже есть.
  await more(page).tap();
  await expect(menu(page).getByRole('timer')).toHaveCount(2);
  await shot(page, '320x568-ai-menu');
  await page.context().close();
});

test('настройки общие: выбранное в меню осталось после перезагрузки и на широком экране', async ({ browser, baseURL }) => {
  const ai = { v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] };
  const page = await open(browser, baseURL, SIZES[0]!, { ai, touch: false });
  await page.goto('/ai');
  await more(page).click();
  for (const name of ['Звук', 'Координаты', 'Уменьшить анимации']) await toggle(page, name).click();
  await page.reload();
  await more(page).click();
  await expect(toggle(page, 'Звук')).not.toBeChecked();
  await expect(toggle(page, 'Координаты')).not.toBeChecked();
  await expect(toggle(page, 'Уменьшить анимации')).toBeChecked();
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect(menu(page)).toHaveCount(0); // на широком экране «Ещё» нет
  await expect(page.locator('.cb-c-rank')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Включить звук' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Сдаться' })).toBeVisible();
  await shot(page, 'desktop-1280x720');
  await page.setViewportSize({ width: 1440, height: 900 });
  await shot(page, 'desktop-1440x900');
  await page.context().close();
});

import { expect, test, type Browser, type Page, type Route } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { GAME_ID, mockApi } from './mockApi';

/**
 * Повторное нажатие и повтор после обрыва (CHE-265): одна партия, одна выдача, одно списание.
 * Сервер подменяет `mockApi.ts`, сценарий с приглашением идёт ещё и против настоящего (`E2E_API_URL`).
 * `E2E_SHOTS=1` — скриншоты `screenshots/double-*.png`.
 */
test.use(NO_WEBGL);

const SIZES = [['phone', 390, 844], ['desktop', 1440, 900]] as const;
const balance = (page: Page) => page.locator('.brain-val');

async function shot(page: Page, name: string) {
  if (!process.env.E2E_SHOTS) return;
  await page.waitForTimeout(400);
  await page.screenshot({ path: `screenshots/double-${name}.png` });
}

async function open(browser: Browser, baseURL: string, width: number, height: number) {
  const phone = width < 700;
  const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: phone, isMobile: phone, deviceScaleFactor: 2, reducedMotion: 'reduce' });
  return { context, page: await context.newPage(), phone };
}

/** Мозги и монстры до первого открытия страницы; перезагрузка их не сбрасывает. */
const seed = (page: Page, brains: number) =>
  page.addInitScript((balance) => {
    if (localStorage.getItem('chess.brains.v1')) return;
    localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance, testGranted: 0, testUnknown: false }, version: 0 }));
  }, brains);

/** Два касания одного места подряд. */
async function doublePress(page: Page, phone: boolean, x: number, y: number) {
  if (!phone) return page.mouse.dblclick(x, y);
  await page.touchscreen.tap(x, y);
  await page.touchscreen.tap(x, y);
}

for (const [name, width, height] of SIZES) {
  test(`создать ссылку: медленная сеть, двойное нажатие, обрыв и повтор — ${name}`, async ({ browser, baseURL }) => {
    const { context, page } = await open(browser, baseURL!, width, height);
    await mockApi(page, { kind: 'waiting', account: false });
    let posts = 0;
    let fail = true;
    await page.route('**/api/v1/games', async (route: Route) => {
      posts++;
      await new Promise((r) => setTimeout(r, 1200));
      if (fail) return route.abort('timedout');
      return route.fulfill({ json: { id: GAME_ID } });
    });
    await page.goto('/play');
    const button = page.getByRole('button', { name: /Создать ссылку|Повторить/ });
    await button.dblclick();
    await expect(button).toBeDisabled();
    await expect(page.locator('.notice[role=alert]')).toContainText('Проверьте интернет и попробуйте ещё раз');
    expect(posts).toBe(1);
    await expect(button).toBeEnabled();
    await shot(page, `create-error-${name}`);
    fail = false;
    await button.dblclick();
    await expect(page).toHaveURL(new RegExp(`/play/${GAME_ID}`));
    expect(posts).toBe(2);
    await context.close();
  });

  test(`принять вызов: двойное нажатие, обрыв и повтор — ${name}`, async ({ browser, baseURL }) => {
    const { context, page } = await open(browser, baseURL!, width, height);
    await mockApi(page, { account: false });
    let joined: unknown = null;
    let posts = 0;
    await page.route(`**/api/v1/games/${GAME_ID}`, async (route) =>
      joined ? route.fallback() : route.fulfill({ status: 404, json: { error: { code: 'not_found', message: '' } } }),
    );
    await page.route(`**/api/v1/games/${GAME_ID}/join`, async (route) => {
      posts++;
      await new Promise((r) => setTimeout(r, 800));
      // Первый ответ теряется: сервер уже посадил игрока за доску.
      if (!joined) {
        joined = true;
        return route.abort('connectionreset');
      }
      const game = await page.evaluate(async (url) => (await (await fetch(url)).json()).game, route.request().url().replace('/join', ''));
      return route.fulfill({ json: game });
    });
    await page.goto(`/play/${GAME_ID}?code=AbCd1234`);
    const accept = page.getByRole('button', { name: /Принять вызов|Повторить/ });
    await accept.dblclick();
    await expect(accept).toBeDisabled();
    await expect(page.locator('.notice[role=alert]')).toContainText('Приглашение в силе, проверьте интернет и повторите');
    expect(posts).toBe(1);
    for (const l of [accept, page.locator('.notice[role=alert]')]) await expect(l).toBeInViewport({ ratio: 1 });
    await shot(page, `join-error-${name}`);
    await accept.click();
    // Партия уже шла: ходы на месте, а не пустая доска.
    await expect(page.locator('.cb-sq[data-square="g2"]')).toHaveAccessibleName(/белый слон/);
    await context.close();
  });

  test(`монстр: двойные нажатия дают одну покупку, следующая — отдельная — ${name}`, async ({ browser, baseURL }) => {
    const { context, page, phone } = await open(browser, baseURL!, width, height);
    await mockApi(page);
    await seed(page, 250);
    await page.goto('/');
    await expect(balance(page).first()).toHaveText('250');
    await page.getByTestId('brain-counter').first().click();
    const center = async (l: ReturnType<Page['locator']>) => {
      await l.scrollIntoViewIfNeeded();
      const b = (await l.boundingBox())!;
      return [b.x + b.width / 2, b.y + b.height / 2] as const;
    };
    const card = page.getByTestId('shop-monster').getByRole('button');
    const buy = page.getByRole('button', { name: /^Купить за 100/ });
    for (const left of ['150', '50']) {
      await doublePress(page, phone, ...(await center(card)));
      await expect(buy).toBeEnabled();
      await page.waitForTimeout(600); // дольше двойного нажатия: это уже согласие
      await doublePress(page, phone, ...(await center(buy)));
      await expect(page.getByTestId('shop-confirm')).toHaveCount(0);
      await expect(page.getByTestId('shop-balance')).toHaveText(left);
      await page.waitForTimeout(600);
      await expect(page.getByTestId('shop-confirm')).toHaveCount(0);
    }
    const owned = await page.evaluate(() => JSON.parse(localStorage.getItem('chess.album')!).state.owned.length);
    expect(owned).toBe(3);
    await context.close();
  });

  test(`монстр: мозги потратили в другой вкладке, списания нет — ${name}`, async ({ browser, baseURL }) => {
    const { context, page } = await open(browser, baseURL!, width, height);
    await mockApi(page);
    await seed(page, 100);
    await page.goto('/');
    await page.getByTestId('brain-counter').first().click();
    await page.getByTestId('shop-monster').getByRole('button').click();
    const buy = page.getByRole('button', { name: /^Купить за 100/ });
    await expect(buy).toBeEnabled();
    // Соседняя вкладка потратила мозги, а сюда событие ещё не дошло.
    await page.evaluate(() => localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance: 0, testGranted: 0, testUnknown: false }, version: 0 })));
    await buy.click();
    await expect(page.getByTestId('shop-confirm').getByRole('alert')).toHaveText('Покупка не прошла, мозги не списаны.');
    await expect(buy).toBeDisabled();
    await shot(page, `shop-failed-${name}`);
    await context.close();
  });
}

for (const [name, width, height] of SIZES) {
  test(`награды альбома: двойное нажатие закрывает одну, частые нажатия — все по очереди — ${name}`, async ({ browser, baseURL }) => {
    const { context, page, phone } = await open(browser, baseURL!, width, height);
    await mockApi(page);
    await page.addInitScript(() => {
      if (localStorage.getItem('chess.album')) return;
      localStorage.setItem('chess.album', JSON.stringify({ state: { owned: Array.from({ length: 20 }, (_, i) => i + 1), unseen: false }, version: 1 }));
    });
    await page.goto('/');
    const reward = page.getByTestId('album-reward');
    const take = reward.getByRole('button', { name: 'Забрать' });
    const at = async () => {
      const b = (await take.boundingBox())!;
      return [b.x + b.width / 2, b.y + b.height / 2] as const;
    };
    await expect(reward).toContainText('+50 мозгов');
    await doublePress(page, phone, ...(await at()));
    await page.waitForTimeout(600);
    await expect(reward).toContainText('Доска «Наклейки»');
    // Игрок торопится: нажимает чаще, чем раз в полсекунды, и не останавливается.
    for (let i = 0; i < 12 && (await reward.count()) > 0; i++) {
      const [x, y] = await at();
      await (phone ? page.touchscreen.tap(x, y) : page.mouse.click(x, y));
      await page.waitForTimeout(250);
    }
    await expect(reward).toHaveCount(0);
    await context.close();
  });
}

test('скин: в двух вкладках куплен один раз, после перезагрузки на месте', async ({ page, context }) => {
  await seed(page, 200);
  await page.goto('/');
  const second = await context.newPage();
  await second.goto('/');
  for (const p of [page, second]) {
    await p.getByTestId('hud-inventory-btn').click();
    await p.getByTestId('inv-board-classic').getByRole('button', { name: 'Купить за 50' }).click();
  }
  for (const p of [page, second]) await p.getByRole('button', { name: '✓ Да' }).click();
  await expect(second.getByRole('status').filter({ hasText: 'уже куплен, мозги не списаны' })).toBeVisible();
  for (const p of [page, second]) {
    await p.reload();
    await expect(balance(p)).toHaveText('150');
  }
});

test('настоящий сервер: ответ на принятие потерян, повтор и вторая вкладка ведут в ту же партию', async ({ browser, baseURL }) => {
  test.skip(!process.env.E2E_API_URL, 'нужен сервер: задайте E2E_API_URL');
  const white = await open(browser, baseURL!, 1440, 900);
  const black = await open(browser, baseURL!, 390, 844);
  await white.page.goto('/play');
  const form = white.page.getByRole('form', { name: 'Игра с другом' });
  await form.getByText('Белые', { exact: true }).click();
  await form.getByRole('button', { name: 'Создать ссылку' }).dblclick();
  const link = white.page.getByRole('textbox', { name: 'Ссылка-приглашение' });
  await expect(link).toHaveValue(/\/play\/.+\?code=/);
  const url = await link.inputValue();

  // Сервер принял вызов, а ответ до друга не дошёл.
  let lost = false;
  await black.page.route('**/join', async (route) => {
    if (lost) return route.continue();
    lost = true;
    await route.fetch();
    return route.abort('connectionreset');
  });
  await black.page.goto(url);
  // Вторая вкладка того же игрока с тем же приглашением.
  const tab = await black.context.newPage();
  await tab.goto(url);
  const accept = (p: Page) => p.getByRole('button', { name: /Принять вызов|Повторить/ });
  await expect(accept(tab)).toBeVisible();
  await accept(black.page).dblclick();
  await expect(black.page.locator('.notice[role=alert]')).toContainText('Сервер не ответил');
  await expect(white.page.getByText('Ваш ход')).toBeVisible();
  await accept(black.page).click();
  await accept(tab).click();
  for (const p of [black.page, tab]) await expect(p.getByText('Ход соперника').first()).toBeVisible();
  // Повторный вход по той же ссылке.
  await tab.goto(url);
  await expect(tab.getByText('Ход соперника').first()).toBeVisible();
  expect(new URL(tab.url()).pathname).toBe(new URL(url).pathname);
  await white.context.close();
  await black.context.close();
});

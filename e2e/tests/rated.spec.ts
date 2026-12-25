import { expect, test, type Browser, type BrowserContext, type Page } from '@playwright/test';
import { NO_WEBGL, moveList, play, resign, square } from './board2d';
import { openEnd } from './openReview';

/**
 * Рейтинговая игра против настоящего сервера (CHE-202): живой соперник, ИИ-игрок, отмена, гость, выключенный режим.
 * Нужен `E2E_API_URL`, а сервер запущен с `RATED_ENABLED=true` и коротким поиском (см. e2e/README.md).
 * Очередь на сервере общая, поэтому у каждого сценария свой контроль времени: чужих соперников он не заберёт.
 */
test.use(NO_WEBGL);
const API = process.env.E2E_API_URL;
test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

const GAME = /\/play\/[0-9a-f-]{36}$/;

async function newPlayer(browser: Browser, name: string): Promise<BrowserContext> {
  const username = `${name}_${Date.now().toString(36)}${Math.floor(Math.random() * 1000)}`;
  const response = await fetch(`${API}/auth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: `${username}@example.com`, password: 'secret123', username }),
  });
  const auth = await response.text();
  const context = await browser.newContext();
  await context.addInitScript((value) => {
    if (!localStorage.getItem('chess.auth')) localStorage.setItem('chess.auth', value);
  }, auth);
  return context;
}

async function openHome(context: BrowserContext): Promise<Page> {
  const page = await context.newPage();
  await page.goto('/', { waitUntil: 'networkidle' });
  return page;
}

async function search(page: Page, time: string) {
  await page.getByRole('radio', { name: 'Рейтинговая игра' }).click();
  await page.getByText(time, { exact: true }).click();
  await page.getByRole('button', { name: 'Найти соперника' }).click();
}

const result = (page: Page) => page.getByRole('dialog', { name: /^(Партия окончена|Итог партии)$/ });
const rating = (page: Page) => page.getByTestId('rating-result');

/** Кто играет белыми, тот видит «Ваш ход». */
async function byColor(a: Page, b: Page): Promise<[Page, Page]> {
  await expect(a.getByText(/^(Ваш ход|Ход соперника)$/)).toBeVisible();
  return (await a.getByText('Ваш ход').isVisible()) ? [a, b] : [b, a];
}

test('два игрока находят друг друга, рейтинг меняется у обоих, реванш тоже на рейтинг', async ({ browser }) => {
  test.setTimeout(120_000);
  const [a, b] = await Promise.all((await Promise.all([newPlayer(browser, 'sova'), newPlayer(browser, 'lisa')])).map(openHome));
  await Promise.all([search(a, '3+2'), search(b, '3+2')]);
  for (const p of [a, b]) await expect(p).toHaveURL(GAME);
  expect(a.url()).toBe(b.url());
  for (const p of [a, b]) {
    await expect(p.getByText('Рейтинговая · 3+2')).toBeVisible();
    await expect(p.getByTestId('plate-rating')).toHaveCount(2);
    await expect(p.getByRole('button', { name: 'Отменить' })).toHaveCount(0);
  }

  // Детский мат наоборот: чёрные выигрывают на втором ходу.
  const [white, black] = await byColor(a, b);
  for (const [page, uci] of [[white, 'f2f3'], [black, 'e7e5'], [white, 'g2g4'], [black, 'd8h4']] as const) {
    await play(page, uci);
  }
  await expect(result(black)).toContainText('Мат! Вы победили');
  for (const p of [white, black]) await openEnd(p);
  await expect(rating(black)).toContainText(/1[23]\d\d \(\+\d+\)/);
  await expect(rating(white)).toContainText(/1[01]\d\d \(−\d+\)/);

  await white.getByRole('button', { name: 'Реванш' }).click();
  await black.getByRole('button', { name: 'Принять реванш' }).click();
  for (const p of [white, black]) await expect(p.getByText(/^Рейтинговая · 3\+2/)).toBeVisible();
  await expect(black.getByText('Ваш ход')).toBeVisible(); // цвета поменялись
  await expect(black.getByTestId('plate-bottom').getByTestId('plate-rating')).not.toContainText('1200');
  expect(white.url()).toBe(black.url());

  // Второй реванш зовёт другая сторона, соперник принимает в баннере над доской (CHE-252).
  const second = white.url();
  await play(black, 'e2e4');
  await play(white, 'e7e5');
  await resign(black);
  await black.getByRole('button', { name: 'Реванш' }).click();
  await white.getByTestId('rematch-banner').getByRole('button', { name: 'Принять' }).click({ timeout: 15_000 });
  await expect(white).not.toHaveURL(second);
  await expect(black).toHaveURL(white.url());
  await expect(white.getByText('Ваш ход')).toBeVisible(); // цвета вернулись
  for (const p of [white, black]) await expect(p.getByText(/^Рейтинговая · 3\+2/)).toBeVisible();
});

test('живого соперника нет: приходит ИИ-игрок, ходит сам, партия идёт на рейтинг', async ({ browser }) => {
  test.setTimeout(120_000);
  const page = await openHome(await newPlayer(browser, 'enot'));
  await search(page, '5+0');
  await expect(page.getByTestId('search')).toContainText('сыграете с ИИ-игроком клуба');
  await expect(page).toHaveURL(GAME, { timeout: 30_000 });
  await expect(page.getByText('Рейтинговая · 5+0')).toBeVisible();

  // Два своих хода; каждый раз ждём ответ соперника. Крайние пешки не мешают никакому дебюту.
  await expect(page.getByText('Ваш ход')).toBeVisible({ timeout: 15_000 });
  const white = (await moveList(page).innerText()).includes('Ходов пока нет');
  for (const uci of white ? ['a2a3', 'h2h3'] : ['a7a6', 'h7h6']) {
    await expect(page.getByText('Ваш ход')).toBeVisible({ timeout: 15_000 });
    await play(page, uci);
    await expect(square(page, uci.slice(2))).toBeVisible();
  }
  await expect(page.getByText('Ваш ход')).toBeVisible({ timeout: 15_000 });
  await resign(page);
  await expect(result(page)).toContainText('Вы проиграли');
  await openEnd(page);
  await expect(rating(page)).toContainText(/1[01]\d\d \(−\d+\)/);

  // «Новая партия» сразу ищет соперника с тем же временем.
  await page.getByRole('button', { name: 'Новая партия' }).click();
  await expect(page.getByTestId('search')).toBeVisible();
  await expect(page.getByText('Рейтинговая игра · 5+0')).toBeVisible();
  await expect(page.getByTestId('search')).toContainText(/1[01]\d\d(?!\?)/);
  await expect(page.getByTestId('search-time')).toContainText(/^\d:\d\d$/);
  await page.getByRole('button', { name: 'Отменить поиск' }).click();
  await expect(page.getByRole('button', { name: 'Найти соперника' })).toBeVisible();
});

test('поиск виден в двух вкладках, переживает перезагрузку; партия без ходов рейтинг не меняет', async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await newPlayer(browser, 'krot');
  const page = await openHome(context);
  const other = await context.newPage();
  await other.goto('/friends', { waitUntil: 'networkidle' });
  await search(page, '10+0');
  await expect(other.getByTestId('search-notice')).toBeVisible();
  await page.reload();
  await expect(page.getByTestId('search')).toBeVisible();
  await other.getByRole('button', { name: 'Отменить' }).click();
  await expect(page.getByRole('button', { name: 'Найти соперника' })).toBeVisible();
  await expect(page.getByText('Поиск прервался')).toHaveCount(0);
  await other.close();

  const rival = await openHome(await newPlayer(browser, 'volk'));
  await Promise.all([search(page, '10+0'), search(rival, '10+0')]);
  for (const p of [page, rival]) await expect(p).toHaveURL(GAME);
  // Никто не ходит: через 30 секунд партия отменяется.
  for (const p of [page, rival]) {
    await expect(result(p)).toContainText('Рейтинг не изменился', { timeout: 45_000 });
    await expect(rating(p)).toHaveCount(0);
  }
  await page.goto('/profile', { waitUntil: 'networkidle' });
  await expect(page.getByText('Рейтинг 1200', { exact: true })).toBeVisible();
});

for (const [device, viewport] of [['десктоп', { width: 1440, height: 900 }], ['телефон', { width: 390, height: 844 }]] as const) {
  test(`гость видит режим и создаёт аккаунт: ${device}`, async ({ page, browser }) => {
    await page.setViewportSize(viewport);
    await page.goto('/', { waitUntil: 'networkidle' });
    const rated = page.getByRole('radio', { name: 'Рейтинговая игра' });
    await expect(page.getByRole('radiogroup', { name: 'Режим' }).getByRole('radio')).toHaveText([/^Рейтинговая игра/, /^Против ИИ/, /^С другом по ссылке/]);
    await expect(rated).toContainText('Нужен аккаунт');
    await expect(page.getByRole('radio', { name: 'Против ИИ' })).toBeChecked();
    await rated.click();
    await expect(page.getByTestId('need-account')).toContainText('В нём хранится рейтинг, ваши партии сохранятся.');
    await expect(page.getByRole('button', { name: 'Найти соперника' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Войти в аккаунт' })).toBeVisible();

    await page.getByRole('button', { name: 'Создать аккаунт' }).click();
    const name = `gost_${Date.now().toString(36)}`;
    const signUp = page.getByRole('dialog', { name: 'Создать аккаунт' });
    await signUp.getByLabel('Почта').fill(`${name}@example.com`);
    await signUp.getByLabel('Пароль').fill('secret123');
    await signUp.getByLabel('Имя для друзей').fill(name);
    await signUp.getByRole('button', { name: 'Создать аккаунт' }).click();
    // Нового игрока встречает профиль; под ним та же главная, режим выбран, поиск сам не начался.
    await page.getByRole('dialog', { name: 'Профиль и настройки' }).getByRole('button', { name: 'Закрыть' }).click();
    await expect(page).toHaveURL('/');
    await expect(rated).toBeChecked();
    await expect(rated).toContainText('Ваш рейтинг: 1200');
    await expect(page.getByRole('button', { name: 'Найти соперника' })).toBeVisible();

    // Другой браузер, тот же игрок: вход по ссылке под кнопкой.
    const other = await (await browser.newContext({ viewport })).newPage();
    await other.goto('/', { waitUntil: 'networkidle' });
    await other.getByRole('radio', { name: 'Рейтинговая игра' }).click();
    await other.getByRole('button', { name: 'Войти в аккаунт' }).click();
    const signIn = other.getByRole('dialog', { name: 'Войти' });
    await signIn.getByLabel('Почта').fill(`${name}@example.com`);
    await signIn.getByLabel('Пароль').fill('secret123');
    await signIn.getByRole('button', { name: 'Войти' }).click();
    await expect(signIn).toBeHidden();
    await expect(other.getByRole('radio', { name: 'Рейтинговая игра' })).toBeChecked();
    await expect(other.getByRole('button', { name: 'Найти соперника' })).toBeVisible();
    await other.context().close();
  });
}

test('сервер не ответил с первого раза: режим появляется у гостя без перезагрузки', async ({ page }) => {
  let asked = 0;
  await page.route('**/api/v1/config', (route) => (asked++ === 0 ? route.abort() : route.continue()));
  await page.goto('/');
  await expect(page.getByRole('radio', { name: 'Рейтинговая игра' })).toBeVisible();
  expect(asked).toBeGreaterThan(1);
});

test('режим выключен: на сайте его нет', async ({ page }) => {
  await page.route('**/api/v1/config', (route) => route.fulfill({ json: { rated: false } }));
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.getByRole('radio', { name: 'Против ИИ' })).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Рейтинговая игра' })).toHaveCount(0);
  await page.goto('/terms', { waitUntil: 'networkidle' });
  await expect(page.getByRole('heading', { name: 'Мозги' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Рейтинговые партии' })).toHaveCount(0);
});

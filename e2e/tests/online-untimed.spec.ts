import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';

/**
 * Партия с другом «Без лимита» в двух контекстах против настоящего сервера (CHE-183): до принятия партия
 * не стартует, на первый ход у обоих нет ни срока, ни отсчёта, в том числе после перезагрузки.
 * В партии 5+0 отсчёт на месте. Запуск — как у online-clock.spec.ts, скриншоты — `E2E_SHOTS=1`.
 */
test.use(NO_WEBGL);
test.skip(!process.env.E2E_API_URL, 'нужен сервер: задайте E2E_API_URL');

/** Дольше срока первого хода (30 с) вместе с опросом таймера на сервере. */
const LONGER_THAN_FIRST_MOVE_MS = 33_000;

const countdown = (page: Page) => page.getByTestId('first-move-banner');
const moveList = (page: Page) => page.locator('.play-moves');

async function shot(page: Page, name: string) {
  if (!process.env.E2E_SHOTS) return;
  await page.waitForTimeout(500); // баннер выезжает 220 мс
  await page.screenshot({ path: `screenshots/untimed-${name}-1440x900.png` });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: `screenshots/untimed-${name}-390x844.png` });
  await page.setViewportSize({ width: 1440, height: 900 });
}

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

/** Белые создают приглашение; возвращает ссылку. */
async function invite(page: Page, control: string): Promise<string> {
  await page.goto('/play');
  const form = page.getByRole('form', { name: 'Игра с другом' });
  await form.getByText(control, { exact: true }).click();
  await form.getByText('Белые', { exact: true }).click();
  await form.getByRole('button', { name: 'Создать ссылку' }).click();
  const link = page.getByRole('textbox', { name: 'Ссылка-приглашение' });
  await expect(link).toHaveValue(/\/play\/.+\?code=/);
  return link.inputValue();
}

test('без лимита: оба думают над первым ходом дольше 30 секунд', async ({ browser }) => {
  test.setTimeout(240_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const w = white.page;
  const b = black.page;
  try {
    const link = await invite(w, 'Без лимита');
    await expect(w.locator('.facts')).toContainText('без лимита');

    // Друг открыл ссылку, но не принял вызов: партия не началась.
    await b.goto(link);
    await expect(b.locator('.facts')).toHaveText(/Вы играете чёрными\s*без лимита/);
    await shot(b, 'invite-black');
    await expect(w.getByText('Ждём, пока друг примет вызов')).toBeVisible();
    for (const p of [w, b]) await expect(countdown(p)).toHaveCount(0);
    await shot(w, 'waiting-white');

    await b.getByRole('button', { name: 'Принять вызов' }).click();
    await expect(w.getByText('Ваш ход')).toBeVisible({ timeout: 30_000 });
    await expect(b.getByText('Ход соперника')).toBeVisible();

    // Белые думают дольше 30 секунд и ходят, посреди ожидания обновив вкладку.
    await w.reload();
    await expect(w.getByText('Ваш ход')).toBeVisible();
    for (const p of [w, b]) await expect(countdown(p)).toHaveCount(0);
    await w.waitForTimeout(LONGER_THAN_FIRST_MOVE_MS);
    for (const p of [w, b]) {
      await expect(countdown(p)).toHaveCount(0);
      await expect(p.getByRole('timer')).toHaveCount(0);
    }
    await shot(w, 'first-move-white');
    await shot(b, 'first-move-black');
    await play(w, 'e2e4');
    await expect(moveList(b)).toContainText('e4', { timeout: 30_000 });

    // Чёрные — так же.
    await b.reload();
    await expect(b.getByText('Ваш ход')).toBeVisible();
    await b.waitForTimeout(LONGER_THAN_FIRST_MOVE_MS);
    for (const p of [w, b]) await expect(countdown(p)).toHaveCount(0);
    await shot(w, 'reply-white');
    await shot(b, 'reply-black');
    await play(b, 'e7e5');
    await expect(moveList(w)).toContainText('e5', { timeout: 30_000 });
    await expect(w.getByText('Ваш ход')).toBeVisible();
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

test('без лимита: отменённое приглашение принять нельзя', async ({ browser }) => {
  const white = await newPage(browser);
  const black = await newPage(browser);
  try {
    const link = await invite(white.page, 'Без лимита');
    await white.page.getByRole('button', { name: 'Отменить приглашение' }).click();
    await expect(white.page).not.toHaveURL(/code=/);
    await black.page.goto(link);
    await expect(black.page.getByRole('heading', { name: 'Приглашение отменено' })).toBeVisible();
    await expect(black.page.getByRole('button', { name: 'Принять вызов' })).toHaveCount(0);
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

test('5+0: отсчёт первого хода у обоих на месте', async ({ browser }) => {
  test.setTimeout(90_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const w = white.page;
  const b = black.page;
  try {
    await b.goto(await invite(w, '5+0'));
    await b.getByRole('button', { name: 'Принять вызов' }).click();
    await expect(countdown(w)).toContainText('Ваш первый ход. Партия отменится через', { timeout: 20_000 });
    await expect(countdown(b)).toContainText('Ждём первый ход соперника. Партия отменится через');
    await shot(w, 'timed-5-0-white');
    await shot(b, 'timed-5-0-black');
    // Никто не ходит: сервер отменяет партию без победителя.
    for (const p of [w, b]) {
      await expect(p.getByRole('dialog', { name: 'Итог партии' })).toContainText('Партия отменена', { timeout: 45_000 });
    }
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

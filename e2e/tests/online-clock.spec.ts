import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';

/**
 * Онлайн-партия в двух контекстах браузера против настоящего сервера (CHE-34):
 * таймер при создании, часы на плашках, обрыв и возврат без выброса из партии,
 * обновление вкладки, флаг по времени.
 *
 * Нужен запущенный сервер (`server/`) и веб, собранный с тем же `NEXT_PUBLIC_API_URL`.
 * Адрес API передаётся в `E2E_API_URL`; без него сценарий пропускается. В CI сервер поднимает джоба e2e (ci.yml).
 *   E2E_API_URL=http://localhost:8080/api/v1 BASE_URL=http://localhost:3000 pnpm --filter @chess/e2e e2e online-clock
 * Скриншоты для PR: `E2E_SHOTS=1` → e2e/screenshots/online-*.png.
 *
 * Обе вкладки — без WebGL, ходы кликами по 2D-доске (CHE-35): две 3D-сцены на SwiftShader в одном
 * браузере грузят CPU так, что клики и сокет второго игрока опаздывают на десятки секунд,
 * а часы в 1+1 за это время успевают уйти. 3D-сцену проверяет smoke.spec.ts.
 */
test.use(NO_WEBGL);

const API = process.env.E2E_API_URL;
const SHOTS = !!process.env.E2E_SHOTS;

test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `screenshots/online-${name}.png` });
}

const moveList = (page: Page) => page.locator('.play-moves');
const banner = (page: Page) => page.locator('.play-banner');
const timer = (page: Page, name: 'Ваши часы' | 'Часы соперника') => page.getByRole('timer', { name });

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

test('два игрока: часы, обрыв и возврат, обновление вкладки, флаг, реванш', async ({ browser }) => {
  test.setTimeout(240_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const w = white.page;
  const b = black.page;

  // Создатель выбирает 1+1 и белых.
  await w.goto('/play');
  const form = w.getByRole('form', { name: 'Игра с другом' });
  await expect(form.getByRole('radio')).toHaveCount(8); // 5 таймеров + 3 цвета
  await form.getByText('1+1', { exact: true }).click();
  await form.getByText('Белые', { exact: true }).click();
  await shot(w, 'create');
  await form.getByRole('button', { name: 'Создать ссылку' }).click();
  const link = w.getByRole('textbox', { name: 'Ссылка-приглашение' });
  await expect(link).toHaveValue(/\/play\/.+\?code=/);
  await expect(w.locator('.facts')).toHaveText(/Вы играете белыми\s*1\+1/);

  // Друг принимает вызов.
  await b.goto(await link.inputValue());
  await expect(b.locator('.facts')).toHaveText(/Вы играете чёрными\s*1\+1/);
  await b.getByRole('button', { name: 'Принять вызов' }).click();

  // Создатель узнаёт о сопернике событием `joined`; сокет на SwiftShader в dev-режиме поднимается не сразу.
  for (const p of [w, b]) {
    await expect(timer(p, 'Ваши часы')).toHaveText('1:00', { timeout: 30_000 });
    await expect(timer(p, 'Часы соперника')).toHaveText('1:00');
  }
  await expect(w.getByText('Ваш ход')).toBeVisible();

  // Первые ходы (30 с на первый ход): часы белых пошли после первого хода чёрных.
  // Сокет второго контекста в dev-режиме может подняться не сразу: ход дойдёт событием или сверкой.
  await play(w, 'e2e4');
  await expect(moveList(b)).toContainText('e4', { timeout: 30_000 });
  await play(b, 'e7e5');
  await expect(moveList(w)).toContainText('e5');
  // Белые получили прибавку за первый ход, теперь идут их часы.
  await expect(timer(b, 'Ваши часы')).toHaveText('1:01');
  await expect(timer(w, 'Ваши часы')).toHaveText(/^(1:00|0:5\d)$/, { timeout: 5000 });
  await expect(timer(b, 'Часы соперника')).toHaveText(/^(1:00|0:5\d)$/);
  await shot(w, 'clocks');

  // Обрыв у чёрных: свой баннер сразу, партия на месте.
  await black.context.setOffline(true);
  await expect(banner(b)).toHaveText('Соединение потеряно, переподключаемся…');
  await expect(b.getByRole('button', { name: 'Сдаться' })).toBeVisible();
  await shot(b, 'reconnecting');

  // Пока чёрных нет, белые ходят (теперь идут часы чёрных) и видят «Соперник переподключается…».
  await play(w, 'g1f3');
  await expect(banner(w)).toHaveText('Соперник переподключается…', { timeout: 40_000 });
  await shot(w, 'opponent-offline');

  // Возврат: баннеры уходят, у чёрных актуальная позиция с пропущенным ходом.
  await black.context.setOffline(false);
  await expect(banner(b)).toHaveCount(0, { timeout: 15_000 });
  await expect(moveList(b)).toContainText('♘f3');
  await expect(banner(w)).toHaveCount(0, { timeout: 15_000 });
  await expect(b.getByText('Ваш ход')).toBeVisible();

  // Обновление вкладки белыми: тот же игрок возвращается в партию.
  await w.reload();
  await expect(moveList(w)).toContainText('♘f3');
  await expect(w.getByText('Ход соперника')).toBeVisible();
  // Остаток белых после Nf3 (+1 с прибавки) — около минуты, часы стоят.
  await expect(timer(w, 'Ваши часы')).toHaveText(/^(1:0[01]|0:5\d)$/);

  // Чёрные не ходят: меньше 30 с — тревожный цвет и пульсация, затем флаг.
  await expect(timer(b, 'Ваши часы')).toHaveClass(/low/, { timeout: 45_000 });
  await expect(timer(b, 'Ваши часы')).toHaveClass(/pulse/);
  await expect(timer(w, 'Часы соперника')).toHaveClass(/low/, { timeout: 15_000 });
  await shot(b, 'low-time');

  // Итог — карточкой, как в «Против ИИ» и «Вдвоём» (CHE-57).
  const result = (p: Page) => p.getByRole('dialog', { name: 'Партия окончена' });
  await expect(result(w)).toContainText('Вы победили', { timeout: 45_000 });
  await expect(result(w)).toContainText('У соперника вышло время');
  await expect(result(b)).toContainText('Вы проиграли');
  await expect(result(b)).toContainText('У вас вышло время');
  await expect(timer(b, 'Ваши часы')).toHaveText('0.0');
  await shot(w, 'flag');

  // Реванш после проигрыша по времени: просрочивший зовёт, соперник принимает в баннере (CHE-252). Цвета поменялись, часы полные.
  const first = w.url();
  await result(b).getByRole('button', { name: 'Реванш' }).click();
  await w.getByTestId('rematch-banner').getByRole('button', { name: 'Принять' }).click({ timeout: 15_000 });
  await expect(w).not.toHaveURL(first, { timeout: 15_000 });
  await expect(b).toHaveURL(w.url(), { timeout: 15_000 });
  await expect(b.getByText('Ваш ход')).toBeVisible();
  for (const p of [w, b]) await expect(timer(p, 'Ваши часы')).toHaveText('1:00');

  await white.context.close();
  await black.context.close();
});

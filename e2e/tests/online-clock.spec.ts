import { expect, test, type Browser, type Page } from '@playwright/test';

/**
 * Онлайн-партия в двух контекстах браузера против настоящего сервера (CHE-34):
 * таймер при создании, часы на плашках, обрыв и возврат без выброса из партии,
 * обновление вкладки, флаг по времени.
 *
 * Нужен запущенный сервер (`server/`) и веб, собранный с тем же `NEXT_PUBLIC_API_URL`.
 * Адрес API передаётся в `E2E_API_URL`; без него сценарий пропускается (в CI-джобе e2e сервера нет).
 *   E2E_API_URL=http://localhost:8080/api/v1 BASE_URL=http://localhost:3000 pnpm --filter @chess/e2e e2e -- online-clock
 * Скриншоты для PR: `E2E_SHOTS=1` → e2e/screenshots/online-*.png.
 */
const API = process.env.E2E_API_URL;
const SHOTS = !!process.env.E2E_SHOTS;

test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `screenshots/online-${name}.png` });
}

/** Ход через REST (контракт §3): ввод мышью в 3D проверяют другие сценарии, здесь важны часы и связь. */
async function move(page: Page, uci: string, ply: number) {
  const status = await page.evaluate(
    async ({ api, uci, ply }) => {
      const auth = JSON.parse(localStorage.getItem('chess.auth')!);
      const id = location.pathname.split('/').pop();
      const res = await fetch(`${api}/games/${id}/moves`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${auth.accessToken}` },
        body: JSON.stringify({ uci, ply }),
      });
      return res.status;
    },
    { api: API!, uci, ply },
  );
  expect(status, `ход ${uci}`).toBe(200);
}

const moveList = (page: Page) => page.locator('.play-moves');
const banner = (page: Page) => page.locator('.play-banner');
const timer = (page: Page, name: 'Ваши часы' | 'Часы соперника') => page.getByRole('timer', { name });

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

test('два игрока: часы, обрыв и возврат, обновление вкладки, флаг', async ({ browser }) => {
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
  await form.getByText('Белыми').click();
  await shot(w, 'create');
  await form.getByRole('button', { name: 'Создать ссылку' }).click();
  const link = w.getByRole('textbox', { name: 'Ссылка-приглашение' });
  await expect(link).toHaveValue(/\/play\/.+\?code=/);
  await expect(w.getByText('Вы играете белыми · 1+1')).toBeVisible();

  // Друг принимает вызов.
  await b.goto(await link.inputValue());
  await expect(b.getByText('Вы играете чёрными · 1+1')).toBeVisible();
  await b.getByRole('button', { name: 'Принять вызов' }).click();

  // Создатель узнаёт о сопернике событием `joined`; сокет на SwiftShader в dev-режиме поднимается не сразу.
  for (const p of [w, b]) {
    await expect(timer(p, 'Ваши часы')).toHaveText('1:00', { timeout: 30_000 });
    await expect(timer(p, 'Часы соперника')).toHaveText('1:00');
  }
  await expect(w.getByText('Ваш ход')).toBeVisible();

  // Первые ходы (30 с на первый ход): часы белых пошли после первого хода чёрных.
  // Сокет второго контекста в dev-режиме и на SwiftShader может подняться не сразу: ход дойдёт событием или сверкой.
  await move(w, 'e2e4', 1);
  await expect(moveList(b)).toContainText('e4', { timeout: 30_000 });
  await move(b, 'e7e5', 2);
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
  await move(w, 'g1f3', 3);
  await expect(banner(w)).toHaveText('Соперник переподключается…', { timeout: 40_000 });
  await shot(w, 'opponent-offline');

  // Возврат: баннеры уходят, у чёрных актуальная позиция с пропущенным ходом.
  await black.context.setOffline(false);
  await expect(banner(b)).toHaveCount(0, { timeout: 15_000 });
  await expect(moveList(b)).toContainText('Nf3');
  await expect(banner(w)).toHaveCount(0, { timeout: 15_000 });
  await expect(b.getByText('Ваш ход')).toBeVisible();

  // Обновление вкладки белыми: тот же игрок возвращается в партию.
  await w.reload();
  await expect(moveList(w)).toContainText('Nf3');
  await expect(w.getByText('Ход соперника')).toBeVisible();
  await expect(timer(w, 'Ваши часы')).toHaveText(/^0:\d\d$/);

  // Чёрные не ходят: меньше 30 с — тревожный цвет и пульсация, затем флаг.
  await expect(timer(b, 'Ваши часы')).toHaveClass(/low/, { timeout: 45_000 });
  await expect(timer(b, 'Ваши часы')).toHaveClass(/pulse/);
  await expect(timer(w, 'Часы соперника')).toHaveClass(/low/, { timeout: 15_000 });
  await shot(b, 'low-time');

  await expect(w.getByText('Вы победили · время вышло')).toBeVisible({ timeout: 45_000 });
  await expect(b.getByText('Вы проиграли · время вышло')).toBeVisible();
  await expect(timer(b, 'Ваши часы')).toHaveText('0.0');
  await shot(w, 'flag');

  await white.context.close();
  await black.context.close();
});

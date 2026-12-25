import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_WEBGL, play, resign } from './board2d';
import { openEnd } from './openReview';

/**
 * Совместный онлайн-разбор в двух контекстах браузера против настоящего сервера (CHE-117):
 * партия до сдачи → у обоих есть золотая кнопка «Разобрать партию» → оба открывают разбор,
 * видят одинаковую точность, ники и статус соперника.
 */
test.use(NO_WEBGL);

const API = process.env.E2E_API_URL;
test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

test('онлайн-разбор: оба игрока открывают разбор и видят одинаковые цифры и статус соперника', async ({ browser }) => {
  test.setTimeout(180_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const w: Page = white.page;
  const b: Page = black.page;

  try {
    await w.goto('/play');
    const form = w.getByRole('form', { name: 'Игра с другом' });
    await form.getByText('5+0', { exact: true }).click();
    await form.getByText('Белые', { exact: true }).click();
    await form.getByRole('button', { name: 'Создать ссылку' }).click();
    const link = w.getByRole('textbox', { name: 'Ссылка-приглашение' });
    await expect(link).toHaveValue(/\/play\/.+\?code=/);

    await b.goto(await link.inputValue());
    await b.getByRole('button', { name: 'Принять вызов' }).click();
    await expect(w.getByText('Ваш ход')).toBeVisible({ timeout: 30_000 });

    await play(w, 'e2e4');
    await expect(b.locator('.play-moves')).toContainText('e4', { timeout: 30_000 });
    await play(b, 'e7e5');
    await expect(w.locator('.play-moves')).toContainText('e5', { timeout: 30_000 });
    await play(w, 'g1f3');
    await expect(b.locator('.play-moves')).toContainText('♘f3', { timeout: 30_000 });

    // Чёрные сдаются на 2-м ходу.
    await resign(b);

    for (const p of [w, b]) {
      await openEnd(p);
      const card = p.getByRole('dialog', { name: 'Итог партии' });
      await expect(card).toBeVisible({ timeout: 15_000 });
      await card.getByRole('button', { name: 'Разобрать партию' }).click();
      await expect(p.getByRole('heading', { name: 'Разбор партии' })).toBeVisible();
    }

    // Статус соперника под ником.
    await expect(w.getByTestId('review-status-b')).toHaveText('смотрит разбор');
    await expect(b.getByTestId('review-status-w')).toHaveText('смотрит разбор');

    // Ждём завершения расчёта у обоих и сверяем точность белых и чёрных.
    for (const p of [w, b]) await expect(p.locator('.cats')).toBeVisible({ timeout: 60_000 });
    const wAccW = await w.getByTestId('review-w').locator('.acc').textContent();
    const bAccW = await b.getByTestId('review-w').locator('.acc').textContent();
    const wAccB = await w.getByTestId('review-b').locator('.acc').textContent();
    const bAccB = await b.getByTestId('review-b').locator('.acc').textContent();
    expect(wAccW).toBe(bAccW);
    expect(wAccB).toBe(bAccB);
    // 1. e4 e5 2. ♘f3 — одни книжные ходы: вместо точности прочерк (CHE-250).
    expect([wAccW, wAccB]).toEqual(['—', '—']);
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

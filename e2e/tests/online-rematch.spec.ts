import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';

/**
 * Онлайн-реванш в двух контекстах браузера против настоящего сервера (CHE-118):
 * предложение + отмена, отказ, принятие со сменой цветов и теми же часами.
 */
test.use(NO_WEBGL);

const API = process.env.E2E_API_URL;
test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

async function startAndResign(w: Page, b: Page) {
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

  // Чёрные сдаются.
  await b.getByRole('button', { name: 'Сдаться' }).click();
  await b.getByRole('dialog').getByRole('button', { name: 'Да' }).click();
  await expect(w.getByRole('dialog', { name: 'Итог партии' })).toBeVisible({ timeout: 15_000 });
  await expect(b.getByRole('dialog', { name: 'Итог партии' })).toBeVisible({ timeout: 15_000 });
}

test('онлайн-реванш: отмена, принятие (смена цветов и те же часы), отказ', async ({ browser }) => {
  test.setTimeout(180_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const w = white.page;
  const b = black.page;

  try {
    await startAndResign(w, b);
    const firstUrl = w.url();

    // 1. Предложение и отмена.
    await w.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Реванш' }).click();
    await expect(w.getByText('Ждём ответа соперника…')).toBeVisible();
    await expect(b.getByTestId('rematch-banner')).toContainText('зовёт на реванш', { timeout: 15_000 });

    await w.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Отменить' }).click();
    await expect(b.getByTestId('rematch-banner')).toHaveCount(0, { timeout: 15_000 });

    // 2. Повторное предложение и принятие → новая партия со сменой цветов и часами 5:00.
    await w.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Реванш' }).click();
    await expect(b.getByTestId('rematch-banner')).toContainText('зовёт на реванш', { timeout: 15_000 });
    await b.getByTestId('rematch-banner').getByRole('button', { name: 'Принять' }).click();

    await expect(w).not.toHaveURL(firstUrl, { timeout: 15_000 });
    await expect(b).not.toHaveURL(firstUrl, { timeout: 15_000 });
    // Бывшие чёрные теперь играют белыми и ходят первыми.
    await expect(b.getByText('Ваш ход')).toBeVisible({ timeout: 15_000 });
    await expect(b.getByRole('timer', { name: 'Ваши часы' })).toHaveText('5:00');
    await expect(w.getByRole('timer', { name: 'Ваши часы' })).toHaveText('5:00');

    // 3. Отказ от реванша в новой партии.
    await w.getByRole('button', { name: 'Сдаться' }).click();
    await w.getByRole('dialog').getByRole('button', { name: 'Да' }).click();
    await expect(b.getByRole('dialog', { name: 'Итог партии' })).toBeVisible({ timeout: 15_000 });

    await b.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Реванш' }).click();
    await expect(w.getByTestId('rematch-banner')).toContainText('зовёт на реванш', { timeout: 15_000 });
    await w.getByTestId('rematch-banner').getByRole('button', { name: 'Отклонить' }).click();
    await expect(b.getByTestId('rematch-banner')).toContainText('Соперник отказался от реванша', { timeout: 15_000 });
    await expect(b.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Реванш' })).toBeDisabled();
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

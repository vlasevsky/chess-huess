import { expect, test, type Browser } from '@playwright/test';
import { NO_WEBGL, play, square } from './board2d';

/**
 * E2E: отмена хода во всех режимах (CHE-108): против ИИ, вдвоём за одним экраном и онлайн.
 */
test.use(NO_WEBGL);

test('отмена хода против ИИ откатывает пару полуходов', async ({ page }) => {
  await page.goto('/ai');
  await page.getByRole('button', { name: 'Начать партию' }).click();
  await play(page, 'e2e4');
  await expect(page.locator('.play-moves')).toContainText('e4');
  // Ждём ответа ИИ, затем отменяем ход.
  await expect(page.getByText('Ваш ход')).toBeVisible({ timeout: 20_000 });
  await page.getByRole('button', { name: 'Отменить' }).click();
  await expect(square(page, 'e2')).toHaveAccessibleName('e2, белая пешка');
});

test('отмена хода вдвоём (Pass & Play) откатывает последний полуход', async ({ page }) => {
  await page.goto('/local');
  await page.getByRole('button', { name: 'Начать партию' }).click();
  await play(page, 'e2e4');
  await expect(square(page, 'e4')).toHaveAccessibleName('e4, белая пешка');
  await page.getByRole('button', { name: 'Отменить ход' }).click();
  // Вдвоём отмену подтверждает соперник: «Чёрные, разрешаете отменить ход?» → «Да».
  await page.getByRole('alertdialog').getByRole('button', { name: 'Да' }).click();
  await expect(square(page, 'e2')).toHaveAccessibleName('e2, белая пешка');
});

const API = process.env.E2E_API_URL;

async function newPage(browser: Browser) {
  const context = await browser.newContext();
  return { context, page: await context.newPage() };
}

test('онлайн-отмена хода: запрос, принятие соперником и откат на обеих досках', async ({ browser }) => {
  test.skip(!API, 'нужен сервер: задайте E2E_API_URL');
  test.setTimeout(120_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const w = white.page;
  const b = black.page;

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

    // Белые просят отменить ход.
    await w.getByRole('button', { name: 'Отменить' }).click();
    await expect(w.getByTestId('takeback-wait')).toBeVisible();
    const offer = b.getByTestId('takeback-offer');
    await expect(offer).toBeVisible({ timeout: 15_000 });

    // Чёрные принимают → пешка возвращается на e2 у обоих.
    await offer.getByRole('button', { name: 'Принять' }).click();
    await expect(square(w, 'e2')).toHaveAccessibleName('e2, белая пешка', { timeout: 15_000 });
    await expect(square(b, 'e2')).toHaveAccessibleName('e2, белая пешка', { timeout: 15_000 });
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

import { expect, test, type Page } from '@playwright/test';
import { moveList, NO_WEBGL, play, resign, square } from './board2d';

/**
 * «Против ИИ» (/ai, CHE-32) — полная партия до итога. Ходы кликами по 2D-доске (Chromium без WebGL).
 * Движок настоящий (Stockfish в воркере), поэтому его ответы не угадываем:
 *  - мат: позиция до мата в 1 подкладывается в сохранение `chess.ai` (так экран переживает перезагрузку),
 *    последний ход и мат — через UI;
 *  - сдача: новая партия с экрана настройки, ходы с ответами ИИ, затем «Сдаться».
 */
test.use(NO_WEBGL);

const SHOTS = !!process.env.E2E_SHOTS;
const status = (page: Page) => page.locator('.play-status');
const result = (page: Page) => page.getByRole('dialog', { name: 'Итог партии' });

test('ИИ: мат в один ход из сохранённой партии', async ({ page }) => {
  // 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6?? — белые ставят мат Qxf7#.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(
      'chess.ai',
      JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'] }),
    );
  });
  await page.goto('/ai');
  await expect(page.getByTestId('plate-ai')).toContainText('Ученик');
  await expect(status(page)).toHaveText('Ваш ход');
  await expect(moveList(page)).toContainText('Nf6');
  await expect(square(page, 'h5')).toHaveAccessibleName('h5, белый ферзь');

  await play(page, 'h5f7');
  await expect(result(page)).toContainText('Победа!');
  await expect(result(page)).toContainText('Мат');
  await expect(status(page)).toHaveText('Партия окончена');
  await expect(moveList(page)).toContainText('Qxf7#');
  await expect(square(page, 'e8')).toHaveClass(/check/);
  // Доска больше не принимает ходы, сохранение стёрто.
  await expect(square(page, 'a2')).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('chess.ai'))).toBeNull();
  if (SHOTS) await page.screenshot({ path: 'screenshots/ai-mate.png' });

  // «Ещё партию» — новая партия с начальной позиции.
  await result(page).getByRole('button', { name: 'Ещё партию' }).click();
  await expect(result(page)).toHaveCount(0);
  await expect(square(page, 'e2')).toHaveAccessibleName('e2, белый пешка');
  await expect(status(page)).toHaveText('Ваш ход');
});

test('ИИ: партия белыми с ответами движка, перезагрузка и сдача', async ({ page }) => {
  await page.goto('/ai');
  const form = page.getByRole('form', { name: 'Против ИИ' });
  await form.getByText('Ученик').click();
  await form.getByText('Белые', { exact: true }).click();
  await form.getByRole('button', { name: 'Начать партию' }).click();

  await expect(status(page)).toHaveText('Ваш ход');
  await play(page, 'e2e4');
  // ИИ думает не меньше 500 мс, затем отвечает.
  await expect(moveList(page).locator('li')).toHaveCount(1);
  await expect(moveList(page).locator('li').first().locator('span').nth(1)).not.toBeEmpty({ timeout: 20_000 });
  await expect(status(page)).toHaveText('Ваш ход');

  // После любого первого хода чёрных d2-d4 легален.
  await play(page, 'd2d4');
  await expect(moveList(page).locator('li').nth(1).locator('span').nth(1)).not.toBeEmpty({ timeout: 20_000 });
  await expect(status(page)).toHaveText('Ваш ход');
  const moves = await moveList(page).locator('li').allTextContents();

  // Перезагрузка: партия восстанавливается из localStorage.
  await page.reload();
  await expect(moveList(page).locator('li')).toHaveText(moves);
  await expect(status(page)).toHaveText('Ваш ход');

  await resign(page);
  await expect(result(page)).toContainText('Поражение');
  await expect(result(page)).toContainText('Вы сдались');
  await expect(status(page)).toHaveText('Партия окончена');

  // «Сменить уровень» — назад к настройке.
  await result(page).getByRole('button', { name: 'Сменить уровень' }).click();
  await expect(form).toBeVisible();
});

test('ИИ: за чёрных движок ходит первым, доска развёрнута', async ({ page }) => {
  await page.goto('/ai');
  const form = page.getByRole('form', { name: 'Против ИИ' });
  await form.getByText('Ученик').click();
  await form.getByText('Чёрные', { exact: true }).click();
  await form.getByRole('button', { name: 'Начать партию' }).click();

  // Чёрные внизу: первая клетка в верхнем левом углу — h1.
  await expect(page.locator('[data-square]').first()).toHaveAttribute('data-square', 'h1');
  await expect(moveList(page).locator('li').first().locator('span').first()).not.toBeEmpty({ timeout: 20_000 });
  await expect(status(page)).toHaveText('Ваш ход');
  // e7-e6 легален после любого первого хода белых.
  await play(page, 'e7e6');
  await expect(moveList(page).locator('li').first().locator('span').nth(1)).toHaveText('e6');
  await expect(moveList(page).locator('li').nth(1).locator('span').first()).not.toBeEmpty({ timeout: 20_000 });

  await resign(page);
  await expect(result(page)).toContainText('Поражение');
});

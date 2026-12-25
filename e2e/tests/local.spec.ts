import { expect, test, type Page } from '@playwright/test';
import { moveList, NO_WEBGL, play, resign, square } from './board2d';

/** «Вдвоём на одном экране» (/local) — полные партии до итога. Ходы кликами по 2D-доске (Chromium без WebGL). */
test.use(NO_WEBGL);

const SHOTS = !!process.env.E2E_SHOTS;
const status = (page: Page) => page.locator('.play-status .s1');
const result = (page: Page) => page.getByRole('dialog', { name: 'Партия окончена' });
const clock = (page: Page, side: 'белые' | 'чёрные') => page.getByRole('timer', { name: `Часы: ${side}` });

test('вдвоём: детский мат 5+0 — часы, перезагрузка, мат и итог', async ({ page }) => {
  await page.goto('/local');
  const form = page.getByRole('form', { name: 'Вдвоём на одном экране' });
  await form.getByText('5+0', { exact: true }).click();
  await form.getByRole('button', { name: 'Начать партию' }).click();

  await expect(clock(page, 'белые')).toHaveText('5:00');
  await expect(clock(page, 'чёрные')).toHaveText('5:00');
  await expect(status(page)).toHaveText('Ход белых');

  // Ходят обе стороны за одной доской; доска не поворачивается.
  await play(page, 'f2f3');
  await expect(status(page)).toHaveText('Ход чёрных');
  await expect(page.locator('[data-square]').first()).toHaveAttribute('data-square', 'a8');
  await play(page, 'e7e5');
  await play(page, 'g2g4');
  // Часы чёрных пошли после их первого хода.
  await expect(clock(page, 'чёрные')).toHaveText(/^4:5\d$/, { timeout: 15_000 });

  // Перезагрузка посреди партии: ходы и часы на месте.
  await page.reload();
  await expect(moveList(page)).toContainText('g4');
  await expect(status(page)).toHaveText('Ход чёрных');
  await expect(clock(page, 'белые')).toHaveText(/^[45]:\d\d$/);

  await play(page, 'd8h4');
  await expect(result(page)).toContainText('Победа чёрных');
  await expect(result(page)).toContainText('Мат');
  await expect(status(page)).toHaveText('Партия окончена');
  await expect(moveList(page)).toContainText('♕h4#');
  await expect(square(page, 'e1')).toHaveClass(/check/);
  await expect(square(page, 'a2')).toBeDisabled();
  // Часы встали.
  const frozen = await clock(page, 'белые').innerText();
  await page.waitForTimeout(1500);
  await expect(clock(page, 'белые')).toHaveText(frozen);
  if (SHOTS) await page.screenshot({ path: 'screenshots/local-mate.png' });

  await result(page).getByRole('button', { name: 'Реванш' }).click();
  await expect(result(page)).toHaveCount(0);
  await expect(status(page)).toHaveText('Ход белых');
  await expect(moveList(page)).toHaveText('Ходов пока нет');
});

test('вдвоём без лимита: сдача и ничья по согласию', async ({ page }) => {
  await page.goto('/local');
  const form = page.getByRole('form', { name: 'Вдвоём на одном экране' });
  await form.getByText('Без лимита').click();
  await form.getByRole('button', { name: 'Начать партию' }).click();
  await expect(page.getByRole('timer')).toHaveCount(0);

  await play(page, 'e2e4');
  await resign(page);
  // Сдаётся сторона, чей ход.
  await expect(result(page)).toContainText('Чёрные сдались');

  await result(page).getByRole('button', { name: 'Реванш' }).click();
  await play(page, 'd2d4');
  await page.getByRole('button', { name: 'Ничья' }).click();
  const drawDialog = page.getByRole('alertdialog', { name: /предлагают ничью/ });
  await expect(drawDialog).toBeVisible();
  await drawDialog.getByRole('button', { name: 'Да' }).click();
  await expect(result(page)).toContainText('Ничья по согласию');
});

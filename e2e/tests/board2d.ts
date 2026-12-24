import { expect, type Page } from '@playwright/test';

/**
 * Общее для сценариев, где ходы делаются кликами по 2D-доске (CHE-35).
 * Доска — DOM (CHE-38): клетки — кнопки
 * с `data-square`, ввод «клик по фигуре — клик по цели». Флаги NO_WEBGL остались от 3D-сцены: доске WebGL не нужен.
 */
export const NO_WEBGL = {
  launchOptions: {
    args: ['--disable-webgl', '--disable-3d-apis'],
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  },
};

export const square = (page: Page, sq: string) => page.locator(`.cb-sq[data-square="${sq}"]`);

/** Ход кликами: фигура, затем клетка-цель. После хода фигура стоит на `to`. */
export async function play(page: Page, uci: string) {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  await expect(square(page, from)).toBeEnabled();
  await square(page, from).click();
  await expect(square(page, from)).toHaveAttribute('aria-pressed', 'true');
  await square(page, to).click();
  await expect(square(page, to)).toHaveAccessibleName(/, (белый|белая|чёрный|чёрная) /);
}

export const moveList = (page: Page) => page.locator('.play-moves');

/** Сдаться: «Вы уверены, что хотите сдаться?» → «Да» (CHE-72). */
export async function resign(page: Page) {
  await page.getByRole('button', { name: 'Сдаться' }).click();
  const dialog = page.getByRole('alertdialog', { name: 'Вы уверены, что хотите сдаться?' });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Да' }).click();
}

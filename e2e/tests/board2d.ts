import { expect, type Page } from '@playwright/test';

/**
 * Общее для сценариев, где ходы делаются кликами по 2D-доске (CHE-35).
 * Chromium без WebGL показывает вместо 3D-сцены 2D-доску (CHE-28/CHE-52): клетки — кнопки
 * с `data-square`, ввод «клик по фигуре — клик по цели». Это надёжнее, чем целиться в 3D на SwiftShader.
 */
export const NO_WEBGL = {
  launchOptions: {
    args: ['--disable-webgl', '--disable-3d-apis'],
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  },
};

export const square = (page: Page, sq: string) => page.locator(`[data-square="${sq}"]`);

/** Ход кликами: фигура, затем клетка-цель. После хода фигура стоит на `to`. */
export async function play(page: Page, uci: string) {
  const from = uci.slice(0, 2);
  const to = uci.slice(2, 4);
  await expect(square(page, from)).toBeEnabled();
  await square(page, from).click();
  await expect(square(page, from)).toHaveAttribute('aria-pressed', 'true');
  await square(page, to).click();
  await expect(square(page, to)).toHaveAccessibleName(/, (белый|чёрный) /);
}

export const moveList = (page: Page) => page.locator('.play-moves');

/** Сдаться: подтверждение в 2 клика, второй не раньше чем через 300 мс (ConfirmButton). */
export async function resign(page: Page) {
  await page.getByRole('button', { name: 'Сдаться' }).click();
  const confirm = page.getByRole('button', { name: 'Точно сдаться?' });
  await expect(confirm).toBeVisible();
  await page.waitForTimeout(400);
  await confirm.click();
}

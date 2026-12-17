import { expect, test } from '@playwright/test';
import { square } from './board2d';

test('главная открывается и показывает доску темы без canvas', async ({ page }) => {
  await page.goto('/');
  const board = page.getByRole('group', { name: 'Шахматная доска' });
  await expect(board.locator('[data-square]')).toHaveCount(64);
  await expect(page.locator('.cb-piece')).toHaveCount(32);
  await expect(page.locator('canvas')).toHaveCount(0);
});

test('drag-and-drop: фигуру тащат мышью на легальную клетку (CHE-27)', async ({ page }) => {
  await page.goto('/local');
  await page.getByRole('button', { name: 'Начать партию' }).click();
  const from = await square(page, 'g1').boundingBox();
  const to = await square(page, 'f3').boundingBox();
  await page.mouse.move(from!.x + from!.width / 2, from!.y + from!.height / 2);
  await page.mouse.down();
  await page.mouse.move(to!.x + to!.width / 2, to!.y + to!.height / 2, { steps: 8 });
  await expect(page.locator('.cb-piece.dragging')).toHaveCount(1);
  await page.mouse.up();
  await expect(square(page, 'f3')).toHaveAccessibleName('f3, белый конь');
  await expect(page.locator('.play-moves')).toContainText('Nf3');
  // Нелегальный дроп возвращает фигуру: хода нет.
  const e7 = await square(page, 'e7').boundingBox();
  await page.mouse.move(e7!.x + e7!.width / 2, e7!.y + e7!.height / 2);
  await page.mouse.down();
  await page.mouse.move(e7!.x + e7!.width / 2, e7!.y - 3 * e7!.height, { steps: 6 });
  await page.mouse.up();
  await expect(square(page, 'e7')).toHaveAccessibleName('e7, чёрный пешка');
});

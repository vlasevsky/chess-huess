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
  await page.goto('/ai');
  await page.getByRole('button', { name: 'Начать партию' }).click();
  const drag = async (a: string, b: string) => {
    const from = (await square(page, a).boundingBox())!;
    const to = (await square(page, b).boundingBox())!;
    await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + to.width / 2, to.y + to.height / 2, { steps: 8 });
    await expect(page.locator('.cb-piece.dragging')).toHaveCount(1);
    await page.mouse.up();
  };
  // Нелегальный дроп возвращает фигуру: хода нет.
  await drag('e2', 'e5');
  await expect(square(page, 'e2')).toHaveAccessibleName('e2, белая пешка');
  await drag('g1', 'f3');
  await expect(square(page, 'f3')).toHaveAccessibleName('f3, белый конь');
  await expect(page.locator('.play-moves')).toContainText('♘f3');
});

test('старая ссылка /local ведёт на главную (CHE-222)', async ({ page }) => {
  await page.goto('/local');
  await expect(page).toHaveURL(/:\d+\/$/);
  await expect(page.getByRole('heading', { name: 'Новая партия' })).toBeVisible();
});

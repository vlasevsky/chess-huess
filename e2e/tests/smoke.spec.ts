import { expect, test } from '@playwright/test';

test('главная открывается и показывает доску', async ({ page }) => {
  await page.goto('/');
  await expect(page.locator('canvas')).toBeVisible({ timeout: 30_000 });
});

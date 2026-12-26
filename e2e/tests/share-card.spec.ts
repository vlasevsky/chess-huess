import { expect, test } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';

/**
 * Карточка итогов (CHE-221, CHE-232): отрисовка PNG 1080×1350 и копирование в буфер обмена.
 */
test.use(NO_WEBGL);

test('карточка итогов: PNG 1080×1350 рисуется и копируется в буфер обмена', async ({ page }) => {
  await page.addInitScript(() => {
    if (!sessionStorage.getItem('seeded')) {
      sessionStorage.setItem('seeded', '1');
      localStorage.setItem(
        'chess.ai',
        JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'] }),
      );
    }
    // Перехватываем буфер обмена, чтобы проверить реальный PNG-блоб (headless без разрешений clipboard-write).
    const copied: { type: string; size: number }[] = [];
    (window as unknown as { __copied: typeof copied }).__copied = copied;
    Object.defineProperty(navigator, 'share', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true });
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: {
        write: async (items: ClipboardItem[]) => {
          for (const item of items) {
            const blob = await item.getType('image/png');
            copied.push({ type: blob.type, size: blob.size });
          }
        },
      },
    });
  });

  await page.goto('/ai');
  await play(page, 'h5f7');
  await page.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Разобрать партию' }).click();
  await expect(page.locator('.cats')).toBeVisible({ timeout: 60_000 });
  await page.getByRole('tab', { name: 'По ходам' }).click();

  await page.getByRole('button', { name: 'Поделиться карточкой' }).click();
  const dialog = page.getByRole('dialog', { name: 'Карточка итогов' });
  await expect(dialog).toBeVisible();

  // Ждём готовую PNG-картинку и проверяем размеры 1080×1350.
  const img = dialog.getByTestId('share-png');
  await expect(img).toBeVisible({ timeout: 15_000 });
  const dims = await img.evaluate((el: HTMLImageElement) => ({ w: el.naturalWidth, h: el.naturalHeight }));
  expect(dims).toEqual({ w: 1080, h: 1350 });

  // Нажимаем «Поделиться» (копирование в буфер) и проверяем реальный PNG-блоб.
  await dialog.getByRole('button', { name: 'Поделиться' }).click();
  await expect(dialog.getByRole('button', { name: 'Скопировано' })).toBeVisible();
  const copied = await page.evaluate(() => (window as unknown as { __copied: { type: string; size: number }[] }).__copied);
  expect(copied).toHaveLength(1);
  expect(copied[0]!.type).toBe('image/png');
  expect(copied[0]!.size).toBeGreaterThan(5_000);
});

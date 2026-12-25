import { expect, type Page } from '@playwright/test';

/** С карточки «Партия окончена» рядом с доской — к «Итогу партии» (CHE-287). */
export async function openEnd(page: Page) {
  await page.getByRole('dialog', { name: 'Партия окончена' }).getByRole('button', { name: /^Итоги/ }).click();
}

/** Сдаться в подложенной партии, дождаться разбора и нажать «Начать разбор». */
export async function openReview(page: Page, moves: string[], me: 'w' | 'b' = 'w') {
  const save = JSON.stringify({ v: 1, level: 1, colorChoice: me, me, moves });
  await page.addInitScript((value) => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem('chess.ai', value);
    addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' })));
  }, save);
  await page.goto('/ai');
  page.setDefaultTimeout(15_000);
  const phone = (page.viewportSize()?.width ?? 0) <= 600;
  if (phone) await page.locator('.ph-bar').getByRole('button', { name: 'Ещё' }).click();
  await page.getByRole('button', { name: 'Сдаться' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: 'Да' }).click();
  await openEnd(page);
  await page.getByRole('button', { name: 'Разобрать партию' }).click();
  await expect(page.locator('.cats')).toBeVisible({ timeout: 60_000 }); // разбор готов; точности может и не быть (CHE-250)
  await page.getByTestId('review-start').click();
  await expect(page.getByTestId('review-current')).toContainText('Начальная позиция');
}

import { expect, test } from '@playwright/test';
import { NO_WEBGL, play, square } from './board2d';
import { openEnd } from './openReview';

/**
 * Сквозной e2e релиза v1.0 (CHE-46, CHE-78):
 * «Проверка хода» → мат → итог партии в правой панели (без затемнения доски) →
 * Game Review (шкала оценки, 11 классов, навигация) → Реванш.
 */
test.use(NO_WEBGL);

test('v1.0: проверка хода, итог в правой панели, Game Review и реванш (CHE-46, CHE-78)', async ({ page }) => {
  test.setTimeout(90_000);
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded-v1')) return;
    sessionStorage.setItem('seeded-v1', '1');
    localStorage.setItem(
      'chess.ai',
      JSON.stringify({
        v: 1,
        level: 1,
        colorChoice: 'w',
        me: 'w',
        moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'],
      }),
    );
  });

  await page.goto('/ai');
  await expect(square(page, 'h5')).toHaveAccessibleName('h5, белый ферзь');

  // 1. «Проверка хода» до мата.
  const checkBtn = page.getByRole('button', { name: /Проверить ход/ });
  await expect(checkBtn).toBeEnabled();
  await checkBtn.click();
  await expect(checkBtn).toContainText('Проверено', { timeout: 25_000 });
  await expect(page.getByTestId('move-badge-5')).toBeVisible();

  // 2. Мат → карточка в правой панели, за ней «Итог партии» (CHE-120, CHE-287), доска не затемнена.
  await play(page, 'h5f7');
  await openEnd(page);
  const result = page.locator('aside.panel').getByRole('dialog', { name: 'Итог партии' });
  await expect(result).toBeVisible();
  await expect(result).toContainText('Победа!');
  await expect(page.locator('.board-dim')).toHaveCount(0);
  await expect(square(page, 'e8')).toHaveClass(/check/);

  // 3. Game Review: шкала оценки и сводка 11 классов.
  await result.getByRole('button', { name: 'Разобрать партию' }).click();
  await expect(page.getByRole('heading', { name: 'Разбор партии' })).toBeVisible();
  await expect(page.getByTestId('eval-bar')).toBeVisible();
  await expect(page.getByTestId('cat-blunder')).toBeVisible({ timeout: 45_000 });

  // 4. Реванш из разбора: смена цвета на чёрные, доска развёрнута.
  await page.getByRole('button', { name: 'Реванш' }).click();
  await expect(page.getByRole('heading', { name: 'Разбор партии' })).toHaveCount(0);
  await expect(square(page, 'e7')).toHaveAccessibleName('e7, чёрная пешка');
});

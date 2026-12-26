import { expect, test } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { mockApi } from './mockApi';

/**
 * Первый визит (CHE-279) и флаги экспериментов на главной (CHE-278).
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

test.describe('Первый визит (CHE-279)', () => {
  test('чистая сессия на 390×664: старт без цепочки окон, бонус доступен вручную, подсказка уходит навсегда', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 664 });
    await mockApi(page, { account: false });
    await page.goto('/');
    await page.addStyleTag({ content: 'nextjs-portal { pointer-events: none !important; visibility: hidden !important; }' }).catch(() => undefined);

    // Ни одно обязательное окно не перекрывает главную; бонус открывается вручную.
    await expect(page.locator('.scrim [role="dialog"]')).toHaveCount(0);
    await expect(page.getByTestId('hud-daily-btn')).toBeVisible();

    // Подсказка у выбранного режима видна и скрывается по нажатию «Понятно», не возвращаясь после перезагрузки.
    const modeHint = page.getByTestId('first-visit-mode-hint');
    await expect(modeHint).toBeVisible();
    await modeHint.getByRole('button', { name: 'Скрыть подсказку' }).click();
    await expect(modeHint).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('first-visit-mode-hint')).toHaveCount(0);

    // Бонус доступен вручную.
    await page.getByTestId('hud-daily-btn').click();
    await expect(page.getByTestId('daily-bonus-modal')).toBeVisible();
    await page.getByTestId('daily-bonus-modal').locator('.meta-close').click();
    await expect(page.getByTestId('daily-bonus-modal')).toHaveCount(0);

    // Старт партии и подсказка выбора фигуры в первом матче с пропуском.
    await page.getByRole('button', { name: 'Начать партию' }).click();
    await expect(page).toHaveURL(/\/ai$/);
    const matchHint = page.getByTestId('first-match-hint');
    await expect(matchHint).toBeVisible();
    await matchHint.getByRole('button', { name: 'Пропустить' }).click();
    await expect(matchHint).toHaveCount(0);
    await page.reload();
    await expect(page.getByTestId('first-match-hint')).toHaveCount(0);
  });

  test('1440×900: одна подсказка на свободной доске, выбор фигуры в первом матче скрывает подсказку', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await mockApi(page, { account: false });
    await page.goto('/');
    await page.addStyleTag({ content: 'nextjs-portal { pointer-events: none !important; visibility: hidden !important; }' }).catch(() => undefined);

    await expect(page.getByTestId('free-board')).toContainText('Пробуйте ходы за обе стороны');
    await expect(page.getByTestId('first-visit-mode-hint')).toBeVisible();
    await page.getByRole('button', { name: 'Начать партию' }).click();
    await expect(page).toHaveURL(/\/ai$/);
    await expect(page.getByTestId('first-match-hint')).toBeVisible();

    // Клик по фигуре e2 сразу убирает подсказку первого матча.
    await page.locator('[data-square="e2"]').click();
    await expect(page.getByTestId('first-match-hint')).toHaveCount(0);
  });
});

test.describe('Эксперименты на главной (CHE-278)', () => {
  test('компактная строка целей и «Продолжить» как основное действие под флагами без потери сохранения', async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await mockApi(page, { account: false });
    await page.addInitScript(() => {
      localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 2, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] }));
    });

    await page.goto('/?exp_quests=compact&exp_resume=resume_primary');
    await page.addStyleTag({ content: 'nextjs-portal { pointer-events: none !important; visibility: hidden !important; }' }).catch(() => undefined);

    // Вариант 1: компактные цели дня.
    await expect(page.getByTestId('daily-quests')).toHaveAttribute('data-quests-variant', 'compact');

    // Вариант 2: «Продолжить» — главная кнопка рядом с «Новая партия».
    const foot = page.getByTestId('resume-primary-foot');
    await expect(foot).toBeVisible();
    await expect(foot.getByRole('link', { name: 'Продолжить' })).toHaveClass(/primary/);

    // «Новая партия» НЕ уничтожает сохранение без предупреждения.
    await foot.getByRole('button', { name: 'Новая партия' }).click();
    await expect(page.getByRole('alertdialog')).toContainText('Начать новую партию?');
    await page.getByRole('button', { name: 'Нет' }).click();
    await expect(page.getByTestId('resume-card')).toBeVisible();

    // Вариант закреплён на пользователя и сохраняется после ухода с query-параметров.
    await page.goto('/');
    await expect(page.getByTestId('daily-quests')).toHaveAttribute('data-quests-variant', 'compact');
    await expect(page.getByTestId('resume-primary-foot')).toBeVisible();
  });
});

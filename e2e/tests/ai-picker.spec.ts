import { expect, test } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { mockApi } from './mockApi';

/**
 * Выбор ИИ (CHE-280): «Уровень X из 5» рядом с именем, список всех соперников по клику на портрет,
 * сохранение прежнего соперника при закрытии без выбора, быстрые стрелки и совпадение выбранного ИИ с запущенным.
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

for (const size of SIZES) {
  test(`выбор ИИ по портрету и стрелкам: ${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockApi(page, { account: false });
    await page.goto('/');
    await page.addStyleTag({ content: 'nextjs-portal { pointer-events: none !important; visibility: hidden !important; }' }).catch(() => undefined);

    // На минимальной ширине видны имя и уровень «Уровень 1 из 5» без горизонтальной прокрутки.
    await expect(page.locator('.level-title')).toHaveText('Пупсик');
    await expect(page.getByTestId('ai-level-badge')).toHaveText('Уровень 1 из 5');
    await expect(page.getByRole('button', { name: 'Предыдущий уровень' })).toBeDisabled();
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);

    // Портрет открывает список всех 5 соперников, закрытие по Escape сохраняет выбор.
    await page.getByTestId('ai-portrait-btn').click();
    const modal = page.getByTestId('ai-picker-modal');
    await expect(modal).toBeVisible();
    await expect(modal.locator('[role="radio"]')).toHaveCount(5);
    await expect(page.getByTestId('ai-option-1')).toHaveAttribute('aria-checked', 'true');
    await page.keyboard.press('Escape');
    await expect(modal).toHaveCount(0);
    await expect(page.getByTestId('ai-level-badge')).toHaveText('Уровень 1 из 5');

    // Выбор крайнего уровня 5 из списка + запуск партии с тем же ИИ.
    await page.getByTestId('ai-portrait-btn').click();
    await page.getByTestId('ai-option-5').click();
    await expect(modal).toHaveCount(0);
    await expect(page.locator('.level-title')).toHaveText('Мегамозг');
    await expect(page.getByTestId('ai-level-badge')).toHaveText('Уровень 5 из 5');
    await expect(page.getByRole('button', { name: 'Следующий уровень' })).toBeDisabled();

    // Быстрая стрелка назад переводит на уровень 4, вперёд — обратно на 5.
    await page.getByRole('button', { name: 'Предыдущий уровень' }).click();
    await expect(page.getByTestId('ai-level-badge')).toHaveText('Уровень 4 из 5');
    await page.getByRole('button', { name: 'Следующий уровень' }).click();
    await expect(page.getByTestId('ai-level-badge')).toHaveText('Уровень 5 из 5');

    // Запущенная партия совпадает с выбранным соперником («Мегамозг»).
    await page.getByRole('button', { name: 'Начать партию' }).click();
    await expect(page).toHaveURL(/\/ai$/);
    await expect(page.getByText('Мегамозг').first()).toBeVisible();
  });
}

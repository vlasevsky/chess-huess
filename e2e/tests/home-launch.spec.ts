import { expect, test, type Page } from '@playwright/test';
import { play, square } from './board2d';
import { mockApi } from './mockApi';

/**
 * Главная на широком экране (CHE-277): режим, настройки и запуск — один блок, цели дня под ним, а не у доски.
 * Телефон стоя — порядок CHE-245. Сервер — mockApi.
 */
const SIZES = [[1280, 720], [1440, 900], [1920, 1080]] as const;
const box = async (page: Page, css: string) => (await page.locator(css).boundingBox())!;
const START = '.panel-foot .btn.primary';
const save = (page: Page) =>
  page.addInitScript(() => localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 2, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] })));
const mode = (page: Page, name: string) => page.getByRole('radio', { name });

for (const [width, height] of SIZES) {
  for (const account of [false, true]) {
    for (const saved of [false, true]) {
      test(`режим, настройки и запуск рядом (${width}×${height}, ${account ? 'аккаунт' : 'гость'}${saved ? ', с сохранением' : ''})`, async ({ page }) => {
        await page.setViewportSize({ width, height });
        await mockApi(page, { account });
        if (saved) await save(page);
        await page.goto('/');
        await expect(mode(page, 'Рейтинговая игра')).toBeEnabled();
        await expect(page.getByTestId('resume-card')).toHaveCount(saved ? 1 : 0);

        // Порядок режимов и ИИ по умолчанию — CHE-244.
        await expect(page.locator('.mode .t')).toHaveText(['Рейтинговая игра', 'Против ИИ', 'С другом по ссылке']);
        await expect(mode(page, 'Против ИИ')).toBeChecked();

        const at = (await box(page, START)).y;
        for (const [name, label, last] of [
          ['Рейтинговая игра', account ? 'Найти соперника' : 'Создать аккаунт', account ? '.chips' : '[data-testid=need-account]'],
          ['С другом по ссылке', 'Создать ссылку', '.chips'],
          ['Против ИИ', 'Начать партию', '.segment'],
        ] as const) {
          await mode(page, name).click();
          const start = page.getByRole('button', { name: label, exact: true });
          for (const el of [mode(page, name), page.locator(`.panel-body ${last}`), start]) await expect(el).toBeInViewport({ ratio: 1 });
          expect((await box(page, START)).y, `${name}: кнопка запуска на том же месте`).toBeCloseTo(at, 0);
          expect(await page.locator('.panel-body').evaluate((el) => el.scrollHeight - el.clientHeight), `${name}: без прокрутки`).toBeLessThanOrEqual(0);
        }
        const settings = await box(page, '.segment');
        expect(at - settings.y - settings.height, 'запуск сразу под настройками').toBeLessThanOrEqual(32);

        // Между доской и панелью пусто, цели ниже запуска и на экране.
        const quests = await box(page, '[data-testid=daily-quests]');
        const panel = await box(page, '.panel');
        expect(quests.x).toBeGreaterThanOrEqual(panel.x);
        expect(quests.y).toBeGreaterThanOrEqual(at + 48);
        await expect(page.getByTestId('daily-quests')).toBeInViewport({ ratio: 1 });
      });
    }
  }

  test(`разминка доступна сразу и не мешает запуску (${width}×${height})`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page, { account: false });
    await page.goto('/');
    await expect(square(page, 'e2')).toBeEnabled();
    await expect(page.locator('.btn.primary')).toHaveCount(1); // второго большого призыва нет
    await play(page, 'e2e4');
    await expect(page.getByTestId('free-board').getByRole('status')).toHaveText('Ход чёрных');
    await page.getByRole('button', { name: 'Начать партию' }).click();
    await expect(page).toHaveURL(/\/ai$/);
  });
}

for (const saved of [false, true]) {
  test(`ошибка ссылки видна целиком на 1280×720${saved ? ', с сохранением' : ''}`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 720 });
    await mockApi(page);
    await page.route('**/api/v1/games', (route) => route.abort());
    if (saved) await save(page);
    await page.goto('/');
    await mode(page, 'С другом по ссылке').click();
    await page.getByRole('button', { name: 'Создать ссылку' }).click();
    await expect(page.locator('.panel-body .notice')).toContainText('Не удалось создать ссылку');
    await expect(page.locator('.panel-body .notice')).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole('button', { name: 'Повторить' })).toBeInViewport({ ratio: 1 });
  });
}

test('Tab: настройки, запуск, потом цели дня', async ({ page }) => {
  await mockApi(page, { account: false });
  await page.goto('/');
  await expect(page.locator('.quests.under')).toBeVisible();
  await page.getByRole('radio', { name: 'Белые' }).focus();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: 'Начать партию' })).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('button', { name: /^Цели дня/ })).toBeFocused();
});

test('узкое окно и обратно: цели одни и на своём месте', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await mockApi(page);
  await page.goto('/');
  await expect(page.locator('.panel > .quests')).toBeVisible();
  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(page.locator('.panel-body > .quests')).toBeVisible();
  await expect(page.getByTestId('daily-quests')).toHaveCount(1);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(page.locator('.panel > .quests')).toBeVisible();
});

test.describe('телефон 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  for (const saved of [false, true]) {
    test(`порядок CHE-245 на месте${saved ? ', с сохранением' : ''}`, async ({ page }) => {
      await mockApi(page, { account: false });
      if (saved) await save(page);
      await page.goto('/');
      await expect(mode(page, 'Рейтинговая игра')).toBeEnabled();
      await expect(page.locator('.cb')).toBeHidden();
      const order = [...(saved ? ['.resume-card'] : []), '.modes', '.level-card', '.segment', '.quests', START];
      const tops = [];
      for (const css of order) {
        await expect(page.locator(css)).toBeInViewport({ ratio: 1 });
        tops.push((await box(page, css)).y);
      }
      expect(tops).toEqual([...tops].sort((a, b) => a - b));
      for (const name of ['Подарок дня', 'Задача дня', 'Инвентарь', 'Альбом монстров']) await expect(page.getByRole('button', { name })).toBeInViewport({ ratio: 1 });
    });
  }
});

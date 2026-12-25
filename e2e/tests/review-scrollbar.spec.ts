import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';
import { openReview } from './openReview';

/**
 * Разбор по ходам в узком окне с обычной полосой прокрутки (CHE-258): она забирает ширину у страницы, а в 100vw входит.
 * Playwright полосы прячет, поэтому флаг убран, а страница открыта не как мобильная: там полоса лежит поверх содержимого.
 */
test.use({ launchOptions: { ...NO_WEBGL.launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] }, reducedMotion: 'reduce', viewport: { width: 390, height: 664 } });

const SIZES = [
  { width: 320, height: 568 },
  { width: 360, height: 640 },
  { width: 390, height: 664 },
  { width: 390, height: 844 },
  { width: 414, height: 896 },
];

/** По одной ошибке у каждой стороны: 3. Фxf7+?? белых и 3… Фg5?? чёрных. */
const GAMES = {
  w: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7', 'g1f3', 'g8f6'],
  b: ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'g1f3', 'd8g5', 'f3g5', 'g8f6', 'h5f7'],
};

/** Страница не шире доступного, все клетки видны и квадратные, карточка и панель не перекрываются. */
async function expectFits(page: Page, where: string) {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    const at = `${where}, ${size.width}×${size.height}`;
    const measure = () =>
      page.evaluate(() => {
        const doc = document.documentElement;
        const box = (css: string) => document.querySelector(css)!.getBoundingClientRect();
        const cells = [...document.querySelectorAll('.cb-sq')].map((el) => el.getBoundingClientRect());
        const foot = box('.ph-foot').top;
        return {
          bar: innerWidth > doc.clientWidth,
          sideways: doc.scrollWidth - doc.clientWidth,
          boardFillsParent: Math.abs(box('.cb').width - box('.stage').width) < 0.6,
          cells: cells.filter((c) => c.left > -0.6 && c.right < doc.clientWidth + 0.6 && c.bottom < foot + 0.6 && Math.abs(c.width - c.height) < 0.1).length,
          cardAboveFoot: box('.ph-card').top >= box('.cb').bottom - 0.6 && box('.ph-card').bottom <= foot + 0.6,
        };
      });
    await expect.poll(measure, { message: at }).toEqual({ bar: true, sideways: 0, boardFillsParent: true, cells: 64, cardAboveFoot: true });
  }
}

for (const me of ['w', 'b'] as const) {
  test(`разбор по ходам с обычной полосой прокрутки: без прокрутки вбок (${me === 'w' ? 'за белых' : 'за чёрных'})`, async ({ page }) => {
    test.setTimeout(120_000);
    await openReview(page, GAMES[me], me);
    await expectFits(page, 'начало');
    await page.getByTestId('review-own-error').click();
    for (let step = 1; step <= 4; step++) {
      await expect(page.getByTestId('review-current')).toContainText(`${step} из 4`);
      await expectFits(page, `шаг ${step}`);
      if (step < 4) await page.getByTestId('review-next').click();
    }
    // Последний шаг — позиция до ошибки: ходим сами.
    await play(page, me === 'w' ? 'h5f3' : 'g8f6');
    await expect(page.getByTestId('review-variation')).toContainText('Ваш вариант');
    await expectFits(page, 'свой вариант');
  });
}

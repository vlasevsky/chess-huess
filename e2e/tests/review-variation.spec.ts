import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL, play, square } from './board2d';
import { openReview } from './openReview';

/** Свой вариант в разборе (CHE-255, docs/design/review.md). Оценки считает настоящий Stockfish, сервер не нужен. */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

/** 3. Фxf7+?? — зевок белых. */
const GAME = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7', 'g1f3', 'g8f6'];
const TEN = ['d2d4', 'd7d5', 'c2c4', 'e7e6', 'b1c3', 'g8f6', 'c1g5', 'f8e7', 'e2e3', 'e8g8'];

const variation = (page: Page) => page.getByTestId('review-variation');
const back = (page: Page) => page.getByTestId('variation-back');
const waiting = (page: Page) => page.getByTestId('variation-wait');
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/variation-${name}.png` });
};

test('вариант, шаг назад, другой ход, возврат к разбору', async ({ page }) => {
  test.setTimeout(120_000);
  await openReview(page, GAME);
  // «К моей ошибке» → последний шаг «Как надо было»: сюда и вернёмся.
  await page.getByTestId('review-own-error').click();
  for (let i = 0; i < 3; i++) await page.getByTestId('review-next').click();
  await expect(page.getByTestId('review-current')).toContainText('4 из 4');
  await expect(page.getByTestId('best-arrow')).toBeVisible();

  await play(page, 'h5f3');
  await expect(variation(page)).toContainText('Ваш вариант');
  await expect(page.getByTestId('best-arrow')).toHaveCount(0);
  await play(page, 'g8f6');
  await expect(waiting(page)).toHaveCount(0);
  await expect(variation(page).locator('img')).toHaveCount(2);
  await shot(page, 'desktop');

  await page.getByRole('button', { name: 'Предыдущий ход' }).click();
  await expect(square(page, 'g8')).toHaveAccessibleName(/чёрный конь/);
  await play(page, 'd7d6');
  await expect(variation(page)).not.toContainText('♘f6');
  await expect(variation(page)).toContainText('d6');
  await expect(page.getByLabel('Номер хода')).toHaveText('2 / 2');

  await back(page).click();
  await expect(page.getByTestId('review-current')).toContainText('4 из 4');
  await expect(square(page, 'h5')).toHaveAccessibleName(/белый ферзь/);
  await expect(page.getByTestId('best-arrow')).toBeVisible();
});

test('за чёрных: вариант с шага «Чем накажут», возврат на тот же шаг с той же стрелкой', async ({ page }) => {
  test.setTimeout(120_000);
  await openReview(page, ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'g1f3', 'd8g5', 'f3g5', 'g8f6', 'h5f7'], 'b');
  await page.getByTestId('review-own-error').click();
  const card = page.getByTestId('review-current');
  while (!(await card.innerText()).includes('Чем накажут')) await page.getByTestId('review-next').click();
  const before = await card.innerText();
  await expect(page.getByTestId('reply-arrow')).toHaveCount(1);
  for (const uci of ['h5g5', 'g8f6', 'g5g7']) await play(page, uci);
  await expect(variation(page).locator('img')).toHaveCount(3, { timeout: 15_000 });
  await expect(page.getByTestId('reply-arrow')).toHaveCount(0);
  await back(page).click();
  await expect(card).toContainText('Чем накажут');
  expect(await card.innerText()).toBe(before);
  await expect(page.getByTestId('reply-arrow')).toHaveCount(1);
});

test('десять ходов с начальной позиции: оценка быстрее 2 секунд, точность партии та же', async ({ page }) => {
  test.setTimeout(120_000);
  await openReview(page, GAME);
  await page.getByRole('tab', { name: 'Сводка' }).click();
  const totals = async () => [await page.getByTestId('review-w').innerText(), await page.getByTestId('review-b').innerText(), await page.locator('.cats').innerText()];
  const before = await totals();
  await page.getByTestId('review-start').click();
  for (const uci of TEN) {
    await play(page, uci);
    await expect(waiting(page)).toHaveCount(0, { timeout: 2_000 });
    await expect(page.getByTestId('eval-bar')).not.toHaveAttribute('aria-valuetext', 'Считаем…');
  }
  await expect(page.getByLabel('Номер хода')).toHaveText('10 / 10');
  await expect(variation(page).locator('img')).toHaveCount(10);
  await shot(page, 'ten');
  await back(page).click();
  await expect(page.getByTestId('review-current')).toContainText('Начальная позиция');
  await page.getByRole('tab', { name: 'Сводка' }).click();
  expect(await totals()).toEqual(before);
});

test('быстрые ходы подряд: значок получает каждый', async ({ page }) => {
  test.setTimeout(120_000);
  await openReview(page, GAME);
  for (const uci of TEN) await play(page, uci);
  await expect(variation(page).locator('img')).toHaveCount(10, { timeout: 15_000 });
  await expect(waiting(page)).toHaveCount(0);
});

for (const [width, height] of [[390, 664], [320, 460]] as const) {
  test(`телефон ${width}×${height}: доска, ходы и «Вернуться к разбору» без прокрутки`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await openReview(page, GAME);
    const board = await page.locator('.cb').boundingBox();
    // Первый ход — перетаскиванием пальцем вверх: страница при этом не прокручивается.
    const cdp = await context.newCDPSession(page);
    const at = async (sq: string) => {
      const r = (await square(page, sq).boundingBox())!;
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    };
    const [from, to] = [await at('d2'), await at('d4')];
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [from] });
    for (let i = 1; i <= 6; i++)
      await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from.x, y: from.y + ((to.y - from.y) * i) / 6 }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await expect(square(page, 'd4')).toHaveAccessibleName(/белая пешка/);
    expect(await page.evaluate(() => scrollY)).toBe(0);
    for (const uci of TEN.slice(1)) {
      await square(page, uci.slice(0, 2)).tap();
      await square(page, uci.slice(2, 4)).tap();
      await expect(square(page, uci.slice(2, 4))).toHaveAccessibleName(/, (белый|белая|чёрный|чёрная) /);
    }
    await expect(waiting(page)).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByTestId('review-eval')).toBeVisible();
    await shot(page, `${width}x${height}`);

    expect(await page.locator('.cb').boundingBox(), 'доска не прыгает').toEqual(board);
    await expect(page.locator('.cb')).toBeInViewport({ ratio: 1 });
    await expect(variation(page)).toBeInViewport({ ratio: 1 });
    await expect(variation(page).locator('[aria-current]')).toBeInViewport({ ratio: 1 });
    await expect(back(page)).toBeInViewport({ ratio: 1 });
    expect(await back(page).evaluate((el) => el.scrollWidth <= el.clientWidth + 1), 'надпись не обрезана').toBe(true);
    await back(page).tap();
    await expect(page.getByTestId('review-current')).toContainText('Начальная позиция');
    await context.close();
  });
}

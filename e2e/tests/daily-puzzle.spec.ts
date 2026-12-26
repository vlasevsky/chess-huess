import { expect, test, type Browser, type Page } from '@playwright/test';
import { mockApi } from './mockApi';

/**
 * Задача дня на телефоне (CHE-257): ответ на ход, подсказка и кнопки видны вместе с доской.
 * Дата закреплена, поэтому задача всегда одна: лёгкая 2027-01-01 — `li-0S41n`, мат в один ход Фd3xh7.
 */
const DAY = '2027-01-01';
const SIZES = [
  { width: 390, height: 844 },
  { width: 390, height: 664 },
  { width: 320, height: 460 },
];

async function openPuzzle(browser: Browser, baseURL: string | undefined, viewport: { width: number; height: number }) {
  const context = await browser.newContext({ baseURL, viewport, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await mockApi(page, {});
  await page.clock.setFixedTime(new Date(`${DAY}T12:00:00`));
  // Значок Next.js в dev-сборке лежит поверх кнопок внизу экрана.
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' }))));
  await page.addInitScript((date) => {
    if (localStorage.getItem('chess.dailyTasks')) return;
    localStorage.setItem('chess.dailyTasks', JSON.stringify({ state: { date, chosenDifficulty: 'easy', solved: false, hintUsed: false }, version: 1 }));
    localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance: 100 }, version: 0 }));
  }, DAY);
  await page.goto('/tasks');
  await expect(page.getByTestId('puzzle-hint-btn')).toBeVisible();
  return page;
}

const tap = (page: Page, sq: string) => page.locator(`.cb-sq[data-square="${sq}"]`).tap();
const balance = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('chess.brains.v1')!).state.balance as number);

/** Шапка, доска, цель, ответ и кнопки: целиком на экране, сверху вниз, без наложений и без прокрутки. Возвращает место доски. */
async function expectTogether(page: Page, height: number) {
  const boxes = await page.evaluate(async () => {
    for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
    const css = ['.ph-head', '.cb', '.ph-puzzle .puzzle-goal', '.ph-puzzle .puzzle-feedback', '.ph-puzzle-bar'];
    return css.map((name) => {
      const el = document.querySelector(name)!;
      const { top, bottom, left, right } = el.getBoundingClientRect();
      return { name, top, bottom, left, right, clipped: el.matches('.puzzle-feedback, .puzzle-goal') && el.scrollHeight > el.clientHeight + 1 };
    });
  });
  let edge = 0;
  for (const b of boxes) {
    expect(b.top, `${b.name} не наезжает на то, что выше`).toBeGreaterThanOrEqual(edge - 0.6);
    expect(b.clipped, `${b.name}: текст помещается`).toBe(false);
    edge = b.bottom;
  }
  expect(edge, 'всё помещается по высоте').toBeLessThanOrEqual(height + 0.6);
  expect(await page.evaluate(() => scrollY)).toBe(0);
  const { left, right, top, bottom } = boxes[1]!;
  return { left, right, top, bottom };
}

for (const { width, height } of SIZES) {
  test(`неверный ход, подсказка и решение видны рядом с доской (${width}×${height})`, async ({ browser, baseURL }) => {
    const page = await openPuzzle(browser, baseURL, { width, height });
    const feedback = page.getByTestId('puzzle-feedback');
    const hint = page.getByTestId('puzzle-hint-btn');
    const others = page.getByRole('button', { name: 'Другие задачи' });
    await expect(page.locator('.ph-puzzle')).toContainText('Поставьте мат за белых');
    const board = await expectTogether(page, height);
    if (height > 460) expect(board.right - board.left).toBeCloseTo(width, 0);

    // Допустимый, но неверный ход: фигура остаётся на месте.
    await tap(page, 'd3');
    await tap(page, 'e3');
    await expect(feedback).toHaveText('Не тот ход — попробуй найти сильнее!');
    await expect(page.locator('[data-square=d3]')).toHaveAccessibleName(/белый ферзь/);
    expect(await expectTogether(page, height)).toEqual(board);

    // Подсказка одна: второе нажатие ничего не меняет, тратить её заново нельзя и после перезагрузки.
    await hint.tap();
    await expect(feedback).toHaveText('Подсказка: походите фигурой с клетки D3.');
    await expect(page.locator('[data-square=d3]')).toHaveAttribute('aria-pressed', 'true');
    expect(await expectTogether(page, height)).toEqual(board);
    await expect(hint).toBeDisabled();
    await hint.tap({ force: true });
    await expect(feedback).toHaveText('Подсказка: походите фигурой с клетки D3.');
    await page.reload();
    await expect(hint).toBeDisabled();
    await expect(page.getByText(/ход(а|ов)? до|в \d+ ход/)).toHaveCount(0);

    // Остальное — ниже: до него можно долистать, кнопки его не закрывают.
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    const [more, bar] = await Promise.all(['.ph-puzzle-more', '.ph-puzzle-bar'].map((css) => page.locator(css).boundingBox()));
    expect(more!.y + more!.height).toBeLessThanOrEqual(bar!.y + 0.6);
    await page.evaluate(() => scrollTo(0, 0));

    // Решение: награда названа и начислена один раз.
    await tap(page, 'd3');
    await tap(page, 'h7');
    await expect(feedback).toContainText('Мат!');
    await expect(feedback).toContainText('Начислено: +5 мозгов');
    await expect(page.locator('main').getByText('+5 мозгов')).toHaveCount(1);
    expect(await expectTogether(page, height)).toEqual(board);
    expect(await balance(page)).toBe(105);
    await page.reload();
    await expect(feedback).toContainText('Начислено: +5 мозгов');
    expect(await balance(page)).toBe(105);

    await others.tap();
    await expect(page.getByTestId('daily-tasks-modal')).toBeVisible();
    await page.getByRole('button', { name: 'Закрыть' }).tap();
    await page.getByRole('button', { name: 'Назад' }).tap();
    await expect(page).toHaveURL(/\/$/);
    await page.context().close();
  });
}

test('боком ответ на ход и подсказка остаются на экране (844×390)', async ({ browser, baseURL }) => {
  const page = await openPuzzle(browser, baseURL, { width: 844, height: 390 });
  await tap(page, 'd3');
  await tap(page, 'e3');
  await expect(page.getByTestId('puzzle-feedback')).toBeInViewport({ ratio: 1 });
  await page.getByTestId('puzzle-hint-btn').tap();
  await expect(page.getByTestId('puzzle-feedback')).toContainText('клетки D3');
  await expect(page.getByTestId('puzzle-feedback')).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.cb')).toBeInViewport({ ratio: 1 });
  await page.context().close();
});

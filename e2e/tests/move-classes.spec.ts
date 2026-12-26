import { expect, test, type Browser, type Page } from '@playwright/test';
import { mockApi } from './mockApi';
import { openReview } from './openReview';

/** Классы хода (CHE-249): на компьютере и телефоне одно название, один значок и один цвет. */
const WIDE = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const LABEL = {
  brilliant: 'Блестящий',
  great: 'Великолепный',
  best: 'Лучший',
  excellent: 'Отличный',
  good: 'Хороший',
  book: 'Книжный',
  inaccuracy: 'Неточность',
  mistake: 'Ошибка',
  miss: 'Промах',
  blunder: 'Зевок',
  forced: 'Вынужденный',
};
type Cls = keyof typeof LABEL;

async function open(browser: Browser, baseURL: string | undefined, size: typeof WIDE) {
  const context = await browser.newContext({ baseURL, viewport: size });
  const page = await context.newPage();
  await mockApi(page);
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' }))));
  return page;
}

async function openGame(browser: Browser, baseURL: string | undefined, size: typeof WIDE, moves: string[], checked?: Cls) {
  const page = await open(browser, baseURL, size);
  await page.addInitScript(
    ([game, check]) => {
      localStorage.setItem('chess.ai', game!);
      if (check) localStorage.setItem('chess.check.classes.w', check);
    },
    [JSON.stringify({ v: 1, id: 'classes', level: 1, colorChoice: 'w', me: 'w', moves }), checked ? JSON.stringify({ v: 1, ply: 0, cls: checked }) : ''],
  );
  await page.goto('/ai');
  return page;
}

const verdict = (page: Page) => page.getByTestId('move-check-verdict');
const src = (page: Page, css: string) => page.locator(css).first().getAttribute('src');

/** Что видит и слышит игрок о проверенном ходе. */
async function seen(page: Page, square: string) {
  await expect(verdict(page)).toBeVisible({ timeout: 30_000 });
  await expect(page.locator(`[data-mark-square=${square}]`)).toBeVisible();
  return {
    text: (await verdict(page).innerText()).split(/·|:/).pop()!.trim(),
    icon: await src(page, '[data-testid=move-check-verdict] img'),
    boardIcon: await src(page, `[data-mark-square=${square}] img`),
    boardText: await page.locator(`[data-mark-square=${square}] .rate-badge`).getAttribute('title'),
    color: await page.locator(`[data-mark-square=${square}]`).evaluate((el) => getComputedStyle(el).getPropertyValue('--rate')),
  };
}

test('все 11 классов в партии: компьютер и телефон показывают одно и то же', async ({ browser, baseURL }) => {
  test.setTimeout(240_000); // 22 запуска партии: на медленном раннере CI это дольше двух минут
  const colors = new Set<string>();
  for (const [cls, label] of Object.entries(LABEL) as [Cls, string][]) {
    const got = [];
    for (const size of [WIDE, PHONE]) {
      const page = await openGame(browser, baseURL, size, ['e2e4', 'g8f6'], cls);
      got.push(await seen(page, 'e4'));
      await page.context().close();
    }
    const icon = `/assets/badges/${cls}.png?v=2`;
    expect(got[0], cls).toEqual({ text: label, icon, boardIcon: icon, boardText: label, color: expect.stringMatching(/^#/) });
    expect(got[1], cls).toEqual(got[0]);
    colors.add(got[0]!.color);
  }
  expect(colors.size, 'у каждого класса свой цвет').toBe(11);
});

for (const [name, moves, square, cls] of [
  ['1. e4 Кf6', ['e2e4', 'g8f6'], 'e4', 'best'],
  ['неточность 2. Фh5', ['e2e4', 'e7e5', 'd1h5', 'b8c6'], 'h5', 'inaccuracy'],
] as const) {
  test(`${name}: проверка движком одинакова на обоих экранах и после смены размера`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    for (const [size, other] of [[WIDE, PHONE], [PHONE, WIDE]] as const) {
      const page = await openGame(browser, baseURL, size, [...moves]);
      await page.getByRole('button', { name: /^Проверить/ }).click();
      const first = await seen(page, square);
      expect(first).toMatchObject({ text: LABEL[cls], boardText: LABEL[cls], icon: `/assets/badges/${cls}.png?v=2` });
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/move-class-${cls}-${size.width}.png`, animations: 'disabled' });
      await page.setViewportSize(other);
      await expect(page.locator('.ph-bar')).toBeVisible({ visible: other === PHONE });
      expect(await seen(page, square)).toEqual(first);
      await page.context().close();
    }
  });
}

test('разбор: карточка каждого хода одинакова на компьютере и телефоне', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const runs: unknown[][] = [];
  for (const size of [WIDE, PHONE]) {
    const page = await open(browser, baseURL, size);
    await openReview(page, ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'g1f3', 'g8f6', 'h5e5', 'c6e5']);
    const word = page.locator('[data-testid=review-current] .word');
    const cards = [];
    for (let i = 0; i < 20 && (await page.getByTestId('review-next').innerText()) !== 'Завершить разбор'; i++) {
      await page.getByTestId('review-next').click();
      if ((await word.count()) === 0) continue; // шаг своей ошибки без оценки
      const cls = (await word.getAttribute('data-class')) as Cls;
      await expect(word).toHaveText(LABEL[cls]);
      expect(await src(page, '[data-testid=review-current] .rmark img')).toBe(`/assets/badges/${cls}.png?v=2`);
      cards.push({ cls, color: await word.evaluate((el) => getComputedStyle(el).color) });
      if (process.env.E2E_SHOTS && cls === 'inaccuracy') await page.screenshot({ path: `screenshots/move-class-review-${size.width}.png`, animations: 'disabled' });
    }
    runs.push(cards);
    await page.context().close();
  }
  expect(runs[0]!.length).toBeGreaterThanOrEqual(8);
  expect(runs[1]).toEqual(runs[0]);
});

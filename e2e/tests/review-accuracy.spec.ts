import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL, resign } from './board2d';
import { game, GAME_ID, mockApi } from './mockApi';

/**
 * Точность, когда считать её не по чему (CHE-250): вместо «0%» — «—» и причина. Партия против ИИ подложена
 * сохранением и заканчивается сдачей, классы ходов считает настоящий Stockfish. Сервер не нужен.
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

const NONE = '—Все ходы книжные';
const PERCENT = /^\d+%$/;
/** me — чей ход в конце; w и b — что видно у белых и у чёрных. */
const GAMES = [
  { name: 'book', title: 'все ходы книжные', me: 'w', moves: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], w: NONE, b: NONE },
  { name: 'book-short', title: 'короткая книжная партия за чёрных', me: 'b', moves: ['e2e4', 'e7e5', 'g1f3'], w: NONE, b: NONE },
  { name: 'white-book', title: 'книжные только у белых', me: 'w', moves: ['e2e4', 'e7e5', 'g1f3', 'a7a5'], w: NONE, b: PERCENT },
  { name: 'black-book', title: 'книжные только у чёрных', me: 'b', moves: ['e2e4', 'e7e5', 'd1h5'], w: PERCENT, b: NONE },
] as const;
const SIZES = [
  { width: 1440, height: 900 },
  { width: 1280, height: 720 },
  { width: 390, height: 844 },
  { width: 320, height: 460 },
];

const hideDevBadge = (page: Page) =>
  page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' }))));
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/accuracy-${name}-${page.viewportSize()!.width}.png`, animations: 'disabled' });
};

/** Причина видна целиком и не уезжает за край экрана. */
async function expectFits(page: Page, css: string) {
  const bad = await page.locator(css).evaluateAll((els) =>
    els.filter((el) => el.scrollWidth > el.clientWidth + 1 || el.getBoundingClientRect().left < 0 || el.getBoundingClientRect().right > innerWidth).map((el) => el.textContent),
  );
  expect(bad).toEqual([]);
}

for (const size of SIZES) {
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });
    const phone = size.width < 600;

    for (const g of GAMES) {
      test(g.title, async ({ page }) => {
        test.setTimeout(90_000);
        await hideDevBadge(page);
        await page.addInitScript((save) => localStorage.setItem('chess.ai', save), JSON.stringify({ v: 1, level: 1, colorChoice: g.me, me: g.me, moves: g.moves }));
        await page.goto('/ai');
        if (phone) await page.locator('.ph-bar').getByRole('button', { name: 'Ещё' }).click();
        await resign(page);

        if (phone) {
          await page.getByRole('button', { name: 'Итоги и разбор' }).click();
          await expect(page.locator('.ph-end .skel')).toHaveCount(0, { timeout: 60_000 });
          for (const c of ['w', 'b'] as const) {
            const none = g[c] === NONE;
            await expect(page.getByTestId(`end-accuracy-${c}`)).toHaveText(none ? '—' : PERCENT);
            await expect(page.getByTestId(`end-accuracy-why-${c}`)).toHaveText(none ? ['Все ходы книжные'] : []);
          }
          await expectFits(page, '.end-why');
          await shot(page, `end-${g.name}`);
        }

        await page.getByRole('button', { name: 'Разобрать партию' }).click();
        await expect(page.locator('.cats')).toBeVisible({ timeout: 60_000 });
        for (const c of ['w', 'b'] as const) {
          const side = page.getByTestId(`review-${c}`);
          const none = g[c] === NONE;
          await expect(side.locator('.acc')).toHaveText(none ? '—' : PERCENT);
          await expect(side.locator('.acc-lbl')).toHaveText(none ? ['Все ходы книжные'] : []);
        }
        await expectFits(page, '.rv-pl .acc-lbl');
        await shot(page, `review-${g.name}`);
      });
    }
  });
}

for (const [winner, moves] of [['белых', ['e2e4', 'e7e5', 'g1f3']], ['чёрных', ['e2e4', 'e7e5', 'g1f3', 'b8c6']]] as const) {
  test(`карточка итогов: у ${winner} одни книжные ходы — точности нет`, async ({ page }) => {
    test.setTimeout(90_000);
    await hideDevBadge(page);
    // Соперник сдался: партия с другом, у меня — победитель. Сервер подменён.
    await mockApi(page, { kind: 'finished' });
    const base = game('finished');
    const mine = winner === 'белых' ? base : { ...base, result: '0-1', whiteId: base.blackId, blackId: base.whiteId, white: base.black, black: base.white };
    const san: Record<string, string> = { e2e4: 'e4', e7e5: 'e5', g1f3: 'Nf3', b8c6: 'Nc6' };
    await page.route(`**/api/v1/games/${GAME_ID}`, (route) =>
      route.fulfill({
        json: { game: mine, moves: moves.map((uci, i) => ({ gameId: GAME_ID, ply: i + 1, uci, san: san[uci], fenAfter: '', clockMs: 500_000, createdAt: '' })) },
      }),
    );
    await page.goto(`/play/${GAME_ID}`);
    await page.getByRole('button', { name: 'Разобрать партию' }).click();
    await expect(page.locator('.cats')).toBeVisible({ timeout: 60_000 });
    await page.getByTestId('review-start').click();
    await page.getByRole('button', { name: 'Поделиться карточкой' }).click();
    const card = page.getByTestId('share-card');
    await expect(card).toContainText('Победа!');
    await expect(card).toContainText('Ходов2');
    await expect(card).not.toContainText('Точность');
    await expect(card).not.toContainText('%');
    await expect(page.getByTestId('share-png')).toBeVisible({ timeout: 15_000 });
    await shot(page, `card-${winner === 'белых' ? 'white' : 'black'}`);
  });
}

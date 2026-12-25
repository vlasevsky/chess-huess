import { expect, test, type Browser } from '@playwright/test';
import { NO_WEBGL, square } from './board2d';

/** Координаты на доске (CHE-259): контраст ≥ 4,5:1 на всех досках, компактный размер, настройка скрытия. */
test.use(NO_WEBGL);

const SKINS = ['cyan', 'classic', 'magic', 'factory', 'stickers'] as const;
/** Последний ход и выбранная ладья стоят на крайних клетках с координатами. */
const GAMES = {
  w: { moves: ['a2a4', 'a7a6'], last: ['a7', 'a6'], pick: 'a1', files: 'abcdefgh' },
  b: { moves: ['e2e4', 'h7h5', 'h2h3'], last: ['h2', 'h3'], pick: 'h8', files: 'hgfedcba' },
} as const;

async function open(browser: Browser, baseURL: string | undefined, width: number, me: 'w' | 'b', skin: string, showCoords = true) {
  const phone = width < 600;
  const context = await browser.newContext({ baseURL, viewport: { width, height: phone ? 664 : 900 }, hasTouch: phone, isMobile: phone, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await page.addInitScript(
    ([board, color, moves, coords]) => {
      const state = { board, pieces: 'fluffy', background: 'light', ownedBoards: ['cyan', board], ownedPieces: ['fluffy'], ownedBackgrounds: ['light'] };
      localStorage.setItem('chess.inventory', JSON.stringify({ state, version: 3 }));
      localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: color, me: color, moves }));
      localStorage.setItem('chess.settings', JSON.stringify({ state: { showCoords: coords }, version: 7 }));
    },
    [skin, me, [...GAMES[me].moves], showCoords] as const,
  );
  await page.goto('/ai');
  await expect(page.locator('html')).toHaveAttribute('data-board-skin', skin);
  await expect(square(page, GAMES[me].pick)).toBeEnabled();
  return page;
}

for (const width of [320, 390, 1440]) {
  for (const me of ['w', 'b'] as const) {
    test(`координаты читаются на всех досках: ${width}px, ${me === 'w' ? 'белыми' : 'чёрными'}`, async ({ browser, baseURL }) => {
      for (const skin of SKINS) {
        const { last, pick, files } = GAMES[me];
        const page = await open(browser, baseURL, width, me, skin);
        await square(page, pick).click();
        await expect(square(page, pick)).toHaveAttribute('aria-pressed', 'true');
        for (const sq of last) await expect(square(page, sq)).toHaveClass(/\blast\b/);
        await expect(page.locator('.cb-c-rank')).toHaveCount(8);
        expect((await page.locator('.cb-c-file').allInnerTexts()).join('')).toBe(files);

        const coords = await page.locator('.cb-c-rank, .cb-c-file').evaluateAll((els) => {
          const ctx = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d')!;
          /** Непрозрачный цвет стопки слоёв, снизу вверх. */
          const flat = (...layers: string[]) => {
            ctx.clearRect(0, 0, 1, 1);
            for (const l of layers) {
              ctx.fillStyle = l;
              ctx.fillRect(0, 0, 1, 1);
            }
            return [...ctx.getImageData(0, 0, 1, 1).data];
          };
          const lum = (c: number[]) => {
            const [r, g, b] = c.map((v) => (v / 255 <= 0.03928 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4));
            return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
          };
          return els.map((el) => {
            const sq = el.parentElement!;
            const css = getComputedStyle(el);
            const bg = flat(getComputedStyle(sq).backgroundColor, getComputedStyle(sq, '::before').backgroundColor, css.backgroundColor);
            const [hi, lo] = [lum(flat(css.color)), lum(bg)].sort((a, b) => b - a);
            const [a, b] = [el.getBoundingClientRect(), sq.getBoundingClientRect()];
            return {
              name: `${sq.dataset.square} «${el.textContent}»`,
              opaque: bg[3] === 255,
              contrast: (hi! + 0.05) / (lo! + 0.05),
              size: parseFloat(css.fontSize),
              inside: a.left >= b.left && a.right <= b.right && a.top >= b.top && a.bottom <= b.bottom,
            };
          });
        });
        for (const c of coords) {
          expect(c.opaque, `${skin}, ${c.name}: фон под буквой известен`).toBe(true);
          expect(c.contrast, `${skin}, ${c.name}: контраст`).toBeGreaterThanOrEqual(4.5);
          expect(c.inside, `${skin}, ${c.name}: внутри клетки`).toBe(true);
          if (width < 600) {
            expect(c.size).toBeGreaterThanOrEqual(10);
            expect(c.size).toBeLessThanOrEqual(11);
          }
        }
        await page.context().close();
      }
    });
  }
}

test('настройка «Координаты на доске» скрывает буквы на базовой и купленной доске', async ({ browser, baseURL }) => {
  for (const skin of ['cyan', 'factory']) {
    const page = await open(browser, baseURL, 390, 'w', skin, false);
    await expect(page.locator('.cb-sq')).toHaveCount(64);
    await expect(page.locator('.cb-c-rank, .cb-c-file')).toHaveCount(0);
    await page.context().close();
  }
});

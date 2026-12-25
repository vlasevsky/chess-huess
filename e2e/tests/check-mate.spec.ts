import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_WEBGL, play, square } from './board2d';

/**
 * Король и последний ход при шахе и мате (CHE-284): угол, край и центр, за оба цвета, на всех досках и наборах фигур;
 * отметка видна без движения и без цвета, при пате её нет. Сервер не нужен. `E2E_SHOTS=1` — скриншоты.
 */
test.use(NO_WEBGL);

const POSITIONS = [
  { kind: 'check', where: 'в центре', color: 'b', king: 'e6', moves: 'g2g3 h7h6 h2h3 b7b5 f2f4 e7e5 e1f2 e8e7 h3h4 e7e6 f4f5' },
  { kind: 'check', where: 'в центре', color: 'w', king: 'e3', moves: 'd2d3 a7a5 e1d2 g8f6 d2e3 b7b5 g1f3 a8a6 g2g3 a6e6' },
  { kind: 'check', where: 'в углу', color: 'b', king: 'h8', moves: 'g2g4 g8h6 d2d3 b7b6 f2f4 e7e5 b2b4 f7f5 c1a3 h8g8 a3b2 e8e7 b2c1 g7g5 c2c4 c7c6 d1a4 e5f4 c1a3 c8b7 g4f5 e7f6 a4a6 f6f7 e1d1 g8g7 a6b7 d8c7 b7b6 c7d8 e2e4 b8a6 b6c6 f7g8 b1c3 d8c8 h2h3 c8b7 c6b6 b7b8 d1e1 g8h8 b6d6 f4f3 d6e6 b8c8 h3h4 c8b7 a1c1 a8c8 h1h2 b7c6 c1d1 c6a8 e6g8' },
  { kind: 'check', where: 'в углу', color: 'w', king: 'a1', moves: 'b1c3 b7b5 g2g4 c8b7 b2b3 b8a6 c3b5 b7h1 d2d3 h1b7 c1h6 e7e5 c2c4 a6b8 h2h3 b7f3 c4c5 g7g6 e2e4 f7f6 h6c1 f3d1 b5d4 d8c8 f1e2 d7d5 e1d2 b8a6 a2a4 g8h6 d4e6 c7c6 a1b1 e8f7 e6d4 h6g4 c1a3 f7e8 d4c6 d1b3 b1c1 g6g5 d2c3 c8b7 e2f3 b7f7 c3b2 g4f2 f3g2 f7e7 e4d5 h7h5 g1f3 a6c5 b2a1 b3d5 c6b4 h8h6 b4d5 h6h8 f3e5 c5b3' },
  { kind: 'check', where: 'у края', color: 'b', king: 'e8', moves: 'e2e4 f7f6 d1h5' },
  { kind: 'check', where: 'у края', color: 'w', king: 'e1', moves: 'd2d3 c7c6 g2g4 d8a5' },
  { kind: 'mate', where: 'в центре', color: 'b', king: 'd6', moves: 'd2d4 c7c5 c1g5 f7f5 g5e3 d7d5 a2a4 e8d7 b1a3 d8c7 a1c1 f5f4 c2c4 b7b5 d1c2 d7d6 c2e4 c7a5 e1d1 a5c7 e4d5' },
  { kind: 'mate', where: 'в центре', color: 'w', king: 'f4', moves: 'd2d3 a7a5 e1d2 g8f6 d2e3 b7b5 g1f3 a8a6 g2g3 a6e6 e3f4 c8b7 h1g1 f6g4 b1c3 g4h6 h2h4 e6d6 c1e3 d6b6 f3e5 c7c5 h4h5 f7f6 e5g4 c5c4 c3b5 d7d6 g4h2 e7e5' },
  { kind: 'mate', where: 'в углу', color: 'b', king: 'h8', moves: 'b1c3 e7e6 c3b1 f8c5 b1a3 g8f6 c2c4 d7d5 b2b4 b8a6 g2g3 e8g8 a1b1 f6d7 d1a4 b7b5 h2h3 d8h4 a4a6 h4g4 e2e3 g4f5 a3c2 a8b8 g3g4 c7c6 a2a4 g7g5 a6b7 h7h5 b7a7 f5f4 c1b2 d5c4 h3h4 h5g4 b2a1 c8a6 a4a5 f4e4 b1c1 e4d3 c1b1 d7f6 a7f7 g8h8 a1f6' },
  { kind: 'mate', where: 'в углу', color: 'w', king: 'h1', moves: 'g1f3 h7h5 g2g4 g7g6 a2a4 b7b6 e2e3 h8h7 b2b4 g6g5 f3e5 b8a6 d2d4 e7e6 e3e4 a6b4 c2c3 h7h8 f1a6 b4d5 a6b7 f7f6 h2h4 g5h4 e5f3 a8b8 c1f4 e8f7 e1g1 d5e7 f4g5 e7c6 a4a5 h4h3 b7a8 d8e8 d1d3 h3h2 g1h1 f6g5 g4h5 g5g4 f1g1 c6e5 d3b5 g4f3 h5h6 e8d8 g1g8 f7e8 a8c6 d7c6 d4d5 e8f7 a1a2 d8g5 g8h8 g5g2' },
  { kind: 'mate', where: 'у края', color: 'b', king: 'e8', moves: 'e2e4 f7f6 b2b4 g7g5 d1h5' },
  { kind: 'mate', where: 'у края', color: 'w', king: 'e1', moves: 'f2f3 g8h6 f3f4 e7e5 g2g4 d8h4' },
] as const;
/** Самый короткий пат: 10. Фe6. */
const STALEMATE = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6';
/** Доска и набор: базовые и купленные, тёмная клетка у всех разная. */
const SKINS = [['cyan', 'fluffy'], ['classic', 'dragons'], ['magic', 'aliens'], ['factory', 'workers'], ['stickers', 'album']] as const;
const SIZES = [{ width: 1440, height: 900 }, { width: 390, height: 664 }, { width: 320, height: 568 }];

type Options = { size?: (typeof SIZES)[number]; skin?: readonly [string, string]; motion?: 'reduce' | 'no-preference'; forced?: boolean };

/** Партия против ИИ из сохранения, ход за `me`. */
async function open(browser: Browser, baseURL: string | undefined, me: 'w' | 'b', moves: string[], { size = SIZES[0]!, skin = SKINS[0], motion = 'reduce', forced }: Options = {}) {
  const phone = size.width < 600;
  const context = await browser.newContext({ baseURL, viewport: size, hasTouch: phone, isMobile: phone, reducedMotion: motion, forcedColors: forced ? 'active' : 'none' });
  const page = await context.newPage();
  await page.addInitScript(
    ([[board, pieces], color, saved]) => {
      const state = { board, pieces, background: 'light', ownedBoards: ['cyan', board], ownedPieces: ['fluffy', pieces], ownedBackgrounds: ['light'] };
      localStorage.setItem('chess.inventory', JSON.stringify({ state, version: 3 }));
      localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: color, me: color, moves: saved }));
    },
    [skin, me, moves] as const,
  );
  await page.goto('/ai');
  return page;
}

/** Шах — на моём ходу, мат ставим последним ходом сами: законченную партию сохранение не хранит. */
async function openPosition(browser: Browser, baseURL: string | undefined, p: (typeof POSITIONS)[number], options: Options = {}) {
  const moves = p.moves.split(' ');
  const last = moves.at(-1)!;
  const me = p.kind === 'check' ? p.color : p.color === 'w' ? 'b' : 'w';
  const page = await open(browser, baseURL, me, p.kind === 'check' ? moves : moves.slice(0, -1), options);
  if (p.kind === 'mate') await play(page, last);
  await expect(square(page, p.king)).toHaveClass(p.kind === 'mate' ? /\bcheck mate\b/ : /\bcheck\b/);
  // «Без движения» — это переходы в 1 мс: ждём их конца, чтобы мерить итоговый вид.
  await page.waitForTimeout(150);
  return { page, last: [last.slice(0, 2), last.slice(2, 4)] };
}

/** Король внутри своей клетки, значок не под цифрой и буквой, поверх доски ничего нет. */
async function measure(page: Page, king: string) {
  return page.evaluate((sq) => {
    const cell = document.querySelector(`[data-square="${sq}"]`)!;
    const c = cell.getBoundingClientRect();
    const near = (r: DOMRect) => Math.abs(r.x + r.width / 2 - c.x - c.width / 2) < c.width / 2 && Math.abs(r.y + r.height / 2 - c.y - c.height / 2) < c.height / 2;
    const body = [...document.querySelectorAll('.cb-piece[data-piece$="k"] .mp-body')].map((e) => e.getBoundingClientRect()).find(near);
    const badge = cell.querySelector('.cb-alert svg')!.getBoundingClientRect();
    const hit = (r: DOMRect) => r.left < badge.right && r.right > badge.left && r.top < badge.bottom && r.bottom > badge.top;
    const board = document.querySelector('.cb')!.getBoundingClientRect();
    const over = [...document.querySelectorAll('.board-dim, .result, .ph-strip')].map((e) => e.getBoundingClientRect());
    return {
      out: body ? Math.max(c.left - body.left, body.right - c.right, c.top - body.top, body.bottom - c.bottom) / c.width : 1,
      coordHidden: [...cell.querySelectorAll('.cb-c-rank, .cb-c-file')].some((e) => hit(e.getBoundingClientRect())),
      covered: over.some((r) => r.left < board.right - 1 && r.right > board.left + 1 && r.top < board.bottom - 1 && r.bottom > board.top + 1),
      badge: badge.width,
    };
  }, king);
}

for (const size of SIZES) {
  for (const p of POSITIONS) {
    test(`${p.kind === 'mate' ? 'мат' : 'шах'} ${p.where}, ${p.color === 'w' ? 'белый' : 'чёрный'} король, ${size.width}px: король и последний ход видны`, async ({ browser, baseURL }) => {
      test.setTimeout(120_000);
      // Самый узкий экран: базовая доска и одна купленная, остальные те же, что на 390px.
      for (const skin of size.width === 320 ? SKINS.slice(0, 2) : SKINS) {
        const { page, last } = await openPosition(browser, baseURL, p, { size, skin });
        await expect(square(page, p.king)).toHaveAccessibleName(`${p.king}, ${p.color === 'w' ? 'белый' : 'чёрный'} король, ${p.kind === 'mate' ? 'мат' : 'шах'}`);
        await expect(page.locator('.cb-alert')).toHaveCount(1);
        await expect(page.locator('.cb-sq.last')).toHaveCount(2);
        for (const sq of last) await expect(square(page, sq)).toHaveClass(/\blast\b/);
        // Без цвета: шах — круг, мат — квадрат.
        await expect(page.locator('.cb-alert svg').locator(p.kind === 'mate' ? 'rect' : 'circle')).toHaveCount(1);
        const m = await measure(page, p.king);
        // У картинки купленного набора прозрачные поля: её рамка чуть шире самого короля.
        expect(m.out, `${skin}: король не выходит за клетку`).toBeLessThanOrEqual(skin[1] === 'fluffy' ? 0.02 : 0.1);
        expect(m.coordHidden, `${skin}: значок не закрывает координаты`).toBe(false);
        expect(m.covered, `${skin}: доска не закрыта итогом`).toBe(false);
        expect(m.badge).toBeGreaterThanOrEqual(12);
        if (process.env.E2E_SHOTS) {
          await page.screenshot({ path: `screenshots/king-${p.kind}-${p.king}-${p.color}-${skin[0]}-${size.width}x${size.height}.png` });
        }
        await page.context().close();
      }
    });
  }

  test(`пат, ${size.width}px: ложного шаха нет, последний ход виден`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, 'w', STALEMATE.split(' '), { size });
    await play(page, 'c8e6');
    await expect(page.getByRole('dialog')).toContainText('Пат');
    await expect(page.locator('.cb-sq.check, .cb-alert, .cb-piece.fallen')).toHaveCount(0);
    await expect(square(page, 'g6')).toHaveAccessibleName('g6, чёрный король');
    for (const sq of ['c8', 'e6']) await expect(square(page, sq)).toHaveClass(/\blast\b/);
    if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/king-stalemate-${size.width}x${size.height}.png` });
    await page.context().close();
  });
}

test('король под шахом выбран: отметка остаётся, клетка — цвета выбора', async ({ browser, baseURL }) => {
  const p = POSITIONS.find((x) => x.kind === 'check' && x.king === 'e6')!;
  const { page } = await openPosition(browser, baseURL, p);
  const fill = () => page.locator('.cb-alert').evaluate((e) => getComputedStyle(e).backgroundColor);
  const before = await fill();
  await square(page, p.king).click();
  await expect(square(page, p.king)).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.cb-alert')).toHaveCount(1);
  await expect.poll(fill).not.toBe(before);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: 'screenshots/king-selected.png' });
  await page.context().close();
});

test('с анимацией: эффекты мата не над королём, после них остаётся та же отметка', async ({ browser, baseURL }) => {
  const p = POSITIONS.find((x) => x.kind === 'mate' && x.where === 'в центре' && x.color === 'b')!;
  const { page } = await openPosition(browser, baseURL, p, { motion: 'no-preference' });
  await expect(page.locator('.cb-fx.under [data-fx="mate"]')).toHaveCount(1);
  await expect(page.locator('.cb-fx.over > *')).toHaveCount(0);
  await page.waitForTimeout(1500);
  await expect(page.locator('.cb-alert')).toBeVisible();
  expect((await measure(page, p.king)).out).toBeLessThanOrEqual(0.04);
  await page.context().close();
});

test('контрастная тема системы: клетки, последний ход и отметка мата сохраняют цвет', async ({ browser, baseURL }) => {
  const p = POSITIONS.find((x) => x.kind === 'mate' && x.where === 'у края' && x.color === 'b')!;
  const colors = async (forced: boolean) => {
    const { page, last } = await openPosition(browser, baseURL, p, { forced });
    const found = await page.evaluate(
      ([to, king]) => [
        getComputedStyle(document.querySelector('.cb-sq.dark')!).backgroundColor,
        getComputedStyle(document.querySelector(`[data-square="${to}"]`)!, '::before').backgroundColor,
        getComputedStyle(document.querySelector(`[data-square="${king}"] .cb-alert`)!).borderTopColor,
      ],
      [last[1]!, p.king] as const,
    );
    if (process.env.E2E_SHOTS && forced) await page.screenshot({ path: 'screenshots/king-forced-colors.png' });
    await page.context().close();
    return found;
  };
  expect(await colors(true)).toEqual(await colors(false));
});

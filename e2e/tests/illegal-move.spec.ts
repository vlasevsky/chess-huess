import { expect, test, type Browser, type Page } from '@playwright/test';
import { play, square } from './board2d';
import { mockApi } from './mockApi';
import { openReview } from './openReview';

/**
 * Недопустимый ход (CHE-282): причина словами на своём месте, выбор фигуры остаётся, позиция, очередь
 * и цена проверки не меняются. Клик, касание и перетаскивание за оба цвета. Сервер не нужен.
 */
test.describe.configure({ mode: 'parallel' });
test.use({ launchOptions: { executablePath: process.env.PW_CHROMIUM_PATH || undefined } });

type Color = 'w' | 'b';
const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };
const SHOTS = !!process.env.E2E_SHOTS;
const shot = (page: Page, name: string) => (SHOTS ? page.screenshot({ path: `screenshots/illegal-${name}.png` }) : undefined);

/** Партии с ИИ: мой ход; `check` — мне шах. */
const GAMES = {
  w: { moves: ['e2e4', 'e7e5'], theirs: 'e5', piece: 'g1', targets: ['e2', 'f3', 'h3'], wrong: 'g4', stuck: ['a1', 'Ладье a1 некуда ходить'] },
  b: { moves: ['e2e4', 'e7e5', 'g1f3'], theirs: 'e4', piece: 'g8', targets: ['e7', 'f6', 'h6'], wrong: 'g5', stuck: ['a8', 'Ладье a8 некуда ходить'] },
} as const;
const CHECKS = {
  w: { moves: ['d2d4', 'e7e6', 'c2c4', 'f8b4'], piece: 'b1', to: 'a3', helpless: ['h2', 'Пешка h2 не спасёт от шаха'] },
  b: { moves: ['e2e4', 'd7d6', 'f1b5'], piece: 'b8', to: 'a6', helpless: ['h7', 'Пешка h7 не спасёт от шаха'] },
} as const;

async function open(browser: Browser, baseURL: string | undefined, viewport: { width: number; height: number }, init?: { me: Color; moves: readonly string[]; premoves?: boolean }) {
  const touch = viewport.width < 900;
  const context = await browser.newContext({ baseURL, viewport, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await mockApi(page, {});
  // Значок Next.js в dev-сборке лежит поверх кнопок внизу экрана.
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' }))));
  if (init) {
    await page.addInitScript(({ me, moves, premoves = true }) => {
      localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: me, me, moves }));
      localStorage.setItem('chess.settings', JSON.stringify({ state: { showMoves: true, autoQueen: false, premoves, notation: 'ru', showCoords: true, sound: false }, version: 7 }));
    }, init);
    await page.goto('/ai');
  }
  return page;
}

const hint = (page: Page) => page.getByTestId('move-hint');
const position = (page: Page) => page.locator('.cb-sq.has-piece').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')).sort());
const targets = (page: Page) => page.locator('.cb-sq.target').evaluateAll((els) => els.map((el) => el.getAttribute('data-square')).sort());
/** Место доски, когда загрузка кончилась: шрифты на месте и два замера подряд совпали. */
async function boardPlace(page: Page) {
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  let last = '';
  await expect
    .poll(async () => {
      const prev = last;
      last = JSON.stringify(await page.locator('.cb').boundingBox());
      return last === prev;
    })
    .toBe(true);
  return JSON.parse(last) as unknown;
}
const saved = (page: Page) => page.evaluate(() => JSON.parse(localStorage.getItem('chess.ai')!).moves as string[]);
const price = (page: Page) => page.getByRole('button', { name: /Проверить ход/ }).evaluate((el) => `${el.getAttribute('aria-label')} ${el.textContent}`);

async function drag(page: Page, from: string, to: string) {
  const center = async (sq: string) => {
    const box = (await square(page, sq).boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const [a, b] = [await center(from), await center(to)];
  if (!(await page.evaluate(() => navigator.maxTouchPoints > 0))) {
    await page.mouse.move(a.x, a.y);
    await page.mouse.down();
    await page.mouse.move(b.x, b.y, { steps: 6 });
    await page.mouse.up();
    return;
  }
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 6, y: a.y + ((b.y - a.y) * i) / 6 }] });
  }
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Подсказка целиком на экране, текст не обрезан, доску не задевает. */
async function expectClear(page: Page, el = hint(page)) {
  await expect(el).toBeInViewport({ ratio: 1 });
  const { clipped, overlap } = await el.evaluate((node) => {
    const a = node.getBoundingClientRect();
    const b = document.querySelector('.cb-grid')!.getBoundingClientRect();
    return {
      clipped: node.scrollWidth > node.clientWidth + 1 || node.scrollHeight > node.clientHeight + 2,
      overlap: a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1,
    };
  });
  expect(clipped, 'текст помещается').toBe(false);
  expect(overlap, 'фигуры не закрыты').toBe(false);
}

for (const [size, viewport] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
  for (const me of ['w', 'b'] as const) {
    test(`партия, ${size}, ${me === 'w' ? 'белые' : 'чёрные'}: причина, выбор остаётся, ничего не изменилось`, async ({ browser, baseURL }) => {
      const g = GAMES[me];
      const page = await open(browser, baseURL, viewport, { me, moves: g.moves });
      const press = (sq: string) => (size === 'phone' ? square(page, sq).tap() : square(page, sq).click());
      await expect(square(page, g.piece)).toBeEnabled();
      const [before, cost] = [await position(page), await price(page)];
      const board = await boardPlace(page);
      const kept = async () => {
        await expect(square(page, g.piece)).toHaveAttribute('aria-pressed', 'true');
        expect(await targets(page)).toEqual(g.targets.filter((sq) => !before.some((name) => name!.startsWith(sq))));
      };

      await press(g.theirs);
      await expect(hint(page)).toHaveText('Это фигура соперника');
      await expectClear(page);
      await shot(page, `theirs-${size}-${me}`);
      await drag(page, g.theirs, g.wrong);
      await expect(hint(page)).toHaveText('Это фигура соперника');

      await press(g.piece);
      await expect(hint(page)).toHaveCount(0);
      await kept();
      await press(g.wrong);
      await expect(hint(page)).toHaveText('Этой фигурой сюда нельзя');
      await expectClear(page);
      await kept();
      await shot(page, `square-${size}-${me}`);
      await press(g.stuck[0]);
      await expect(hint(page)).toHaveText(g.stuck[1]);
      await kept();
      await drag(page, g.piece, g.wrong);
      await expect(hint(page)).toHaveText('Этой фигурой сюда нельзя');
      await kept();

      // Повторное касание и Esc снимают выбор вместе с подсказкой.
      await press(g.piece);
      await expect(page.locator('.cb-sq[aria-pressed=true]')).toHaveCount(0);
      await expect(hint(page)).toHaveCount(0);
      await press(g.piece);
      await press(g.wrong);
      await page.keyboard.press('Escape');
      await expect(page.locator('.cb-sq[aria-pressed=true]')).toHaveCount(0);
      await expect(hint(page)).toHaveCount(0);

      expect(await position(page)).toEqual(before);
      expect(await saved(page)).toEqual([...g.moves]);
      expect(await price(page)).toBe(cost);
      expect(await page.locator('.cb').boundingBox()).toEqual(board);
      // Подсказки ходу не мешают.
      await play(page, me === 'w' ? 'g1f3' : 'g8f6');
      await page.context().close();
    });

    test(`шах, ${size}, ${me === 'w' ? 'белые' : 'чёрные'}: ход не спасает короля`, async ({ browser, baseURL }) => {
      const g = CHECKS[me];
      const page = await open(browser, baseURL, viewport, { me, moves: g.moves });
      await expect(page.locator('.cb-sq.check')).toHaveCount(1);
      await square(page, g.helpless[0]).click();
      await expect(hint(page)).toHaveText(g.helpless[1]);
      await expectClear(page);
      await square(page, g.piece).click();
      await drag(page, g.piece, g.to);
      await expect(hint(page)).toHaveText('Так король останется под шахом');
      await expectClear(page);
      await expect(square(page, g.piece)).toHaveAttribute('aria-pressed', 'true');
      await shot(page, `check-${size}-${me}`);
      expect(await saved(page)).toEqual([...g.moves]);
      await page.context().close();
    });
  }

  for (const premoves of [false, true]) {
    test(`очередь ИИ, ${size}, предходы ${premoves ? 'вкл.' : 'выкл.'}`, async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, viewport);
      // Движок молчит (уровень 3: без случайных ходов мимо движка): очередь соперника не кончается.
      await page.addInitScript(() => {
        window.Worker = class extends EventTarget { postMessage() {} terminate() {} } as unknown as typeof Worker;
      });
      await page.addInitScript((on) => {
        localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 3, colorChoice: 'w', me: 'w', moves: ['e2e4'] }));
        localStorage.setItem('chess.settings', JSON.stringify({ state: { showMoves: true, autoQueen: false, premoves: on, sound: false }, version: 7 }));
      }, premoves);
      await page.goto('/ai');
      await expect(square(page, 'g1')).toBeEnabled();
      await square(page, premoves ? 'e7' : 'g1').click();
      await expect(hint(page)).toHaveText('Сейчас ход соперника');
      await expectClear(page);
      if (!premoves) await shot(page, `wait-${size}`);
      await square(page, 'g1').click();
      await expect(square(page, 'g1')).toHaveAttribute('aria-pressed', String(premoves));
      if (premoves) {
        await expect(hint(page)).toHaveCount(0);
        await drag(page, 'g1', 'g4');
        await expect(hint(page)).toHaveText('Этой фигурой сюда нельзя');
        await expect(square(page, 'g1')).toHaveAttribute('aria-pressed', 'true');
        await expect(page.locator('[data-premove]')).toHaveCount(0);
      }
      expect(await saved(page)).toEqual(['e2e4']);
      await page.context().close();
    });
  }

  test(`задача дня, ${size}: правило отдельно от ошибки в решении`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, viewport);
    await page.clock.setFixedTime(new Date('2027-01-01T12:00:00'));
    await page.addInitScript(() => localStorage.setItem('chess.dailyTasks', JSON.stringify({ state: { date: '2027-01-01', chosenDifficulty: 'easy', solved: false, hintUsed: false }, version: 1 })));
    await page.goto('/tasks');
    const feedback = page.getByTestId('puzzle-feedback');
    await expect(square(page, 'd3')).toBeEnabled();
    const before = await position(page);
    const theirs = await page.locator('.cb-sq[aria-label*="чёрн"]').first().getAttribute('data-square');
    await square(page, theirs!).click();
    await expect(feedback).toHaveText('Это фигура соперника');
    await square(page, 'd3').click();
    await expect(page.getByText('Это фигура соперника')).toHaveCount(0);
    const wrong = await page.locator('.cb-sq:not(.has-piece, .target)').first().getAttribute('data-square');
    await square(page, wrong!).click();
    await expect(feedback).toHaveText('Этой фигурой сюда нельзя');
    await expect(feedback).toHaveClass(/rule/);
    await expect(square(page, 'd3')).toHaveAttribute('aria-pressed', 'true');
    await expectClear(page, feedback);
    await shot(page, `puzzle-${size}`);
    await square(page, 'e3').click();
    await expect(feedback).toHaveText('Не тот ход — попробуй найти сильнее!');
    await expect(feedback).toHaveClass(/error/);
    expect(await position(page)).toEqual(before);
    await expect(page.getByTestId('puzzle-hint-btn')).toBeEnabled();
    await page.context().close();
  });
}

for (const viewport of [{ width: 390, height: 664 }, { width: 320, height: 568 }, { width: 320, height: 460 }, { width: 844, height: 390 }, { width: 768, height: 1024 }, { width: 1024, height: 768 }]) {
  test(`подсказка видна и не закрывает доску (${viewport.width}×${viewport.height})`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, viewport, { me: 'w', moves: CHECKS.w.moves });
    await expect(square(page, 'h2')).toBeEnabled();
    const board = await boardPlace(page);
    await square(page, 'h2').click();
    await expect(hint(page)).toHaveText('Пешка h2 не спасёт от шаха');
    await expectClear(page);
    expect(await page.locator('.cb').boundingBox()).toEqual(board);
    await shot(page, `check-${viewport.width}x${viewport.height}`);
    await page.context().close();
  });
}

for (const viewport of [DESKTOP, { width: 768, height: 1024 }, { width: 844, height: 390 }]) {
  test(`свободная доска: чей ход и куда нельзя (${viewport.width}×${viewport.height})`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, viewport);
    await page.goto('/');
    const status = page.getByTestId('free-board').getByRole('status');
    await expect(square(page, 'e7')).toBeEnabled();
    const board = await boardPlace(page);
    await square(page, 'e7').click();
    await expect(status).toHaveText('Сейчас ход белых');
    await expectClear(page, status);
    await square(page, 'g1').click();
    await drag(page, 'g1', 'g4');
    await expect(status).toHaveText('Этой фигурой сюда нельзя');
    await expect(square(page, 'g1')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('.cb').boundingBox()).toEqual(board);
    await square(page, 'f3').click();
    await expect(status).toHaveText('Ход чёрных');
    await square(page, 'a8').click();
    await expect(status).toHaveText('Ладье a8 некуда ходить');
    await expectClear(page, status);
    // Самый длинный текст: панель узкая, но он помещается и её не растягивает.
    const height = (await page.getByTestId('free-board').boundingBox())!.height;
    for (const uci of ['e7e6', 'c2c4', 'f8b4', 'a2a3', 'b4d2']) await play(page, uci);
    await square(page, 'h2').click();
    await expect(status).toHaveText('Пешка h2 не спасёт от шаха');
    await expectClear(page, status);
    expect((await page.getByTestId('free-board').boundingBox())!.height).toBe(height);
    await shot(page, `free-${viewport.width}x${viewport.height}`);
    await page.context().close();
  });
}

for (const [size, viewport] of [['desktop', DESKTOP], ['phone', PHONE]] as const) {
  test(`разбор, ${size}: подсказка в карточке хода и в карточке варианта`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const page = await open(browser, baseURL, viewport);
    await openReview(page, ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7', 'g1f3', 'g8f6']);
    const board = await boardPlace(page);
    await square(page, 'e7').click();
    await expect(hint(page)).toHaveText('Сейчас ход белых');
    await expectClear(page);
    expect(await page.locator('.cb').boundingBox()).toEqual(board);
    await play(page, 'g1f3');
    await expect(page.getByTestId('review-variation')).toBeVisible();
    await square(page, 'a8').click();
    await expect(hint(page)).toHaveText('Ладье a8 некуда ходить');
    await expectClear(page);
    await shot(page, `review-${size}`);
    await page.context().close();
  });
}

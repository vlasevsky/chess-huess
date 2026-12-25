import { expect, test, type Browser, type Page } from '@playwright/test';
import { GAME_ID, mockApi, type GameKind } from './mockApi';

/**
 * Телефон стоя (CHE-245): доска во всю ширину, партия, итог, разбор и главная помещаются на экран.
 * Размеры — видимая часть страницы с панелями браузера. Раскладка описана в docs/design/responsive.md.
 */
const SIZES = [
  { width: 390, height: 664 },
  { width: 375, height: 553 },
  { width: 360, height: 560 },
  { width: 320, height: 568 },
  { width: 320, height: 460 },
];

interface Options {
  kind?: GameKind;
  /** Сохранённая партия против ИИ: ходы. */
  ai?: string[];
  me?: 'w' | 'b';
}

async function phone(browser: Browser, baseURL: string | undefined, size: { width: number; height: number }, url: string, { kind, ai, me = 'w' }: Options = {}) {
  const context = await browser.newContext({ baseURL, viewport: size, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await mockApi(page, { kind });
  // Значок Next.js в dev-сборке лежит поверх кнопок внизу экрана.
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' }))));
  if (ai) {
    const save = JSON.stringify({ v: 1, level: 1, colorChoice: me, me, moves: ai });
    await page.addInitScript((value) => localStorage.setItem('chess.ai', value), save);
  }
  // Для настоящего браузера бонус открывался бы сам, в автотестах он молчит: проверяем как в настоящем.
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
  await page.goto(url);
  return page;
}

/** Где элемент. Через два кадра: при «меньше движения» новые стили приходят переходом в 0,01 мс, на кадр позже. */
const box = (page: Page, css: string) => page.locator(css).first().evaluate(async (el) => {
  for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
  const { top, bottom, left, right, width, height } = el.getBoundingClientRect();
  return { top, bottom, left, right, width, height };
});
const bar = (page: Page, name: string | RegExp) => page.locator('.ph-bar').getByRole('button', { name });

/** Всё из `selectors` видно целиком, стоит сверху вниз без наложений, страница не прокручивается. */
async function expectStack(page: Page, height: number, selectors: string[]) {
  let edge = 0;
  for (const css of selectors) {
    const b = await box(page, css);
    expect(b.top, `${css} не наезжает на то, что выше`).toBeGreaterThanOrEqual(edge - 0.6);
    edge = b.bottom;
  }
  expect(edge, 'всё помещается по высоте').toBeLessThanOrEqual(height + 0.6);
}

/** Перетащить фигуру пальцем; `check` — пока палец ещё на доске. */
async function touchDrag(page: Page, from: string, to: string, check?: () => Promise<void>) {
  const cdp = await page.context().newCDPSession(page);
  const center = async (sq: string) => {
    const b = await box(page, `[data-square=${sq}]`);
    return { x: b.left + b.width / 2, y: b.top + b.height / 2 };
  };
  const a = await center(from);
  const b = await center(to);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [a] });
  for (let i = 1; i <= 8; i++) {
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: a.x + ((b.x - a.x) * i) / 8, y: a.y + ((b.y - a.y) * i) / 8 }] });
  }
  await check?.();
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

const OPENING = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
/** Белым осталось поставить мат: 4. Фxf7#. */
const MATE_IN_1 = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'];

for (const size of SIZES) {
  const { width, height } = size;
  const name = `${width}×${height}`;

  test(`партия помещается без прокрутки (${name})`, async ({ browser, baseURL }) => {
    for (const [url, options] of [['/ai', { ai: OPENING }], [`/play/${GAME_ID}`, { kind: 'active' }]] as const) {
      const page = await phone(browser, baseURL, size, url, { ...options, ai: 'ai' in options ? [...options.ai] : undefined });
      await expect(page.locator('.ph-bar')).toBeVisible();
      await expectStack(page, height, ['.ph-head', '.plate-row.top', '.cb', '.plate-row.bottom', '.ph-line', '.ph-bar']);
      const board = await box(page, '.cb');
      // На 320×460 высоты не хватает, доска уже экрана, но кнопки видны.
      if (height > 460) expect(board.width).toBeCloseTo(width, 0);
      else expect(board.width).toBeGreaterThan(width * 0.9);
      const small = await page.locator('.ph-head button, .ph-bar button').evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect()).filter((b) => b.width < 44 || b.height < 44).length,
      );
      expect(small, 'нажимаемое не мельче 44×44').toBe(0);
      expect(await page.evaluate(() => [document.documentElement.scrollHeight - innerHeight, document.documentElement.scrollWidth - innerWidth])).toEqual([0, 0]);
      await page.context().close();
    }
  });

  test(`после мата доска видна, пока не нажали «Итоги и разбор» (${name})`, async ({ browser, baseURL }) => {
    const page = await phone(browser, baseURL, size, '/ai', { ai: MATE_IN_1 });
    await expect(page.locator('.ph-bar')).toBeVisible();
    const before = await box(page, '.cb');
    await page.locator('[data-square=h5]').tap();
    await page.locator('[data-square=f7]').tap();
    const strip = page.getByRole('dialog', { name: 'Партия окончена' });
    await expect(strip).toContainText('Мат! Вы победили');
    await expect.poll(async () => (await box(page, '.end-step')).bottom).toBeCloseTo(height, 0);
    const after = await box(page, '.cb');
    expect(after).toEqual(before);
    const stripBox = await box(page, '.end-step');
    expect(stripBox.top).toBeGreaterThanOrEqual(after.bottom - 0.6);
    expect(stripBox.height).toBeLessThanOrEqual(120.5);

    // Кнопки помещаются в полосу и нажимаются на 44px.
    for (const name of ['Итоги и разбор', 'Реванш']) {
      const b = (await strip.getByRole('button', { name }).boundingBox())!;
      expect(b.height).toBeGreaterThanOrEqual(43.5);
      expect(b.y).toBeGreaterThanOrEqual(stripBox.top);
      expect(b.y + b.height).toBeLessThanOrEqual(height);
    }

    await strip.getByRole('button', { name: 'Итоги и разбор' }).tap();
    const end = page.getByRole('dialog', { name: 'Итог партии' });
    for (const button of ['Разобрать партию', 'Реванш', 'Новая партия']) {
      await expect(end.getByRole(button === 'Новая партия' ? 'link' : 'button', { name: button }).or(end.getByRole('button', { name: button })).first()).toBeInViewport({ ratio: 1 });
    }
    await page.context().close();
  });

  test(`разбор: доска, карточка и панель вместе (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(90_000);
    const page = await phone(browser, baseURL, size, `/play/${GAME_ID}`, { kind: 'finished' });
    await page.getByRole('button', { name: 'Итоги и разбор' }).tap();
    await page.getByRole('button', { name: 'Разобрать партию' }).tap();
    await expect(page.getByTestId('review-start')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.cb')).toBeHidden();
    await page.getByTestId('review-start').tap();

    const boards = new Set<string>();
    for (let i = 0; i < 5; i++) {
      await expectStack(page, height, ['.ph-head', '.cb', '.ph-card', '.ph-review-bar']);
      expect((await box(page, '.ph-card')).height).toBeLessThanOrEqual(90.5);
      boards.add(JSON.stringify(await box(page, '.cb')));
      await page.getByTestId('review-next').tap();
    }
    expect(boards.size, 'доска не прыгает').toBe(1);
    await page.context().close();
  });

  test(`главная: «Начать партию» видна без прокрутки (${name})`, async ({ browser, baseURL }) => {
    for (const ai of [undefined, OPENING]) {
      const page = await phone(browser, baseURL, size, '/', { ai });
      if (ai) await expect(page.getByTestId('resume-card')).toBeInViewport({ ratio: 1 });
      const start = page.getByRole('button', { name: 'Начать партию' });
      await expect(start).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.cb')).toBeHidden();
      await page.waitForTimeout(700);
      await expect(page.getByRole('dialog')).toHaveCount(0); // бонус сам не открывается
      // Закреплённая кнопка не закрывает содержимое: последняя строка докручивается целиком.
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      const quests = await box(page, '.quests');
      expect(quests.bottom).toBeLessThanOrEqual((await box(page, '.panel-foot')).top + 0.6);
      await expect(start).toBeInViewport({ ratio: 1 });
      await page.context().close();
    }
  });
}

test('ходы касанием и перетаскиванием, доска не прыгает', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL, { width: 390, height: 664 }, '/local');
  await page.getByRole('button', { name: 'Начать партию' }).tap();
  await expect(page.locator('.ph-bar')).toBeVisible();
  const start = await box(page, '.cb');

  await page.locator('[data-square=e2]').tap();
  await page.locator('[data-square=e4]').tap();
  await expect(page.locator('.play-moves')).toContainText('e4');

  // Доска могла повернуться к чёрным: клетки ищем заново. Под пальцем — подсветка, фигура выше и крупнее.
  await touchDrag(page, 'e7', 'e5', async () => {
    await expect(page.locator('[data-square=e5]')).toHaveClass(/finger/);
    const cell = await box(page, '[data-square=e5]');
    const piece = await box(page, '.cb-piece.touch > *');
    expect(piece.width).toBeGreaterThan(cell.width * 1.5);
    expect(piece.top).toBeLessThan(cell.top - cell.height * 0.5);
  });
  await expect(page.locator('.play-moves')).toContainText('e5');
  await expect(page.locator('.cb-sq.finger')).toHaveCount(0);

  expect(await box(page, '.cb')).toEqual(start);
  expect(await page.evaluate(() => [scrollX, scrollY, visualViewport?.scale])).toEqual([0, 0, 1]);
  await page.context().close();
});

test('карточка разбора листается свайпом', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL, { width: 390, height: 664 }, `/play/${GAME_ID}`, { kind: 'finished' });
  await page.getByRole('button', { name: 'Итоги и разбор' }).tap();
  await page.getByRole('button', { name: 'Разобрать партию' }).tap();
  await page.getByTestId('review-start').tap();
  const card = page.getByTestId('review-current');
  const swipe = async (from: number, to: number) => {
    const b = await box(page, '.ph-card');
    const cdp = await page.context().newCDPSession(page);
    const y = b.top + 12;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: from, y }] });
    for (let i = 1; i <= 5; i++) await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: from + ((to - from) * i) / 5, y }] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  const first = await card.innerText();
  await swipe(280, 120);
  await expect.poll(() => card.innerText()).not.toBe(first);
  await page.context().close();
});

test('онлайн: «Назад» спрашивает, «Сдаться» и реакции открываются с панели', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL, { width: 360, height: 560 }, `/play/${GAME_ID}`, { kind: 'active' });
  await page.getByRole('button', { name: 'Назад' }).tap();
  await expect(page.getByText('Выйти из партии?')).toBeVisible();
  await page.getByRole('button', { name: 'Остаться' }).tap();
  await expect(page).toHaveURL(new RegExp(GAME_ID));

  await bar(page, 'Реакция').tap();
  await expect(page.getByTestId('reaction-bar')).toBeVisible();
  await page.getByRole('button', { name: 'Закрыть' }).tap();

  const top = () => page.locator('.cb-c-rank').first().innerText();
  const rank = await top();
  await bar(page, 'Ещё').tap();
  await page.getByRole('button', { name: 'Перевернуть доску' }).tap();
  await expect.poll(top).not.toBe(rank);

  await bar(page, 'Ещё').tap();
  await page.getByRole('button', { name: 'Сдаться' }).tap();
  await expect(page.getByText('Вы уверены, что хотите сдаться?').or(page.getByRole('dialog', { name: /Сдаться/ })).first()).toBeVisible();
  await page.context().close();
});

test('проверка хода: оценка встаёт на место списка ходов', async ({ browser, baseURL }) => {
  const page = await phone(browser, baseURL, { width: 390, height: 664 }, '/ai', { ai: ['e2e4', 'e7e5', 'd1h5', 'b8c6'] });
  await expect(bar(page, /Проверить/)).toBeEnabled();
  const start = await box(page, '.cb');
  await bar(page, /Проверить/).tap();
  await expect(page.getByTestId('move-check-verdict')).toBeVisible({ timeout: 30_000 });
  const line = await box(page, '.ph-line');
  const verdict = await box(page, '[data-testid=move-check-verdict]');
  expect(Math.abs(verdict.top - line.top)).toBeLessThan(2);
  expect(await box(page, '.cb')).toEqual(start);
  await expect(bar(page, /Проверить/)).toBeDisabled();
  await page.context().close();
});

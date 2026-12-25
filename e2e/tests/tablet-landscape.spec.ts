import { expect, test, type Browser, type Page } from '@playwright/test';
import { GAME_ID, mockApi, type GameKind } from './mockApi';
import { openReview } from './openReview';

/**
 * Планшет и телефон боком (CHE-269): раскрытые цели дня не накрывают настройки и запуск партии,
 * поворот сохраняет ход, позицию и настройки, закрытие, реакции и разбор доступны без прокрутки вбок.
 */
const PORTRAIT = { width: 768, height: 1024 };
const SIZES = [PORTRAIT, { width: 1024, height: 768 }, { width: 844, height: 390 }];
type Size = (typeof SIZES)[number];
const AI = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];
const DAY = '2027-01-01'; // лёгкая задача этого дня — мат Фd3xh7

interface Seed { kind?: GameKind; ai?: string[]; reward?: boolean; noFonts?: boolean; storage?: Record<string, unknown> }

async function open(browser: Browser, baseURL: string | undefined, viewport: Size, url: string, { kind, ai, reward, noFonts, storage = {} }: Seed = {}) {
  const context = await browser.newContext({ baseURL, viewport, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await mockApi(page, { kind, account: false });
  if (noFonts) await page.route(/\.woff2?(\?|$)/, (route) => route.abort());
  await page.clock.setFixedTime(new Date(`${DAY}T12:00:00`));
  const seed: Record<string, unknown> = { 'chess.dailyBonus': { state: { streakDay: 2, lastClaimDate: DAY }, version: 1 }, ...storage };
  if (ai) seed['chess.ai'] = { v: 1, level: 3, colorChoice: 'w', me: 'w', moves: ai };
  if (reward) seed['chess.dailyQuests'] = { state: { date: DAY, done: ['win'], claimed: [] }, version: 1 };
  await page.addInitScript((items) => {
    addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' })));
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    for (const [key, value] of Object.entries(items)) localStorage.setItem(key, JSON.stringify(value));
  }, seed);
  await page.goto(url);
  return page;
}

/** Ничего не уезжает вбок: ни страница, ни панель. */
const expectNoSideScroll = (page: Page) =>
  expect
    .poll(() => page.evaluate(() => [document.scrollingElement!, ...document.querySelectorAll('.panel, .panel-body')].some((el) => el.scrollWidth > el.clientWidth + 1)))
    .toBe(false);

/** Элемент целиком на экране и под пальцем именно он, а не то, что лежит сверху. */
async function expectReachable(page: Page, css: string) {
  await expect
    .poll(
      () =>
        page.evaluate((css) => {
          const el = document.querySelector(css);
          if (!el) return 'нет на странице';
          const { top, bottom, left, right } = el.getBoundingClientRect();
          if (top < -1 || left < -1 || bottom > innerHeight + 1 || right > innerWidth + 1) return `за краем: ${Math.round(top)}…${Math.round(bottom)}`;
          for (const y of [top + 6, bottom - 6]) {
            const hit = document.elementFromPoint((left + right) / 2, y);
            if (!hit || !(el.contains(hit) || hit.contains(el))) return `накрыт: ${hit?.className}`;
          }
          return 'ok';
        }, css),
      { message: css },
    )
    .toBe('ok');
}

const START = '.panel-foot .btn.primary';

for (const size of SIZES) {
  for (const resume of [false, true]) {
    test(`цели дня не накрывают настройки и запуск (${size.width}×${size.height}, ${resume ? 'с сохранением' : 'без сохранения'})`, async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, size, '/', { ai: resume ? AI : undefined, reward: true });
      const card = page.getByTestId('resume-card');
      await expect(card).toHaveCount(resume ? 1 : 0);

      // Награда ждёт: блок открыт сам. Шапка с таймером, «Забрать» и запуск партии видны сразу, без прокрутки.
      for (const css of ['.quests-head', '.quest.win .quest-btn', START]) await expectReachable(page, css);
      const blocks = await page.locator('.panel-body > *').evaluateAll((els) =>
        els.map((el) => el.getBoundingClientRect()).filter((b) => b.width > 2).map(({ top, bottom, left, right }) => ({ top, bottom, left, right })),
      );
      for (const [i, a] of blocks.entries())
        for (const b of blocks.slice(i + 1))
          expect(a.bottom <= b.top + 0.6 || b.bottom <= a.top + 0.6 || a.right <= b.left + 0.6 || b.right <= a.left + 0.6, 'блоки панели не накладываются').toBe(true);
      await expectNoSideScroll(page);

      // На планшете стоя настройки видны вместе с раскрытыми целями, без прокрутки.
      if (size === PORTRAIT) for (const css of ['.modes', '.level-card', '.segment']) await expectReachable(page, css);

      await page.locator('.quest.win .quest-btn').tap();
      await expect(page.locator('.quest.win .quest-btn')).toHaveText('Получено');

      // До последней настройки можно долистать, кнопка запуска при этом на месте.
      await page.getByText('Чёрные', { exact: true }).tap();
      await expect(page.locator('.segment label.on')).toHaveText('Чёрные');
      await expectReachable(page, START);
      if (resume) await expect(card.getByRole('link', { name: 'Продолжить' })).toBeVisible();

      await page.locator(START).tap();
      if (resume) await expect(page.getByRole('alertdialog')).toContainText('Начать новую партию?');
      else await expect(page).toHaveURL(/\/ai$/);
    });
  }

  test(`закрытие итога и реакции доступны (${size.width}×${size.height})`, async ({ browser, baseURL }) => {
    const game = await open(browser, baseURL, size, `/play/${GAME_ID}`, { kind: 'active' });
    await expect(game.locator('.react-bar-bottom .react-chip')).toHaveCount(3);
    for (const n of [1, 2, 3]) await expectReachable(game, `.react-bar-bottom .react-chip:nth-of-type(${n})`);
    await expectReachable(game, '.actions');
    await expectNoSideScroll(game);

    const over = await open(browser, baseURL, size, `/play/${GAME_ID}`, { kind: 'finished' });
    await expect(over.locator('.result')).toBeVisible();
    await expectReachable(over, '.result-x');
    await expectNoSideScroll(over);
    await over.locator('.result-x').tap();
    await expect(over.locator('.result')).toHaveCount(0);
  });

  test(`управление разбором доступно (${size.width}×${size.height})`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ baseURL, viewport: size, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await openReview(page, AI);
    for (const css of ['.cb', '.rv-nav', '[data-testid=review-next]']) await expectReachable(page, css);
    await expectNoSideScroll(page);
    await page.getByTestId('review-next').tap();
    await expect(page.locator('.rv-nav-pos')).toHaveText('1 / 4');
    await page.getByRole('button', { name: 'К концу партии' }).tap();
    await expect(page.locator('.rv-nav-pos')).toHaveText('4 / 4');
    await page.getByRole('tab', { name: 'Сводка' }).tap();
    await expect(page.getByTestId('review-start')).toBeVisible();
  });
}

/** Шрифт шире (в CI — из-за других системных шрифтов) переносит подписи на вторую строку: место под неё есть. */
for (const size of [PORTRAIT, { width: 744, height: 1133 }]) {
  for (const resume of [false, true]) {
    test(`режимы нажимаются при раскрытых целях и запасном шрифте (${size.width}×${size.height}, ${resume ? 'с сохранением' : 'без сохранения'})`, async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, size, '/', { ai: resume ? AI : undefined, reward: true, noFonts: true });
      await expect(page.getByTestId('resume-card')).toHaveCount(resume ? 1 : 0);
      const modes = page.locator('.modes .mode');
      await expect(modes).toHaveCount(3);
      // Худший случай: подпись в две строки (2 × 1.25em) у каждого режима.
      await page.addStyleTag({ content: '.mode .d { min-height: 2.5em; }' });
      for (const css of ['.quest.win .quest-btn', '.modes', '.level-card', '.segment', START]) await expectReachable(page, css);
      const ai = page.getByRole('radio', { name: /Против ИИ/ });
      const link = page.getByRole('radio', { name: /С другом по ссылке/ });
      await link.tap();
      await expect(link).toBeChecked();
      await expectReachable(page, START);
      await ai.tap();
      await expect(ai).toBeChecked();
      await expectNoSideScroll(page);
    });
  }
}

/** Планшет: стоя → боком → стоя; телефон: боком → стоя → боком (там другая разметка, CHE-245). */
const TURNS = [
  { name: 'планшет', from: PORTRAIT, to: { width: 1024, height: 768 } },
  { name: 'телефон', from: { width: 844, height: 390 }, to: { width: 390, height: 844 } },
];

for (const { name, from, to } of TURNS) {
  test(`поворот во время разминки сохраняет ходы свободной доски и настройки (${name})`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, from, '/');
    await page.getByRole('button', { name: 'Ежедневные задачи' }).tap();
    await page.getByRole('radio', { name: 'С другом по ссылке' }).tap();
    await page.getByText('Чёрные', { exact: true }).tap();
    await page.getByText('3+2', { exact: true }).tap();
    // Ход белых сделан, чёрная пешка выбрана: ответ — после поворотов.
    const square = (sq: string) => page.locator(`.cb-sq[data-square="${sq}"]`);
    for (const sq of ['e2', 'e4', 'e7']) await square(sq).tap();
    for (const size of [to, from]) {
      await page.setViewportSize(size);
      await expect(page.getByRole('radio', { name: 'С другом по ссылке' })).toBeChecked();
      await expect(page.locator('.segment label.on')).toHaveText('Чёрные');
      await expect(page.locator('.chip.on')).toHaveText('3+2');
      await expect(page.locator('.quests')).toHaveClass(/open/);
      await expectNoSideScroll(page);
      await expectReachable(page, START);
      if (size.width <= 600) continue; // на телефоне стоя доски на главной нет (CHE-245), линия ждёт поворота
      await expect(square('e4')).toHaveAccessibleName(/белая пешка/);
      await expect(square('e7')).toHaveAttribute('aria-pressed', 'true');
      await expectReachable(page, '.free-bar');
    }
    await square('e5').tap();
    await expect(page.getByTestId('free-board')).toContainText('Ход белых');
  });

  test(`поворот в партии сохраняет ход и позицию (${name})`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, from, '/ai', { ai: AI });
    const square = (sq: string) => page.locator(`.cb-sq[data-square="${sq}"]`);
    // Фигура выбрана до поворота, ход сделан после.
    await square('f1').tap();
    await expect(square('f1')).toHaveAttribute('aria-pressed', 'true');
    await page.setViewportSize(to);
    await expect(square('f1')).toHaveAttribute('aria-pressed', 'true');
    await expect(square('c6')).toHaveAccessibleName(/чёрный конь/);
    await expectNoSideScroll(page);
    await expectReachable(page, '.cb');
    await square('b5').tap();
    await expect(square('b5')).toHaveAccessibleName(/белый слон/);
    await page.setViewportSize(from);
    await expect(square('b5')).toHaveAccessibleName(/белый слон/);
    await expect(square('f1')).not.toHaveAccessibleName(/слон/);
    await expectReachable(page, '.cb');
    expect(await page.evaluate(() => JSON.parse(localStorage.getItem('chess.ai')!))).toMatchObject({ level: 3, me: 'w' });
  });

  test(`поворот в разборе сохраняет ход (${name})`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ baseURL, viewport: from, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await openReview(page, AI);
    await page.getByTestId('review-next').tap();
    await page.getByTestId('review-next').tap();
    const current = page.getByTestId('review-current');
    await expect(current).toContainText('e5');
    for (const size of [to, from]) {
      await page.setViewportSize(size);
      await expect(current).toContainText('e5');
      await expect(page.locator('.cb-sq[data-square="e5"]')).toHaveAccessibleName(/чёрная пешка/);
      await expectNoSideScroll(page);
    }
  });
}

test('задача дня на планшете стоя: ответ и кнопки видны, доска не прыгает, поворот не сбрасывает ответ', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, PORTRAIT, '/tasks', {
    storage: { 'chess.dailyTasks': { state: { date: DAY, chosenDifficulty: 'easy', solved: false, hintUsed: false }, version: 1 } },
  });
  const feedback = page.getByTestId('puzzle-feedback');
  const square = (sq: string) => page.locator(`.cb-sq[data-square="${sq}"]`);
  const places = () => page.evaluate(() => ['.cb', '[data-testid=puzzle-hint-btn]', '.panel-foot'].map((css) => document.querySelector(css)!.getBoundingClientRect().top));
  await expectReachable(page, '[data-testid=puzzle-hint-btn]');
  const before = await places();

  await square('d3').tap();
  await square('e3').tap();
  await expect(feedback).toHaveText('Не тот ход — попробуй найти сильнее!');
  for (const css of ['.cb', '.puzzle-goal', '.puzzle-feedback', '[data-testid=puzzle-hint-btn]', START]) await expectReachable(page, css);
  expect(await places()).toEqual(before);

  for (const size of [{ width: 1024, height: 768 }, PORTRAIT]) {
    await page.setViewportSize(size);
    await expect(feedback).toHaveText('Не тот ход — попробуй найти сильнее!');
    await expectReachable(page, '.puzzle-feedback');
  }
  await page.getByTestId('puzzle-hint-btn').tap();
  await expect(feedback).toHaveText('Подсказка: походи фигурой с клетки D3.');
  await expectReachable(page, '.puzzle-feedback');
});

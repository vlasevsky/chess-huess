import { expect, test, type Browser, type Page, type TestInfo } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { GAME_ID, mockApi, type GameKind } from './mockApi';

/**
 * Регрессия адаптивности с проверкой реальных действий, доступности центра кнопок,
 * закрытия окон, крайних клеток доски и сравнения обычной / наложенной полосы прокрутки (CHE-272).
 * Флаг `--hide-scrollbars` убран: при `isMobile: false` браузер рисует обычную полосу прокрутки,
 * при `isMobile: true` — наложенную.
 */
test.use({ launchOptions: { ...NO_WEBGL.launchOptions, ignoreDefaultArgs: ['--hide-scrollbars'] } });
const MATRIX = [
  { width: 320, height: 460 },
  { width: 320, height: 568 },
  { width: 360, height: 560 },
  { width: 375, height: 553 },
  { width: 390, height: 664 },
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 768, height: 1024 },
  { width: 1024, height: 768 },
  { width: 1280, height: 720, mouse: true },
  { width: 1440, height: 900, mouse: true },
  { width: 1920, height: 1080, mouse: true },
  { width: 2560, height: 1440, mouse: true },
] as const;

const SCROLLBAR_SIZES = [
  { width: 320, height: 460 },
  { width: 390, height: 664 },
  { width: 768, height: 1024 },
  { width: 1280, height: 720 },
] as const;

const CORNERS = ['a1', 'h1', 'a8', 'h8'] as const;
const today = () => new Date().toLocaleDateString('sv');

interface ActionCase {
  name: string;
  url: string;
  kind?: GameKind;
  account?: boolean;
  ai?: string[];
  storage?: Record<string, unknown>;
  open?: (page: Page) => Promise<void>;
  /** Селекторы кнопок, чей центр должен быть в окне и не перекрыт другим элементом. */
  hitSelectors: string[];
  /** Проверять крайние клетки доски a1, h1, a8, h8 (если доска есть на текущем размере). */
  checkBoardCorners?: boolean;
  /** Если задано — нажать кнопку закрытия и убедиться, что диалог закрылся. */
  closeSelector?: string;
}

const openResult = async (page: Page) => {
  const strip = page.locator('.ph-strip');
  await page.locator('.result').or(strip).waitFor();
  if (await strip.isVisible()) await strip.getByRole('button', { name: 'Итоги и разбор' }).click();
};

const CASES: readonly ActionCase[] = [
  {
    name: 'главная',
    url: '/',
    account: false,
    hitSelectors: ['.panel-foot .btn.primary'],
    checkBoardCorners: true,
  },
  {
    name: 'бонус',
    url: '/',
    open: async (p) => {
      await p.getByTestId('hud-daily-btn').click();
      await p.getByTestId('daily-bonus-modal').waitFor();
    },
    hitSelectors: ['[data-testid="daily-bonus-modal"] .meta-close', '[data-testid="daily-bonus-modal"] .daily-cta'],
    closeSelector: '[data-testid="daily-bonus-modal"] .meta-close',
  },
  {
    name: 'награда альбома',
    url: '/',
    storage: { 'chess.album.rewards': { state: { claimed: [5, 10], queue: [10] }, version: 1 } },
    open: async (p) => {
      await p.getByTestId('album-reward').waitFor();
    },
    hitSelectors: ['[data-testid="album-reward"] .reward-acts .btn.primary', '[data-testid="album-reward"] .meta-close'],
    closeSelector: '[data-testid="album-reward"] .meta-close',
  },
  {
    name: 'задача дня',
    url: '/tasks',
    storage: { 'chess.dailyTasks': { state: { date: today(), chosenDifficulty: 'hard', solved: false, hintUsed: false }, version: 1 } },
    open: async (p) => {
      await p.getByTestId('puzzle-hint-btn').waitFor();
    },
    hitSelectors: ['[data-testid="puzzle-hint-btn"]'],
    checkBoardCorners: true,
  },
  {
    name: 'партия',
    url: '/ai',
    ai: ['e2e4', 'e7e5', 'g1f3', 'b8c6'],
    open: async (p) => {
      await p.locator('.cb').waitFor();
    },
    hitSelectors: ['.actions .btn, .ph-bar .ph-bar-btn'],
    checkBoardCorners: true,
  },
  {
    name: 'итоги',
    url: `/play/${GAME_ID}`,
    kind: 'finished',
    open: openResult,
    hitSelectors: ['.result .btn.primary, .ph-end .btn.primary'],
  },
  {
    name: 'разбор',
    url: `/play/${GAME_ID}`,
    kind: 'finished',
    open: async (p) => {
      await openResult(p);
      await p.getByRole('button', { name: /Разобрать|Разбор/ }).first().click();
      await p.getByTestId('review-start').click();
      await p.locator('.cb').waitFor();
    },
    hitSelectors: ['[data-testid="review-next"]'],
    checkBoardCorners: true,
  },
  {
    name: 'форма входа',
    url: '/',
    account: false,
    open: async (p) => {
      await p.getByRole('button', { name: 'Войти в аккаунт' }).click();
      await p.locator('.scrim [role="dialog"]').last().waitFor();
    },
    hitSelectors: ['.scrim [role="dialog"] button[type="submit"]', '.scrim [role="dialog"] .x, .scrim [role="dialog"] .meta-close'],
    closeSelector: '.scrim [role="dialog"] .x, .scrim [role="dialog"] .meta-close',
  },
];

/** Проверяет переполнение, границы диалога/ленты, центр кнопок (elementFromPoint) и угловые клетки доски. */
async function inspectStep(page: Page, item: ActionCase): Promise<string[]> {
  return page.evaluate(
    ([hitSelectors, checkBoardCorners, corners]) => {
      const issues: string[] = [];
      const doc = document.documentElement;
      if (doc.scrollWidth > doc.clientWidth + 1) {
        issues.push(`горизонтальная прокрутка: ${doc.scrollWidth}px > ${doc.clientWidth}px`);
      }

      const describe = (el: Element | null) =>
        el ? `${el.tagName.toLowerCase()}.${[...el.classList].join('.')}("${(el.getAttribute('aria-label') || el.textContent || '').trim().slice(0, 24)}")` : 'null';

      const topHit = (x: number, y: number) =>
        document.elementsFromPoint(x, y).find((cand) => cand.tagName.toLowerCase() !== 'nextjs-portal') ?? null;

      const checkCenter = (el: Element, title: string) => {
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) {
          issues.push(`нулевой размер: ${title}`);
          return;
        }
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        if (cx < 0 || cx > innerWidth || cy < 0 || cy > innerHeight) {
          issues.push(`центр вне экрана (${Math.round(cx)},${Math.round(cy)}): ${title}`);
          return;
        }
        const hit = topHit(cx, cy);
        const ok =
          hit === el ||
          (hit !== null && el.contains(hit)) ||
          (hit !== null && hit.contains(el) && hit.closest('button, a, label') === el.closest('button, a, label'));
        if (!ok) {
          issues.push(`перекрыт центр ${title} элементом ${describe(hit)}`);
        }
      };

      const dialog = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')].at(-1);
      if (dialog) {
        const box = dialog.getBoundingClientRect();
        if (box.top < -1 || box.bottom > innerHeight + 1) {
          issues.push(`окно выходит за экран по вертикали: ${Math.round(box.top)}…${Math.round(box.bottom)}`);
        }
        const ribbon = dialog.querySelector('.meta-ribbon');
        if (ribbon) {
          const rb = ribbon.getBoundingClientRect();
          if (rb.top < -1 || rb.left < -1 || rb.right > innerWidth + 1) {
            issues.push(`лента выходит за экран: top=${Math.round(rb.top)}, left=${Math.round(rb.left)}, right=${Math.round(rb.right)}`);
          }
        }
      }

      for (const selector of hitSelectors) {
        const el = [...document.querySelectorAll(selector)].find((cand) => {
          const r = cand.getBoundingClientRect();
          return r.width > 0 && r.height > 0;
        });
        if (!el) {
          issues.push(`не найден видимый элемент: ${selector}`);
          continue;
        }
        checkCenter(el, selector);
      }

      if (checkBoardCorners) {
        const board = document.querySelector('.cb');
        const br = board?.getBoundingClientRect();
        if (board && br && br.width > 0 && br.height > 0 && getComputedStyle(board).visibility !== 'hidden') {
          for (const sq of corners) {
            const cell = board.querySelector(`[data-square="${sq}"]`);
            if (!cell) {
              issues.push(`нет клетки ${sq}`);
              continue;
            }
            const cr = cell.getBoundingClientRect();
            if (cr.left < -1 || cr.top < -1 || cr.right > innerWidth + 1 || cr.bottom > innerHeight + 1) {
              issues.push(`клетка ${sq} выходит за экран: ${Math.round(cr.left)},${Math.round(cr.top)}…${Math.round(cr.right)},${Math.round(cr.bottom)}`);
              continue;
            }
            // В разборе и на активной доске центр угловой клетки не должен быть перекрыт панелью/модалкой.
            const cx = cr.left + cr.width / 2;
            const cy = cr.top + cr.height / 2;
            const hit = topHit(cx, cy);
            if (!hit || !board.contains(hit)) {
              issues.push(`клетка ${sq} перекрыта элементом ${describe(hit)}`);
            }
          }
        }
      }

      return issues;
    },
    [item.hitSelectors, Boolean(item.checkBoardCorners), [...CORNERS]] as const,
  );
}

/** Прогоняет один сценарий и при поломке прикладывает снимок, размер и шаг. */
async function runCase(
  browser: Browser,
  baseURL: string | undefined,
  size: { width: number; height: number; mouse?: boolean },
  item: ActionCase,
  mode: 'overlay' | 'classic',
  testInfo: TestInfo,
): Promise<string[]> {
  const isTouch = mode === 'overlay' && !size.mouse;
  const context = await browser.newContext({
    baseURL,
    viewport: { width: size.width, height: size.height },
    hasTouch: isTouch,
    isMobile: isTouch,
    reducedMotion: 'reduce',
  });
  const page = await context.newPage();
  page.setDefaultTimeout(12_000);
  const found: string[] = [];
  try {
    await mockApi(page, { kind: item.kind, account: item.account });
    if (item.ai) {
      const save = JSON.stringify({ v: 1, level: 3, colorChoice: 'w', me: 'w', moves: item.ai });
      await page.addInitScript((value) => localStorage.setItem('chess.ai', value), save);
    }
    for (const [key, value] of Object.entries(item.storage ?? {})) {
      await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(value)] as const);
    }
    await page.goto(item.url);
    // В локальном `next dev` плавающий значок Next.js (`nextjs-portal`) в углу экрана перекрывает нижние кнопки на 320×460; в прод-сборке его нет.
    await page.addStyleTag({ content: 'nextjs-portal { pointer-events: none !important; visibility: hidden !important; }' }).catch(() => undefined);
    await item.open?.(page);

    let lastIssues: string[] = [];
    await expect
      .poll(async () => (lastIssues = await inspectStep(page, item)), { timeout: 4_000 })
      .toEqual([])
      .catch(() => undefined);
    found.push(...lastIssues);

    // Реальное действие закрытия окна: кликаем крестик и проверяем, что окно закрылось.
    if (item.closeSelector && found.length === 0) {
      const closeBtn = page.locator(item.closeSelector).locator('visible=true').first();
      const clicked = await closeBtn
        .click({ timeout: 6_000 })
        .then(() => true)
        .catch((err: unknown) => {
          found.push(`не удалось кликнуть закрытие ${item.closeSelector}: ${String(err).split('\n')[0]}`);
          return false;
        });
      if (clicked) {
        await expect(page.locator('.scrim [role="dialog"], .scrim [role="alertdialog"]')).toHaveCount(0, { timeout: 3_000 }).catch(async () => {
          const rest = await page.evaluate(() =>
            [...document.querySelectorAll('.scrim [role="dialog"], .scrim [role="alertdialog"]')].map(
              (el) => `${el.className}(${el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 30) || ''})`,
            ),
          );
          found.push(`окно не закрылось после клика по ${item.closeSelector}: остались ${rest.join(', ')}`);
        });
      }
    }

    if (found.length > 0) {
      const shot = await page.screenshot({ fullPage: false });
      await testInfo.attach(`fail-${mode}-${size.width}x${size.height}-${item.name}.png`, {
        body: shot,
        contentType: 'image/png',
      });
    }
  } finally {
    await context.close();
  }
  return found;
}

test.describe.configure({ mode: 'parallel' });

for (const size of MATRIX) {
  test(`действия и перекрытия: ${size.width}×${size.height}`, async ({ browser, baseURL }, testInfo) => {
    test.setTimeout(180_000);
    const report: Record<string, string[]> = {};
    for (const item of CASES) {
      const issues = await runCase(browser, baseURL, size, item, 'overlay', testInfo);
      if (issues.length > 0) report[item.name] = issues;
    }
    expect(report, `Нарушения на ${size.width}×${size.height} (overlay scrollbar)`).toEqual({});
  });
}

test.describe('сравнение обычной и наложенной полосы прокрутки (CHE-272)', () => {
  const SCROLL_CASES = CASES.filter((c) => ['главная', 'награда альбома', 'разбор', 'форма входа'].includes(c.name));

  for (const size of SCROLLBAR_SIZES) {
    test(`обычная и наложенная полосы: ${size.width}×${size.height}`, async ({ browser, baseURL }, testInfo) => {
      test.setTimeout(180_000);
      const report: Record<string, string[]> = {};
      for (const mode of ['classic', 'overlay'] as const) {
        for (const item of SCROLL_CASES) {
          const issues = await runCase(browser, baseURL, size, item, mode, testInfo);
          if (issues.length > 0) report[`${mode}:${item.name}`] = issues;
        }
      }
      expect(report, `Нарушения на ${size.width}×${size.height} (classic vs overlay)`).toEqual({});
    });
  }
});

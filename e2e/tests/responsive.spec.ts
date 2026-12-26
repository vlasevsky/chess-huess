import { expect, test, type Page } from '@playwright/test';
import { FRIEND_ID, GAME_ID, mockApi, type GameKind } from './mockApi';

/**
 * Вёрстка на телефонах, планшетах и десктопе (CHE-234): все экраны и окна на одиннадцати размерах.
 * Ничего не уезжает за край, текст кнопок не обрезан, окна помещаются, кнопки партии видны без прокрутки,
 * на телефоне стоя нажимаемое не мельче 44px (CHE-245), на других сенсорных экранах — 40px. Раскладки описаны в docs/design/responsive.md.
 */
const SIZES = [
  { name: 'телефон 320 с панелями браузера', width: 320, height: 460 },
  { name: 'телефон 320', width: 320, height: 568 },
  { name: 'телефон 360 с панелями браузера', width: 360, height: 560 },
  { name: 'телефон 375 с панелями браузера', width: 375, height: 553 },
  { name: 'телефон 390 с панелями браузера', width: 390, height: 664 },
  { name: 'телефон 390', width: 390, height: 844 },
  { name: 'телефон боком 667', width: 667, height: 375 },
  { name: 'телефон боком 844', width: 844, height: 390 },
  { name: 'планшет стоя', width: 768, height: 1024 },
  { name: 'планшет боком', width: 1024, height: 768 },
  { name: 'десктоп', width: 1440, height: 900, mouse: true },
];

interface Screen {
  url: string;
  kind?: GameKind;
  account?: boolean;
  /** Сохранённая партия против ИИ: ходы. */
  ai?: string[];
  /** Другие сохранения браузера. */
  storage?: Record<string, unknown>;
  open?: (page: Page) => Promise<unknown>;
  /** Что должно быть видно целиком без прокрутки. */
  visible?: string[];
}
const hud = (id: string) => (page: Page) => page.getByTestId(id).click();
/** На телефоне стоя кнопки итога — на втором шаге, за «Итоги и разбор» (CHE-245). */
const result = async (page: Page) => {
  const strip = page.locator('.ph-strip');
  await page.locator('.result').or(strip).waitFor();
  if (await strip.isVisible()) await strip.getByRole('button', { name: 'Итоги и разбор' }).click();
};
const review = async (page: Page) => {
  await result(page);
  await page.getByRole('button', { name: /Разобрать|Разбор/ }).first().click();
};
/** Местная дата YYYY-MM-DD: задача дня выбрана на сегодня. */
const today = () => new Date().toLocaleDateString('sv');
/** Кнопки партии: панель или иконки телефона. */
const ACTIONS = '.actions, .ph-bar';
/** «Сдаться» на телефоне стоя — в меню «Ещё». */
const resign = async (page: Page) => {
  const more = page.locator('.ph-bar').getByRole('button', { name: 'Ещё' });
  await page.locator(ACTIONS).or(more).first().waitFor();
  if (await more.isVisible()) await more.click();
  await page.getByRole('button', { name: 'Сдаться' }).click();
};

const SCREENS: Record<string, Screen> = {
  'главная': { url: '/', account: false, visible: ['.panel-foot .btn.primary'] },
  'главная: свободная доска': {
    url: '/',
    // На телефоне стоя доски на главной нет (CHE-245).
    open: async (p) => {
      await p.locator('.panel-foot .btn.primary').waitFor();
      if (!(await p.locator('.cb').isVisible())) return;
      for (const sq of ['e2', 'e4', 'e7', 'e5']) await p.locator(`[data-square=${sq}]`).click();
      await p.getByRole('button', { name: 'Собрать фигуры' }).waitFor();
    },
    visible: ['.panel-foot .btn.primary'],
  },
  'главная: рейтинговая, гость': {
    url: '/',
    account: false,
    open: (p) => p.getByRole('radio', { name: 'Рейтинговая игра' }).click(),
    visible: ['.panel-foot .btn.primary'],
  },
  'настройка ИИ': { url: '/ai', visible: ['.panel-foot .btn.primary'] },
  'партия с ИИ': { url: '/ai', ai: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], visible: ['.cb', ACTIONS] },
  'сдаться': { url: '/ai', ai: ['e2e4', 'e7e5'], open: resign, visible: ['.resign-modal .btn.primary', '.resign-modal .btn.danger'] },
  'приглашение': { url: `/play/${GAME_ID}`, kind: 'waiting' },
  'приглашение: друг': { url: `/play/${GAME_ID}?code=AbCd1234`, kind: 'invite', visible: ['.panel-foot .btn.primary'] },
  'онлайн': { url: `/play/${GAME_ID}`, kind: 'active', visible: ['.cb', ACTIONS, '.plate-row.top', '.plate-row.bottom .plate'] },
  'предложение ничьей': { url: `/play/${GAME_ID}`, kind: 'offer', visible: ['.play-offer'] },
  'итог партии': { url: `/play/${GAME_ID}`, kind: 'finished', open: result, visible: ['.result .btn.primary, .ph-end .btn.primary'] },
  'превращение у края доски': {
    url: '/ai',
    ai: ['h2h4', 'g7g5', 'h4g5', 'h7h6', 'g5h6', 'f8g7', 'h6g7', 'b8c6'],
    open: async (p) => {
      await p.locator('[data-square=g7]').click();
      await p.locator('[data-square=h8]').click();
    },
    visible: ['.promo'],
  },
  'разбор: сводка': {
    url: `/play/${GAME_ID}`,
    kind: 'finished',
    open: async (p) => {
      await review(p);
      await p.getByTestId('review-start').waitFor();
    },
  },
  'разбор: по ходам': {
    url: `/play/${GAME_ID}`,
    kind: 'finished',
    open: async (p) => {
      await review(p);
      await p.getByTestId('review-start').click();
    },
    visible: ['.cb', '.rv-nav, .ph-review-bar'],
  },
  'окно: карточка итогов': {
    url: `/play/${GAME_ID}`,
    kind: 'finished',
    open: async (p) => {
      await review(p);
      // На телефоне стоя карточка — в сводке.
      if (!(await p.locator('.ph-summary').isVisible())) await p.getByTestId('review-start').click();
      await p.getByRole('button', { name: 'Поделиться карточкой' }).click();
    },
    visible: ['.share-head', '.share-prev'],
  },
  'поиск соперника': {
    url: '/',
    open: async (p) => {
      await p.getByRole('radio', { name: 'Рейтинговая игра' }).click();
      await p.getByRole('button', { name: 'Найти соперника' }).click();
    },
    visible: ['.search-time', '.panel-foot .btn'],
  },
  'страница не найдена': { url: '/no-such-page', visible: ['.not-found-home'] },
  'создание ссылки': { url: '/play' },
  'друзья': { url: '/friends' },
  'игрок': { url: `/player/${FRIEND_ID}` },
  'профиль': { url: '/profile' },
  'профиль: очистка истории': {
    url: '/profile',
    open: async (p) => {
      await p.getByRole('button', { name: 'Ещё действия с историей' }).click();
      await p.getByRole('menuitem', { name: 'Очистить историю' }).click();
    },
    visible: ['.confirm-modal .btn'],
  },
  'аккаунт': { url: '/profile/account' },
  'задача дня': { url: '/tasks' },
  'задача дня: доска': {
    url: '/tasks',
    storage: { 'chess.dailyTasks': { state: { date: today(), chosenDifficulty: 'hard', solved: false, hintUsed: false }, version: 1 } },
    open: (p) => p.getByTestId('puzzle-hint-btn').waitFor(),
    visible: ['.cb', '.ph-puzzle-bar, .panel-foot .btn.primary'],
  },
  'о проекте': { url: '/about' },
  'приватность': { url: '/privacy' },
  'окно: бонус': { url: '/', open: hud('hud-daily-btn') },
  'окно: задачи': { url: '/', open: hud('hud-tasks-btn') },
  'окно: инвентарь': { url: '/', open: hud('hud-inventory-btn') },
  'окно: покупка': {
    url: '/',
    storage: { 'chess.brains.v1': { state: { balance: 12345 }, version: 1 } },
    open: async (p) => {
      await p.getByTestId('hud-inventory-btn').click();
      await p.locator('.inv-btn.buy').first().click();
    },
    visible: ['.buy-confirm-modal'],
  },
  'окно: награда альбома': {
    url: '/',
    storage: { 'chess.album.rewards': { state: { claimed: [5, 10], queue: [10] }, version: 1 } },
    visible: ['.reward-modal .meta-ribbon', '.reward-acts'],
  },
  'окно: альбом': { url: '/', open: hud('hud-album-btn') },
  'окно: магазин': { url: '/', open: hud('brain-counter') },
  'окно: покупка монстра': {
    url: '/',
    storage: { 'chess.brains.v1': { state: { balance: 300 }, version: 0 } },
    open: async (p) => {
      await p.getByTestId('brain-counter').click();
      await p.getByRole('button', { name: /^Случайный монстр/ }).click();
    },
    visible: ['.shop-confirm-acts'],
  },
  'окно: профиль': { url: '/', open: (p) => p.locator('.guest').click() },
  'окно: вход': { url: '/', account: false, open: (p) => p.getByRole('button', { name: 'Войти в аккаунт' }).click() },
};

test.describe.configure({ mode: 'parallel' });

/** Список нарушений вёрстки. Пустой: всё на месте. */
const problems = (page: Page, visible: string[], tap: number) =>
  page.evaluate(
    ([visible, tap]) => {
      const found: string[] = [];
      const label = (el: Element) => (el.getAttribute('aria-label') || el.textContent || el.className).trim().slice(0, 30);
      const doc = document.documentElement;
      if (doc.scrollWidth > doc.clientWidth) found.push(`прокрутка вбок: ${doc.scrollWidth}px`);

      const dialog = [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].at(-1);
      if (dialog) {
        const box = dialog.getBoundingClientRect();
        if (box.top < -1 || box.bottom > innerHeight + 1) found.push(`окно не помещается: ${Math.round(box.top)}…${Math.round(box.bottom)}`);
      }
      for (const el of (dialog ?? document).querySelectorAll('button, a, input:not([type=radio]), .chip, .segment label')) {
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height || el.closest('.cb, .play-moves, .visually-hidden')) continue;
        if (box.left < -1 || box.right > innerWidth + 1) found.push(`за краем: ${label(el)}`);
        if (!el.matches('.btn, .chip, .segment label, .inv-btn, .task-cta, .shop-buy, .rv-tab')) continue;
        if (el.scrollWidth > el.clientWidth + 2) found.push(`текст не влез: ${label(el)}`);
        if (box.height < tap - 0.5) found.push(`мелко для пальца: ${label(el)} ${Math.round(box.height)}px`);
      }
      // Имена в сводке разбора не наезжают друг на друга.
      const [white, black] = [...document.querySelectorAll('.rv-pl .who')].map((el) => {
        return { box: el.getBoundingClientRect(), wide: [...el.querySelectorAll('span')].some((span) => span.getBoundingClientRect().width > el.getBoundingClientRect().width) };
      });
      if (white && black && (white.wide || black.wide || white.box.right > black.box.left)) found.push('имена в сводке разбора наезжают');
      // Фигуры превращения не мельче пальца и не за краем доски.
      const promo = document.querySelector('.promo-piece')?.getBoundingClientRect();
      if (promo && tap && promo.width < 44) found.push(`мелкая фигура превращения: ${Math.round(promo.width)}px`);
      if (promo && promo.right > document.querySelector('.cb')!.getBoundingClientRect().right) found.push('превращение за краем доски');
      for (const css of visible) {
        const box = document.querySelector(css)?.getBoundingClientRect();
        if (!box) found.push(`нет на экране: ${css}`);
        else if (box.top < -1 || box.bottom > innerHeight + 1) found.push(`нужна прокрутка: ${css} ${Math.round(box.top)}…${Math.round(box.bottom)}`);
      }
      return found;
    },
    [visible, tap] as const,
  );

for (const { name, width, height, mouse } of SIZES) {
  test(`вёрстка: ${name} (${width}×${height})`, async ({ browser, baseURL }) => {
    test.setTimeout(240_000);
    const report: Record<string, string[]> = {};
    for (const [title, screen] of Object.entries(SCREENS)) {
      const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: !mouse, isMobile: !mouse, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await mockApi(page, { kind: screen.kind, account: screen.account });
      if (screen.ai) {
        const save = JSON.stringify({ v: 1, level: 3, colorChoice: 'w', me: 'w', moves: screen.ai });
        await page.addInitScript((value) => localStorage.setItem('chess.ai', value), save);
      }
      for (const [key, value] of Object.entries(screen.storage ?? {}))
        await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(value)] as const);
      await page.goto(screen.url);
      await screen.open?.(page);
      const visible = [...(screen.visible ?? []), ...(title.startsWith('окно:') ? ['[role=dialog]'] : [])];
      // Экран дорисовывается после ответов сервера: ждём, пока нарушений не останется.
      await expect
        .poll(async () => (report[title] = await problems(page, visible, mouse ? 0 : width <= 600 ? 44 : 40)), { timeout: 4_000 })
        .toEqual([])
        .then(() => delete report[title], () => undefined);
      await context.close();
    }
    expect(report).toEqual({});
  });
}

/**
 * Главная с карточкой «Продолжить партию» (CHE-243): настройки партии помещаются в панель без прокрутки.
 * `rated` — помещается и с третьим режимом, «Рейтинговая игра».
 */
const RESUME_SIZES = [
  { width: 1707, height: 824, rated: true }, // окно из задачи: 2560×1440 при масштабе 150%
  { width: 1920, height: 1080, rated: true },
  { width: 1440, height: 900, rated: true },
  { width: 1440, height: 801, rated: true }, // сразу над компактными размерами (max-height: 800px)
  { width: 1366, height: 768, rated: true },
  { width: 1280, height: 720, rated: true },
  { width: 1024, height: 768, rated: true }, // задачи дня — строкой в панели
  { width: 1280, height: 850, rated: false },
  { width: 1366, height: 640, rated: false },
];

for (const { width, height, rated } of RESUME_SIZES) {
  test(`главная с незаконченной партией без прокрутки (${width}×${height})`, async ({ browser, baseURL }) => {
    for (const withRated of rated ? [false, true] : [false]) {
      const context = await browser.newContext({ baseURL, viewport: { width, height }, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await mockApi(page, { account: false, rated: withRated });
      await page.addInitScript(() =>
        localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] })),
      );
      await page.goto('/');
      await expect(page.getByTestId('resume-card')).toBeVisible();
      await expect(page.getByRole('radio', { name: 'Рейтинговая игра' })).toHaveCount(withRated ? 1 : 0);
      for (const mode of ['Против ИИ', 'С другом по ссылке', ...(withRated ? ['Рейтинговая игра'] : [])]) {
        await page.getByRole('radio', { name: mode }).click();
        await expect(page.getByRole('radio', { name: mode })).toBeChecked();
        await expect
          .poll(() => page.locator('.panel-body').evaluate((el) => el.scrollHeight - el.clientHeight), { message: `${mode}, рейтинговый режим: ${withRated}` })
          .toBeLessThanOrEqual(0);
      }
      await context.close();
    }
  });
}

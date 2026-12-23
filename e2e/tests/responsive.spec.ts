import { expect, test, type Page } from '@playwright/test';
import { FRIEND_ID, GAME_ID, mockApi, type GameKind } from './mockApi';

/**
 * Вёрстка на телефонах, планшетах и десктопе (CHE-234): все экраны и окна на семи размерах.
 * Ничего не уезжает за край, текст кнопок не обрезан, окна помещаются, кнопки партии видны без прокрутки,
 * на сенсорных экранах нажимаемое не ниже 40px. Раскладки описаны в docs/design/responsive.md.
 */
const SIZES = [
  { name: 'телефон 320', width: 320, height: 568 },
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
  open?: (page: Page) => Promise<unknown>;
  /** Что должно быть видно целиком без прокрутки. */
  visible?: string[];
}
const hud = (id: string) => (page: Page) => page.getByTestId(id).click();

const SCREENS: Record<string, Screen> = {
  'главная': { url: '/', account: false, visible: ['.panel-foot .btn.primary'] },
  'настройка ИИ': { url: '/ai', visible: ['.panel-foot .btn.primary'] },
  'партия с ИИ': { url: '/ai', ai: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], visible: ['.cb', '.actions'] },
  'сдаться': { url: '/ai', ai: ['e2e4', 'e7e5'], open: (p) => p.getByRole('button', { name: 'Сдаться' }).click() },
  'приглашение': { url: `/play/${GAME_ID}`, kind: 'waiting' },
  'онлайн': { url: `/play/${GAME_ID}`, kind: 'active', visible: ['.cb', '.actions', '.plate-row.top', '.plate-row.bottom .plate'] },
  'предложение ничьей': { url: `/play/${GAME_ID}`, kind: 'offer', visible: ['.play-offer', '.actions'] },
  'итог партии': { url: `/play/${GAME_ID}`, kind: 'finished', visible: ['.result .btn.primary'] },
  'создание ссылки': { url: '/play' },
  'друзья': { url: '/friends' },
  'игрок': { url: `/player/${FRIEND_ID}` },
  'профиль': { url: '/profile' },
  'аккаунт': { url: '/profile/account' },
  'задача дня': { url: '/tasks' },
  'о проекте': { url: '/about' },
  'приватность': { url: '/privacy' },
  'окно: бонус': { url: '/', open: hud('hud-daily-btn') },
  'окно: задачи': { url: '/', open: hud('hud-tasks-btn') },
  'окно: инвентарь': { url: '/', open: hud('hud-inventory-btn') },
  'окно: альбом': { url: '/', open: hud('hud-album-btn') },
  'окно: магазин': { url: '/', open: hud('brain-counter') },
  'окно: профиль': { url: '/', open: (p) => p.locator('.guest').click() },
  'окно: вход': { url: '/', account: false, open: (p) => p.getByRole('button', { name: 'Войти в аккаунт' }).click() },
};

test.describe.configure({ mode: 'parallel' });

/** Список нарушений вёрстки. Пустой: всё на месте. */
const problems = (page: Page, visible: string[], touch: boolean) =>
  page.evaluate(
    ([visible, touch]) => {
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
        if (touch && box.height < 39.5) found.push(`мелко для пальца: ${label(el)} ${Math.round(box.height)}px`);
      }
      for (const css of visible) {
        const box = document.querySelector(css)?.getBoundingClientRect();
        if (!box) found.push(`нет на экране: ${css}`);
        else if (box.top < -1 || box.bottom > innerHeight + 1) found.push(`нужна прокрутка: ${css} ${Math.round(box.top)}…${Math.round(box.bottom)}`);
      }
      return found;
    },
    [visible, touch] as const,
  );

for (const { name, width, height, mouse } of SIZES) {
  test(`вёрстка: ${name} (${width}×${height})`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const report: Record<string, string[]> = {};
    for (const [title, screen] of Object.entries(SCREENS)) {
      const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: !mouse, isMobile: !mouse, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await mockApi(page, { kind: screen.kind, account: screen.account });
      if (screen.ai) {
        const save = JSON.stringify({ v: 1, level: 3, colorChoice: 'w', me: 'w', moves: screen.ai });
        await page.addInitScript((value) => localStorage.setItem('chess.ai', value), save);
      }
      await page.goto(screen.url);
      await screen.open?.(page);
      const visible = screen.visible ?? [];
      // Экран дорисовывается после ответов сервера: ждём, пока нарушений не останется.
      await expect
        .poll(async () => (report[title] = await problems(page, visible, !mouse)), { timeout: 4_000 })
        .toEqual([])
        .then(() => delete report[title], () => undefined);
      await context.close();
    }
    expect(report).toEqual({});
  });
}

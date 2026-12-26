import { expect, test, type Page } from '@playwright/test';
import { GAME_ID, mockApi, type GameKind } from './mockApi';

/**
 * Кнопки и иконки (CHE-274, docs/design/home.md): у отдельной иконки и крестика область касания 44×44,
 * соседние не пересекаются, название русское; ни одно состояние не сдвигает раскладку.
 */
const SIZES = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
  { width: 667, height: 375 },
  { width: 820, height: 1180 },
  { width: 1366, height: 768, mouse: true },
];

interface Screen {
  url: string;
  kind?: GameKind;
  account?: boolean;
  ai?: string[];
  storage?: Record<string, unknown>;
  open?: (page: Page) => Promise<unknown>;
}
const click = (id: string) => (page: Page) => page.getByTestId(id).click();
const AI = ['e2e4', 'e7e5', 'g1f3', 'b8c6'];

const result = async (page: Page) => {
  const strip = page.locator('.ph-strip');
  await page.locator('.result').or(strip).waitFor();
  if (await strip.isVisible()) await strip.getByRole('button', { name: 'Итоги и разбор' }).click();
};
const review = async (page: Page) => {
  await result(page);
  await page.getByRole('button', { name: /Разобрать|Разбор/ }).first().click();
  await page.getByTestId('review-start').click();
};

const SCREENS: Record<string, Screen> = {
  'главная': { url: '/', ai: AI },
  'партия с ИИ': { url: '/ai', ai: AI },
  'сдаться': {
    url: '/ai',
    ai: AI,
    open: async (p) => {
      const more = p.locator('.ph-bar').getByRole('button', { name: 'Ещё' });
      await p.locator('.actions').or(more).first().waitFor();
      if (await more.isVisible()) await more.click();
      await p.getByRole('button', { name: 'Сдаться' }).click();
    },
  },
  // Самый длинный баланс: на маленьком телефоне боком счётчик стоит вплотную к «Друзьям».
  'партия онлайн': { url: `/play/${GAME_ID}`, kind: 'active', storage: { 'chess.brains.v1': { state: { balance: 12345 }, version: 0 } } },
  'итог': { url: `/play/${GAME_ID}`, kind: 'finished', open: result },
  'разбор': { url: `/play/${GAME_ID}`, kind: 'finished', open: review },
  'магазин': { url: '/', open: click('brain-counter') },
  'подарок дня': { url: '/', open: click('hud-daily-btn') },
  'задача дня': { url: '/', open: click('hud-tasks-btn') },
  'инвентарь': { url: '/', open: click('hud-inventory-btn') },
  'альбом': { url: '/', open: click('hud-album-btn') },
  'профиль': { url: '/', open: (p) => p.locator('.guest').click() },
  'история': { url: '/profile' },
};

async function open(page: Page, screen: Screen) {
  await mockApi(page, { kind: screen.kind, account: screen.account });
  if (screen.ai) {
    const save = JSON.stringify({ v: 1, level: 3, colorChoice: 'w', me: 'w', moves: screen.ai });
    await page.addInitScript((value) => localStorage.setItem('chess.ai', value), save);
  }
  for (const [key, value] of Object.entries(screen.storage ?? {}))
    await page.addInitScript(([k, v]) => localStorage.setItem(k, v), [key, JSON.stringify(value)] as const);
  await page.goto(screen.url);
  await page.locator('.panel:visible, .ph-head:visible').first().waitFor();
  await screen.open?.(page);
}

/** Иконки без подписи на верхнем окне или экране: сколько проверено и что не так. */
const checkIcons = (page: Page) =>
  page.evaluate(() => {
    const wrong: string[] = [];
    let checked = 0;
    const text = (el: Element) => {
      const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
      let all = '';
      while (walker.nextNode()) {
        const parent = walker.currentNode.parentElement!;
        if (!parent.closest('.visually-hidden, [aria-hidden]') && parent.checkVisibility()) all += walker.currentNode.textContent;
      }
      return all.trim();
    };
    const root = [...document.querySelectorAll('[role=dialog], [role=alertdialog]')].at(-1) ?? document;
    for (const el of root.querySelectorAll<HTMLElement>('button, a')) {
      // Клетки доски и точки графика — не отдельные иконки: у них своя сетка, тот же ход открывает список.
      if (el.closest('.cb, .rv-graph') || !el.checkVisibility({ visibilityProperty: true }) || text(el)) continue;
      const name = el.getAttribute('aria-label') ?? '';
      if (!/[а-яё]/i.test(name) || /[a-z]{3}/i.test(name.replace(/ChessBerry|Максимилиан.*/, ''))) wrong.push(`нет русского названия: ${name || el.className}`);
      el.scrollIntoView({ block: 'center', behavior: 'instant' });
      const box = el.getBoundingClientRect();
      if (!box.width) continue;
      checked += 1;
      // Идём от центра, пока нажатие попадает в эту же кнопку. Точка принадлежит одной кнопке, поэтому зоны не пересекаются.
      const [cx, cy] = [box.left + box.width / 2, box.top + box.height / 2];
      const reach = (dx: number, dy: number) => {
        let n = 0;
        while (n < 60 && document.elementFromPoint(cx + dx * (n + 0.5), cy + dy * (n + 0.5))?.closest('button, a, label, input') === el) n += 0.5;
        return n;
      };
      const [w, h] = [reach(-1, 0) + reach(1, 0), reach(0, -1) + reach(0, 1)];
      if (w < 43 || h < 43) wrong.push(`${name || el.className}: ${w}×${h}`); // 1px — шаг измерения
    }
    const [head, actions] = ['.panel-head', '.head-actions'].map((css) => document.querySelector(css)?.getBoundingClientRect());
    if (head && actions?.width && actions.right > head.right - 3) wrong.push('иконки шапки вылезли за панель');
    return { checked, wrong };
  });

for (const { width, height, mouse } of SIZES) {
  test(`иконки: 44×44, без пересечений, русские названия (${width}×${height})`, async ({ browser, baseURL }) => {
    test.setTimeout(240_000);
    const report: Record<string, string[]> = {};
    for (const [title, screen] of Object.entries(SCREENS)) {
      const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: !mouse, isMobile: !mouse, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await open(page, screen);
      await expect
        .poll(async () => {
          const { checked, wrong } = await checkIcons(page);
          return (report[title] = checked ? wrong : ['иконок нет']);
        }, { timeout: 4_000 })
        .toEqual([])
        .then(() => delete report[title], () => undefined);
      await context.close();
    }
    expect(report).toEqual({});
  });
}

/** Все состояния на настоящих кнопках: вид меняется, раскладка — нет. */
const STATES: Record<string, { screen: Screen; buttons: string[] }> = {
  'главная': { screen: { url: '/', ai: AI }, buttons: ['.panel-foot .btn.primary', '.resume-card .btn', '.level-step:not(:disabled)'] },
  'партия': { screen: { url: '/ai', ai: AI }, buttons: ['.actions .btn:not(:disabled)', '.actions .btn.icon'] },
  'сдаться': { screen: SCREENS['сдаться']!, buttons: ['.resign-modal .btn.primary', '.resign-modal .btn.danger'] },
  'магазин': {
    screen: { url: '/', storage: { 'chess.brains.v1': { state: { balance: 300 }, version: 0 } }, open: click('brain-counter') },
    buttons: ['.shop-pack.monster .btn.buy'],
  },
  'инвентарь': { screen: SCREENS['инвентарь']!, buttons: ['.inv-btn.buy', '.inv-btn.preview', '.inv-foot .btn'] },
  'итог': { screen: SCREENS['итог']!, buttons: ['.acts .btn.primary', '.acts .btn:not(.primary)'] },
};

for (const { width, height } of [{ width: 390, height: 844 }, { width: 1280, height: 720 }]) {
  test(`состояния кнопок не сдвигают раскладку (${width}×${height})`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    for (const [title, { screen, buttons }] of Object.entries(STATES)) {
      const page = await browser.newPage({ baseURL, viewport: { width, height }, reducedMotion: 'reduce' });
      await open(page, screen);
      // offset* не учитывает transform: нажатая кнопка опускается, но соседей не двигает.
      const layout = () =>
        page.evaluate(() => [...document.querySelectorAll<HTMLElement>('.btn, .panel, .modal, .result')].map((el) => [el.offsetLeft, el.offsetTop, el.offsetWidth, el.offsetHeight].join()));
      for (const css of buttons) {
        const button = page.locator(css).filter({ visible: true }).first();
        if (!(await button.count()) && width < 600) continue; // на телефоне у партии свои кнопки
        await button.scrollIntoViewIfNeeded();
        const look = () =>
          button.evaluate((el) => {
            const s = getComputedStyle(el);
            return { back: s.backgroundImage + s.backgroundColor, transform: s.transform, ink: s.color, outline: `${s.outlineStyle} ${s.outlineWidth}`, spin: getComputedStyle(el, '::after').content };
          });
        await page.mouse.move(0, 0);
        const [before, calm] = [await layout(), await look()];
        const same = async (state: string) => expect(await layout(), `${title}, ${css}: ${state}`).toEqual(before);

        await button.hover();
        await expect.poll(async () => (await look()).back, { message: `${title}, ${css}: наведение` }).not.toBe(calm.back);
        await same('наведение');
        await page.mouse.down();
        await expect.poll(async () => (await look()).transform, { message: `${title}, ${css}: нажатие` }).not.toBe(calm.transform);
        await same('нажатие');
        await page.mouse.move(0, 0);
        await page.mouse.up();
        await page.keyboard.press('Shift'); // последним был не указатель, а клавиатура
        await button.evaluate((el: HTMLElement) => el.focus());
        expect((await look()).outline, `${title}, ${css}: фокус`).toBe('solid 3px');
        await same('фокус');
        await button.evaluate((el: HTMLButtonElement) => el.setAttribute('aria-busy', 'true'));
        expect(await look(), `${title}, ${css}: ожидание`).toMatchObject({ spin: '""', ink: 'rgba(0, 0, 0, 0)' });
        await same('ожидание');
        await button.evaluate((el: HTMLButtonElement) => {
          el.removeAttribute('aria-busy');
          el.setAttribute('aria-disabled', 'true');
        });
        expect((await look()).ink, `${title}, ${css}: недоступна`).toBe('rgb(87, 90, 112)');
        await same('недоступна');
        await button.evaluate((el) => el.removeAttribute('aria-disabled'));
      }
      await page.close();
    }
  });
}

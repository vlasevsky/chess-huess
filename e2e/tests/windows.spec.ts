import { expect, test, type Browser, type Page } from '@playwright/test';
import { GAME_ID, mockApi } from './mockApi';

/**
 * Общий каркас окон (CHE-275, docs/design/windows.md): крестик достижим, Tab не уходит, Esc закрывает одно верхнее окно,
 * первое окно переживает второе, закрытие не покупает и не сдаёт, подарок дня начисляется один раз. Сервер не нужен.
 */
const SIZES = [[320, 568], [390, 844], [844, 390], [1440, 900]] as const;

const state = (value: object, version = 0) => JSON.stringify({ state: value, version });
const brains = (balance: number) => ({ 'chess.brains.v1': state({ balance }) });
const AI = { 'chess.ai': JSON.stringify({ v: 1, level: 3, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] }) };

interface Window {
  name: string | RegExp;
  url?: string;
  account?: boolean;
  storage?: Record<string, string>;
  open: (page: Page) => Promise<unknown>;
  /** Где фокус сразу после открытия; без этого — на крестике. */
  focus?: string | RegExp;
  /** Окно открыто поверх другого: после Esc видно его. */
  below?: string;
  /** Есть только на телефоне стоя. */
  phone?: boolean;
}
const inventory = (p: Page) => p.getByTestId('hud-inventory-btn').click();
const shop = (p: Page) => p.getByTestId('brain-counter').click();
const buySkin = async (p: Page) => {
  await inventory(p);
  await p.locator('.inv-btn.buy').first().click();
};

const WINDOWS: Record<string, Window> = {
  daily: { name: 'Подарок дня', open: (p) => p.getByTestId('hud-daily-btn').click(), focus: 'Забрать награду' },
  'daily-monster': {
    name: 'Подарок дня',
    storage: { 'chess.dailyBonus': state({ streakDay: 7, lastClaimDate: null }, 1) },
    open: async (p) => {
      await p.getByTestId('hud-daily-btn').click();
      await p.getByRole('button', { name: 'Забрать награду' }).click();
      await p.getByTestId('album-new').waitFor();
    },
    focus: 'Закрыть',
  },
  tasks: { name: 'Задача дня', open: (p) => p.getByTestId('hud-tasks-btn').click() },
  inventory: { name: 'Инвентарь', open: inventory },
  'buy-skin': { name: 'Вы уверены?', storage: brains(500), open: buySkin, focus: '✕ Нет', below: 'Инвентарь' },
  'buy-skin-short': { name: 'Вы уверены?', storage: brains(5), open: buySkin, focus: '✕ Нет', below: 'Инвентарь' },
  album: { name: 'Альбом коллекции монстров', open: (p) => p.getByTestId('hud-album-btn').click() },
  reward: {
    name: 'НАГРАДА АЛЬБОМА',
    storage: { 'chess.album.rewards': state({ claimed: [5, 10], queue: [10] }, 1) },
    open: (p) => p.getByTestId('album-reward').waitFor(),
    focus: 'Забрать',
  },
  shop: { name: 'Магазин мозгов', open: shop },
  'buy-monster': {
    name: 'Случайный монстр',
    storage: brains(300),
    open: async (p) => {
      await shop(p);
      await p.getByRole('button', { name: /^Случайный монстр/ }).click();
    },
    focus: 'Отмена',
    below: 'Магазин мозгов',
  },
  profile: { name: 'Профиль и настройки', open: (p) => p.locator('.guest').click() },
  auth: {
    name: 'Создать аккаунт',
    account: false,
    open: async (p) => {
      await p.locator('.guest').click();
      await p.getByRole('button', { name: 'Создать аккаунт' }).click();
    },
    below: 'Профиль и настройки',
  },
  question: { name: 'Начать новую партию?', storage: AI, open: (p) => p.locator('.panel-foot .btn.primary').click(), focus: 'Нет' },
  resign: {
    name: 'Сдаться?',
    url: '/ai',
    storage: AI,
    open: async (p) => {
      const more = p.locator('.ph-bar').getByRole('button', { name: 'Ещё' });
      await p.locator('.actions, .ph-bar').first().waitFor();
      if (await more.isVisible()) await more.click();
      await p.getByRole('button', { name: 'Сдаться' }).click();
    },
    focus: 'Продолжить игру',
  },
  more: { name: 'Ещё', url: '/ai', storage: AI, open: (p) => p.locator('.ph-bar').getByRole('button', { name: 'Ещё' }).click(), phone: true },
  share: {
    name: 'Карточка итогов',
    url: `/play/${GAME_ID}`,
    open: async (p) => {
      const strip = p.locator('.ph-strip');
      await p.locator('.result').or(strip).waitFor();
      if (await strip.isVisible()) await strip.getByRole('button', { name: 'Итоги и разбор' }).click();
      await p.getByRole('button', { name: /Разобрать|Разбор/ }).first().click();
      if (!(await p.locator('.ph-summary').isVisible())) await p.getByTestId('review-start').click();
      await p.getByRole('button', { name: 'Поделиться карточкой' }).click();
    },
  },
};

async function start(browser: Browser, baseURL: string | undefined, [width, height]: readonly [number, number], win: Partial<Window> = {}) {
  const mouse = width > 1000;
  const context = await browser.newContext({
    baseURL, viewport: { width, height }, hasTouch: !mouse, isMobile: !mouse, reducedMotion: 'reduce', deviceScaleFactor: process.env.E2E_SHOTS ? 2 : 1,
  });
  const page = await context.newPage();
  await mockApi(page, { kind: 'finished', account: win.account ?? true });
  await page.addInitScript((saved) => {
    for (const [key, value] of Object.entries(saved)) if (!localStorage.getItem(key)) localStorage.setItem(key, value);
  }, win.storage ?? {});
  await page.goto(win.url ?? '/');
  return page;
}
const focusInside = (page: Page) => page.evaluate(() => [...document.querySelectorAll('[aria-modal=true]')].at(-1)!.contains(document.activeElement));
const balance = (page: Page) => page.locator('.brain-val');

for (const size of SIZES) {
  test(`каждое окно на ${size[0]}×${size[1]}: крестик, фокус, Tab и Esc`, async ({ browser, baseURL }) => {
    test.setTimeout(240_000);
    for (const [id, win] of Object.entries(WINDOWS)) {
      if (win.phone && (size[0] > 600 || size[1] <= 500)) continue;
      await test.step(id, async () => {
        const page = await start(browser, baseURL, size, win);
        await win.open(page);
        const dialog = page.locator('[aria-modal=true]').last();
        await expect(dialog).toHaveAccessibleName(win.name);
        const close = dialog.locator('[data-modal-close]');
        await expect(win.focus ? dialog.getByText(win.focus, { exact: true }).last() : close).toBeFocused();

        // Крестик целиком на экране, палец попадает в него, а не в то, что сверху.
        const cross = () =>
          close.evaluate((el: HTMLElement) => {
            const b = el.getBoundingClientRect();
            const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
            return { inside: b.top >= 0 && b.left >= 0 && b.right <= innerWidth && b.bottom <= innerHeight, hit: el.contains(hit) };
          });
        await expect.poll(cross).toEqual({ inside: true, hit: true }); // меню снизу ещё выезжает
        expect(await close.evaluate((el: HTMLElement) => el.offsetWidth)).toBeGreaterThanOrEqual(size[0] > 1000 ? 38 : 40);
        if (process.env.E2E_SHOTS) {
          await page.waitForTimeout(400);
          await page.screenshot({ path: `screenshots/window-${size[0]}x${size[1]}-${id}.png` });
        }

        for (const keys of ['Tab', 'Shift+Tab']) {
          const stops = await dialog.locator('button, a[href], input').count();
          for (let i = 0; i < stops + 2; i++) {
            await page.keyboard.press(keys);
            expect(await focusInside(page), `${keys} №${i + 1}`).toBe(true);
          }
        }

        // Esc работает, даже если фокус потерялся.
        await page.evaluate(() => (document.activeElement as HTMLElement).blur());
        await page.keyboard.press('Escape');
        const left = page.locator('[aria-modal=true]');
        await expect(left).toHaveCount(win.below ? 1 : 0);
        if (win.below) await expect(left).toHaveAccessibleName(win.below);
        // Фокус — у того, кто открыл; окно, открывшееся само, возвращать некуда.
        if (id !== 'reward') expect(await page.evaluate(() => document.activeElement !== document.body), 'фокус вернулся').toBe(true);
        await page.context().close();
      });
    }
  });
}

test('фокус возвращается ровно на ту кнопку, что открыла окно', async ({ browser, baseURL }) => {
  const page = await start(browser, baseURL, SIZES[3], { storage: brains(500) });
  await buySkin(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.inv-btn.buy').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('hud-inventory-btn')).toBeFocused();
  await page.context().close();
});

for (const size of [SIZES[0], SIZES[2]]) {
  test(`${size[0]}×${size[1]}: инвентарь переживает вопрос, магазин и альбом`, async ({ browser, baseURL }) => {
    const page = await start(browser, baseURL, size, { storage: brains(5) });
    await inventory(page);
    await page.getByRole('tab', { name: 'Фигуры' }).click();
    await page.locator('.inv-btn.preview').first().click();
    const buy = page.locator('.inv-btn.buy').last();
    await buy.scrollIntoViewIfNeeded();
    const scrolled = await page.locator('.inv-grid').evaluate((el) => el.scrollTop);
    expect(scrolled).toBeGreaterThan(0);
    await buy.click();
    await page.getByRole('button', { name: 'Пополнить мозги' }).click();
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Магазин мозгов');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Вы уверены?');
    await page.keyboard.press('Escape');
    const same = async () => {
      await expect(page.getByRole('tab', { name: 'Фигуры' })).toHaveAttribute('aria-selected', 'true');
      await expect(page.getByTestId('inv-summary')).toContainText('Примерка');
      expect(await page.locator('.inv-grid').evaluate((el) => el.scrollTop)).toBe(scrolled);
    };
    await same();
    await page.locator('.inv-btn.album').evaluate((el: HTMLElement) => el.click());
    await expect(page.getByRole('dialog')).toHaveAccessibleName('Альбом коллекции монстров');
    await page.keyboard.press('Escape');
    await same();
    await expect(balance(page)).toHaveText('5');
    await page.context().close();
  });
}

test('профиль: набранный ник переживает окно входа', async ({ browser, baseURL }) => {
  const page = await start(browser, baseURL, SIZES[1], { account: false });
  await page.locator('.guest').click();
  await page.getByLabel('Ник', { exact: true }).fill('Плут');
  await page.getByRole('dialog').getByRole('button', { name: 'Войти' }).click();
  await page.getByRole('dialog', { name: 'Войти' }).getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.getByLabel('Ник', { exact: true })).toHaveValue('Плут');
  await page.context().close();
});

test('крестик, Esc и клик мимо не покупают и не сдают', async ({ browser, baseURL }) => {
  const ways: ((p: Page) => Promise<unknown>)[] = [
    (p) => p.keyboard.press('Escape'),
    (p) => p.locator('[data-modal-close]').last().click(),
    (p) => p.mouse.click(5, 5),
  ];
  for (const id of ['buy-skin', 'buy-monster', 'resign'] as const) {
    const win = WINDOWS[id]!;
    for (const way of ways) {
      const page = await start(browser, baseURL, SIZES[3], { ...win, storage: { ...win.storage, ...brains(300) } });
      await win.open(page);
      await way(page);
      await expect(page.locator('[aria-modal=true]')).toHaveCount(win.below ? 1 : 0);
      if (id === 'resign') await expect(page.getByRole('button', { name: 'Сдаться' })).toBeFocused();
      await expect(balance(page)).toHaveText('300');
      await expect(page.locator('.result')).toHaveCount(0);
      await page.context().close();
    }
  }
});

test('подарок дня открылся сам: сказано про выдачу при закрытии, начисление одно (CHE-160)', async ({ browser, baseURL }) => {
  for (const way of ['Escape', 'cross', 'outside'] as const) {
    const page = await start(browser, baseURL, SIZES[3], { storage: brains(50) });
    // Под автотестом окно само не открывается: возвращаем поведение живого браузера.
    await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }));
    await page.reload();
    const gift = page.getByRole('dialog', { name: 'Подарок дня' });
    await expect(gift).toBeVisible();
    await expect(gift).toHaveAccessibleDescription('Подарок начислится и при закрытии');
    await expect(gift.getByText('Подарок начислится и при закрытии')).toBeInViewport({ ratio: 1 });
    if (way === 'Escape') {
      await page.keyboard.press('Escape');
      await page.keyboard.press('Escape');
    } else if (way === 'cross') await gift.getByRole('button', { name: 'Закрыть' }).dblclick();
    else await page.mouse.dblclick(5, 5);
    await expect(gift).toHaveCount(0);
    await expect(page.getByTestId('daily-hud-toast')).toHaveText('Получено +5 мозгов');
    await expect(balance(page)).toHaveText('55');
    await page.getByTestId('hud-daily-btn').click();
    await expect(gift).toHaveAccessibleDescription('');
    await page.keyboard.press('Escape');
    await expect(balance(page)).toHaveText('55');
    await page.reload();
    await expect(balance(page)).toHaveText('55');
    await expect(gift).toHaveCount(0);
    await page.context().close();
  }
});

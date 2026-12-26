import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { GAME_ID, mockApi } from './mockApi';

/**
 * Иллюстрации состояний (CHE-270): пустая история, пустые друзья, ожидание, цели выполнены, разбор завершён, нет связи.
 * У состояния одна картинка, она декоративная, загружена только она, а кнопка видна без прокрутки вбок.
 * Сервер не нужен. Скриншоты: `E2E_SHOTS=папка`.
 */
test.use({ ...NO_WEBGL });

const SIZES = [
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];

interface State {
  /** Файл из `theme/states/`. */
  art: string;
  setup: (page: Page) => Promise<void>;
  open?: (page: Page) => Promise<void>;
  url: string;
  status: string | RegExp;
  action: string;
  /** Рисунок уступил место: `phone` — на всех телефонах, `320` — только на самом маленьком. */
  noArt?: 'phone' | '320';
}

const json = (page: Page, path: string, body: unknown) => page.route(`**/api/v1${path}`, (r) => r.fulfill({ json: body }));
/** Браузер сообщил, что сети нет. Канал партии открывается чуть позже экрана, поэтому повторяем. */
const loseConnection = (page: Page) =>
  expect(async () => {
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(page.getByText('Соединение потеряно, переподключаемся…').first()).toBeVisible({ timeout: 300 });
  }).toPass();

/** Обе цели дня выполнены; `claimed` — какие награды забраны. */
const goals = (claimed: string[]) => async (page: Page) => {
  await mockApi(page, { account: false });
  await page.addInitScript((ids) => {
    const d = new Date();
    const date = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
    localStorage.setItem('chess.dailyBonus', JSON.stringify({ state: { streakDay: 2, lastClaimDate: date }, version: 1 }));
    localStorage.setItem('chess.dailyQuests', JSON.stringify({ state: { date, done: ['win', 'friend'], claimed: ids }, version: 1 }));
  }, claimed);
};

const search = async (page: Page) => {
  await page.getByRole('radio', { name: 'Рейтинговая игра' }).click();
  await page.getByRole('button', { name: 'Найти соперника' }).click();
  await page.getByTestId('search').waitFor();
};

const STATES: Record<string, State> = {
  history: {
    art: 'history',
    setup: async (page) => {
      await mockApi(page);
      await json(page, '/me/games*', { items: [], nextCursor: null });
      const none = { wins: 0, draws: 0, losses: 0 };
      await json(page, '/me/stats', { online: none, vsAi: none });
    },
    url: '/profile',
    status: 'Сыгранных партий пока нет',
    action: 'Сыграть',
  },
  friends: {
    art: 'friends',
    setup: async (page) => {
      await mockApi(page);
      await json(page, '/me/friends', { friends: [], incoming: [], outgoing: [], blocked: [], challenges: [] });
    },
    url: '/friends',
    status: 'Пока никого',
    action: 'Пригласить друга',
    noArt: '320',
  },
  waiting: { art: 'waiting', setup: (page) => mockApi(page, { kind: 'waiting' }), url: `/play/${GAME_ID}`, status: 'Ждём, пока друг примет вызов', action: 'Отменить приглашение' },
  search: { art: 'waiting', setup: (page) => mockApi(page), url: '/', open: search, status: /Ищем соперника/, action: 'Отменить поиск' },
  'goals-left': {
    art: 'goals',
    setup: goals(['win']),
    url: '/',
    open: async (page) => {
      await expect(page.getByTestId('daily-quests')).toContainText('2/2');
      const toggle = page.getByRole('button', { name: /Цели дня/ });
      if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
    },
    status: /Осталось забрать: \+5/,
    action: 'Забрать',
  },
  'goals-all': {
    art: 'goals',
    setup: goals(['win', 'friend']),
    url: '/',
    open: async (page) => {
      await expect(page.getByTestId('daily-quests')).toContainText('2/2');
      const toggle = page.getByRole('button', { name: /Цели дня/ });
      if ((await toggle.isVisible()) && (await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click();
    },
    status: 'Всё получено',
    action: 'Начать партию',
  },
  review: {
    art: 'review',
    setup: (page) => mockApi(page, { kind: 'finished' }),
    url: `/play/${GAME_ID}`,
    open: async (page) => {
      const strip = page.locator('.ph-strip');
      await page.locator('.result').or(strip).waitFor();
      if (await strip.isVisible()) await strip.getByRole('button', { name: 'Итоги и разбор' }).click();
      await page.getByRole('button', { name: /Разобрать|Разбор/ }).first().click();
      await expect(page.getByTestId('review-start')).toBeEnabled({ timeout: 60_000 });
      await page.getByTestId('review-start').click();
      await page.keyboard.press('End');
      await expect(page.getByTestId('review-next')).toHaveText('Завершить разбор');
      await page.getByTestId('review-next').click();
    },
    status: 'Разбор завершён',
    action: 'Вернуться к партии',
  },
  'offline-error': {
    art: 'offline',
    setup: async (page) => {
      await mockApi(page);
      await page.route(`**/api/v1/games/${GAME_ID}`, (r) => r.abort());
    },
    url: `/play/${GAME_ID}`,
    status: 'Нет связи с сервером',
    action: 'Повторить',
  },
  'offline-search': {
    art: 'offline',
    setup: (page) => mockApi(page),
    url: '/',
    open: async (page) => {
      await search(page);
      await loseConnection(page);
    },
    status: 'Соединение потеряно, переподключаемся…',
    action: 'Отменить поиск',
  },
  'offline-game': {
    art: 'offline',
    setup: (page) => mockApi(page, { kind: 'active' }),
    url: `/play/${GAME_ID}`,
    open: async (page) => {
      await page.locator('.cb').waitFor();
      await loseConnection(page);
    },
    status: 'Соединение потеряно, переподключаемся…',
    action: 'Ничья',
    noArt: 'phone',
  },
};

test.describe.configure({ mode: 'parallel' });

for (const size of SIZES) {
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size });
    for (const [name, s] of Object.entries(STATES)) {
      test(name, async ({ page }) => {
        test.setTimeout(120_000);
        page.setDefaultTimeout(15_000);
        const loaded = new Set<string>();
        page.on('request', (r) => {
          const file = /theme\/states\/(\w+)\.webp/.exec(r.url());
          if (file) loaded.add(file[1]!);
        });
        await s.setup(page);
        await page.goto(s.url);
        await page.addStyleTag({ content: 'nextjs-portal { pointer-events: none !important; visibility: hidden !important; }' }).catch(() => undefined);
        await s.open?.(page);
        const shots = process.env.E2E_SHOTS;
        if (shots) {
          await page.waitForTimeout(700);
          await page.screenshot({ path: `${shots}/${name}-${size.width}.png` });
        }
        if (process.env.E2E_BEFORE) return;
        await expect(page.getByText(s.status).filter({ visible: true }).first()).toBeVisible();
        const art = page.locator('.state-art:visible');
        if (s.noArt && size.width <= (s.noArt === '320' ? 320 : 600)) {
          await expect(art).toHaveCount(0);
          expect([...loaded]).toEqual([]);
        } else {
          await expect(art).toHaveCount(1);
          await expect(art).toHaveAttribute('src', `/assets/theme/states/${s.art}.webp`);
          await expect(art).toHaveAttribute('alt', '');
          await expect.poll(() => art.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(512);
          // Лишних рисунков нет. Там, где связь может пропасть, заранее запасён только «нет связи».
          const extra = [...loaded].filter((file) => file !== s.art);
          const allowed = name.includes('search') ? ['offline', 'waiting'] : [];
          expect(extra.filter((file) => !allowed.includes(file))).toEqual([]);
        }
        // Главное действие на экране, рисунок его не вытеснил. «Отменить приглашение» и награды и раньше были ниже края.
        const action = page.getByRole('button', { name: s.action, exact: true }).or(page.getByRole('link', { name: s.action, exact: true })).first();
        if (name === 'waiting' || name === 'goals-left') await action.scrollIntoViewIfNeeded();
        await expect(action).toBeInViewport({ ratio: 1 });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      });
    }
  });
}

test('сеть пропала посреди партии: рисунок загружен заранее, доска открыта, клетки ничем не закрыты', async ({ page, context }) => {
  await mockApi(page, { kind: 'active' });
  // STOMP отвечает на вход: партия онлайн.
  await page.routeWebSocket(/\/ws$/, (ws) => ws.onMessage((m) => {
    if (String(m).startsWith('CONNECT')) ws.send('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0');
  }));
  const stored = page.waitForResponse(/theme\/states\/offline\.webp/);
  await page.goto(`/play/${GAME_ID}`);
  await stored;
  await expect(page.locator('.state-art')).toHaveCount(0);
  await context.setOffline(true);
  const art = page.locator('.state-art');
  await expect(art).toBeVisible();
  await expect.poll(() => art.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBe(512);
  await expect(page.locator('.offline-note')).toContainText('Соединение потеряно');
  await expect(page.getByRole('status').filter({ hasText: 'переподключаемся' })).toHaveCount(1);
  const board = (await page.locator('.cb').boundingBox())!;
  expect((await art.boundingBox())!.x).toBeGreaterThanOrEqual(board.x + board.width);
  expect((await page.locator('.banner').boundingBox())!.width).toBeLessThanOrEqual(6);
});

test('ошибка загрузки не похожа на пустую историю и пустых друзей', async ({ page }) => {
  await mockApi(page);
  await page.route('**/api/v1/me/games*', (r) => r.abort());
  await page.route('**/api/v1/me/friends', (r) => r.abort());
  await page.goto('/profile');
  await expect(page.getByText('Не удалось загрузить историю')).toBeVisible();
  await expect(page.getByText('Сыгранных партий пока нет')).toHaveCount(0);
  await expect(page.locator('.state-art')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Играть', exact: true })).toBeVisible();
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/error-history.png` });
  await page.goto('/friends');
  await expect(page.getByText('Не удалось загрузить друзей')).toBeVisible();
  await expect(page.getByText('Пока никого')).toHaveCount(0);
  await expect(page.locator('.state-art')).toHaveCount(0);
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `${process.env.E2E_SHOTS}/error-friends.png` });
});

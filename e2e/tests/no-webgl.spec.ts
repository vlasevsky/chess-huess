import { expect, test, type Page } from '@playwright/test';

// Доска — DOM, а не WebGL (CHE-38): с выключенным WebGL всё работает так же, без сообщений об ошибке.
test.use({
  launchOptions: {
    args: ['--disable-webgl', '--disable-3d-apis'],
    executablePath: process.env.PW_CHROMIUM_PATH || undefined,
  },
});

const GAME_ID = '00000000-0000-4000-8000-000000000049';
const ME = '00000000-0000-4000-8000-0000000000a1';
const OPP = '00000000-0000-4000-8000-0000000000b2';
const NOW = '2026-01-01T00:00:00Z';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const AFTER_E4 = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';

const player = (id: string, n: number) => ({
  id,
  username: `guest_${n}`,
  displayName: `Игрок #${n}`,
  avatar: 1,
  rating: 1200,
  isGuest: true,
});

/**
 * Сервера в e2e-джобе нет: отвечаем за API по контракту (docs/contract.md).
 * Мы — белые в идущей онлайн-партии после 1. e4.
 */
async function mockServer(page: Page) {
  await page.route('**/api/v1/**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    const method = route.request().method();
    if (method === 'POST' && path === '/auth/guest') {
      return route.fulfill({
        json: {
          // exp далеко в будущем: клиент не пойдёт за refresh.
          accessToken: `x.${btoa(JSON.stringify({ exp: 4102444800 }))}.x`,
          refreshToken: 'refresh',
          profile: { ...player(ME, 101), avatarUrl: null, createdAt: NOW },
        },
      });
    }
    if (method === 'GET' && path === `/games/${GAME_ID}`) {
      return route.fulfill({
        json: {
          game: {
            id: GAME_ID,
            mode: 'online',
            status: 'active',
            whiteId: ME,
            blackId: OPP,
            white: player(ME, 101),
            black: player(OPP, 202),
            aiLevel: null,
            timeControl: null,
            initialFen: START_FEN,
            currentFen: AFTER_E4,
            pgn: '1. e4',
            result: '*',
            endReason: null,
            inviteCode: null,
            drawOfferBy: null,
            rematchOfferBy: null,
            rematchDeclined: false,
            rematchGameId: null,
            clock: null,
            clockRunningSince: null,
            createdAt: NOW,
            updatedAt: NOW,
          },
          moves: [
            { gameId: GAME_ID, ply: 1, san: 'e4', uci: 'e2e4', fenAfter: AFTER_E4, clockMs: null, createdAt: NOW },
          ],
        },
      });
    }
    return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'нет в моке e2e' } } });
  });
  // STOMP-сокет глушим: соединение висит в «connecting», без ретраев в пустоту.
  await page.routeWebSocket(/\/ws$/, () => {});
}

async function expect2DScene(page: Page) {
  // Пустой role=alert — это анонсер маршрутов Next.js (next-route-announcer), он есть на любой странице.
  await expect(page.getByRole('alert').filter({ hasText: /\S/ })).toHaveCount(0);
  const board = page.getByRole('group', { name: 'Шахматная доска' });
  await expect(board.locator('[data-square]')).toHaveCount(64);
  await expect(page.locator('canvas')).toHaveCount(0);
  await expectSquareCells(page);
}

/** Все 64 клетки — одинаковые квадраты при любой расстановке (CHE-52). */
async function expectSquareCells(page: Page) {
  const boxes = await page
    .locator('[data-square]')
    .evaluateAll((els) => els.map((el) => el.getBoundingClientRect()).map((r) => ({ w: r.width, h: r.height })));
  expect(boxes).toHaveLength(64);
  const side = boxes[0]!.w;
  expect(side).toBeGreaterThan(0);
  for (const { w, h } of boxes) {
    expect(Math.abs(w - side)).toBeLessThanOrEqual(1);
    expect(Math.abs(h - side)).toBeLessThanOrEqual(1);
  }
}

test('без WebGL главная показывает доску темы', async ({ page }) => {
  await page.goto('/');
  await expect2DScene(page);
});

test('без WebGL онлайн-партия /play/<id> идёт на 2D-доске', async ({ page }) => {
  await mockServer(page);
  await page.goto(`/play/${GAME_ID}`);
  await expect2DScene(page);
  // Доска показывает позицию партии и принимает ввод.
  await expect(page.getByRole('complementary', { name: 'Партия' })).toContainText('Ход соперника');
  await expect(page.locator('[data-square="e4"]')).toHaveAccessibleName('e4, белый пешка');
  await expect(page.locator('[data-square="e2"]')).toHaveAccessibleName('e2');
  await expect(page.locator('[data-square="e4"]')).toBeEnabled();
});

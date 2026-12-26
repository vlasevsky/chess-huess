import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { GAME_ID, mockApi } from './mockApi';

/**
 * Публичная ссылка на разбор партии (CHE-248):
 * гость без входа смотрит разбор только для чтения, закрытая/отозванная ссылка даёт ошибку,
 * владелец явно включает ссылку в ShareModal и может отозвать её.
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

const SCHOLAR = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];

const PUBLIC_REVIEW = {
  mode: 'online',
  initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  result: '1-0',
  endReason: 'checkmate',
  timeControl: { initialSec: 300, incrementSec: 0 },
  aiLevel: null,
  rated: false,
  ratingChange: null,
  finishedAt: '2026-12-26T12:00:00Z',
  white: { displayName: 'Ночная Сова', avatar: 1, rating: null },
  black: { displayName: 'Тихий Филин', avatar: 3, rating: null },
  moves: SCHOLAR,
};

async function hideDevPortal(page: Page) {
  await page.addStyleTag({ content: 'nextjs-portal { pointer-events: none !important; visibility: hidden !important; }' }).catch(() => undefined);
}

test('гость без аккаунта открывает публичный разбор только для чтения, а отозванная ссылка недоступна (CHE-248)', async ({ page }) => {
  const authRequests: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/api/v1/auth/')) authRequests.push(r.url());
  });

  await page.route('**/api/v1/review/validShareToken1', (route) => route.fulfill({ json: PUBLIC_REVIEW }));
  await page.route('**/api/v1/review/revokedToken0000', (route) =>
    route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'Not found' } } }),
  );
  await page.route('**/api/v1/config', (route) => route.fulfill({ json: { ratedEnabled: false } }));

  // Валидная публичная ссылка: гостя не создаём, открывается разбор только для чтения.
  await page.goto('/review/validShareToken1');
  await hideDevPortal(page);
  await expect(page.getByRole('heading', { name: 'Разбор партии' })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText('Победа белых')).toBeVisible();
  await expect(page.getByText('Ночная Сова').first()).toBeVisible();
  await expect(page.getByText('Тихий Филин').first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Перевернуть доску' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Сыграть партию' })).toBeVisible();
  expect(authRequests).toEqual([]);

  // Отозванная / закрытая ссылка: понятное русское сообщение.
  await page.goto('/review/revokedToken0000');
  await hideDevPortal(page);
  await expect(page.getByTestId('shared-review-unavailable')).toBeVisible();
  await expect(page.getByText('Ссылка на разбор недоступна')).toBeVisible();
});

test('владелец в карточке итогов включает ссылку, копирует и отзывает доступ (CHE-248)', async ({ page }) => {
  test.setTimeout(120_000);
  await mockApi(page, { kind: 'finished', account: true });
  let activeToken: string | null = null;
  let postCount = 0;

  await page.route(`**/api/v1/games/${GAME_ID}/share`, (route) => {
    const m = route.request().method();
    if (m === 'GET') return route.fulfill({ json: { token: activeToken, enabledAt: activeToken ? '2026-12-26T12:00:00Z' : null } });
    if (m === 'POST') {
      postCount += 1;
      activeToken ??= 'ShareTok24800001';
      return route.fulfill({ json: { token: activeToken, enabledAt: '2026-12-26T12:00:00Z' } });
    }
    if (m === 'DELETE') {
      activeToken = null;
      return route.fulfill({ json: { token: null, enabledAt: null } });
    }
    return route.fallback();
  });
  await page.route('**/api/v1/review/ShareTok24800001', (route) => {
    if (!activeToken) return route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'Not found' } } });
    return route.fulfill({ json: PUBLIC_REVIEW });
  });

  await page.goto(`/play/${GAME_ID}`);
  await hideDevPortal(page);
  await page.getByRole('button', { name: 'Разобрать партию' }).click();
  await expect(page.getByRole('heading', { name: 'Разбор партии' })).toBeVisible();

  await page.getByRole('tab', { name: 'По ходам' }).click();
  const shareBtn = page.getByRole('button', { name: 'Поделиться карточкой' });
  await expect(shareBtn).toBeEnabled({ timeout: 60_000 });
  await shareBtn.click();

  // По умолчанию ссылка выключена.
  await expect(page.getByTestId('share-review-link')).toBeVisible();
  expect(postCount).toBe(0);
  await expect(page.getByTestId('share-link-bar')).toHaveCount(0);

  // Включаем ссылку -> появляется управление доступом.
  await page.getByTestId('share-review-link').click();
  await expect(page.getByTestId('share-link-bar')).toBeVisible();
  expect(postCount).toBe(1);

  // Отзываем ссылку -> доступ закрыт, старый токен даёт недоступность.
  await page.getByTestId('revoke-review-link').click();
  await expect(page.getByTestId('share-link-bar')).toHaveCount(0);
  await expect(page.getByTestId('share-link-notice')).toContainText('Доступ по ссылке закрыт');

  await page.goto('/review/ShareTok24800001');
  await hideDevPortal(page);
  await expect(page.getByTestId('shared-review-unavailable')).toBeVisible();
});

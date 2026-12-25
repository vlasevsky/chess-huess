import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { mockApi } from './mockApi';

/**
 * Диапазон на экране поиска идёт за правилом сервера из `GET /config` (CHE-231). Сервер не нужен: API подменяет
 * `mockApi.ts`, время двигает тест. Рейтинг игрока в моке — 1248.
 */
test.use(NO_WEBGL);

const START = new Date('2026-01-01T12:00:00Z');
const range = (page: Page) => page.locator('.search-range');
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/search-window-${name}.png` });
};

/** Страница с часами под управлением теста; поиск начат ровно в `START`. */
async function searching(page: Page, config: object) {
  await page.clock.install({ time: START });
  await mockApi(page);
  const state = { search: null as object | null, gameId: null };
  await page.route('**/api/v1/config', (route) => route.fulfill({ json: config }));
  await page.route('**/api/v1/me/search', (route) => {
    const method = route.request().method();
    if (method === 'POST') state.search = { timeControl: { initialSec: 300, incrementSec: 0 }, startedAt: START.toISOString() };
    if (method === 'DELETE') state.search = null;
    return route.fulfill({ json: state });
  });
  await page.goto('/');
  await page.getByRole('radio', { name: 'Рейтинговая игра' }).click();
  await page.getByText('5+0', { exact: true }).click();
  await page.getByRole('button', { name: 'Найти соперника' }).click();
  await expect(page.getByTestId('search')).toBeVisible();
}

/**
 * Проматывает часы до `ms` от начала поиска и останавливает. Экран обновляется раз в 250 мс, поэтому
 * после границы шага берём с запасом; ровные границы проверяет `rating.test.ts`.
 */
async function at(page: Page, ms: number) {
  await page.clock.pauseAt(START.getTime() + ms);
}

for (const [device, viewport] of [['desktop', { width: 1440, height: 900 }], ['phone', { width: 390, height: 844 }]] as const) {
  test(`числа сервера: шаги, потолок и отмена: ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    // Не те числа, что по умолчанию: своих у веба нет.
    await searching(page, { rated: true, searchWindow: { start: 50, step: 40, everyMs: 20_000, max: 120 } });
    await expect(range(page)).toHaveText('Ищем соперника 1200–1300');
    await at(page, 19_990);
    await expect(range(page)).toHaveText('Ищем соперника 1200–1300');
    await at(page, 20_250);
    await expect(range(page)).toHaveText('Ищем соперника 1160–1340');
    await shot(page, `rule-${device}`);
    await at(page, 600_000);
    await expect(range(page)).toHaveText('Ищем соперника 1130–1370');
    await expect(page.getByTestId('search-time')).toHaveText('10:00');

    await page.getByRole('button', { name: 'Отменить поиск' }).click();
    await expect(page.getByRole('button', { name: 'Найти соперника' })).toBeVisible();
    await expect(range(page)).toHaveCount(0);
  });

  test(`сервер не отдал правило: поиск идёт без чисел: ${device}`, async ({ page }) => {
    await page.setViewportSize(viewport);
    await searching(page, { rated: true });
    await expect(range(page)).toHaveText('Ищем соперника вашего уровня');
    await at(page, 60_000);
    await expect(range(page)).toHaveText('Ищем соперника вашего уровня');
    await expect(page.getByTestId('search-time')).toHaveText('1:00');
    await shot(page, `no-rule-${device}`);
    await expect(page.getByRole('button', { name: 'Отменить поиск' })).toBeEnabled();
  });
}

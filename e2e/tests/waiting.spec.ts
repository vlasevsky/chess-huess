import { expect, test, type Page, type Route } from '@playwright/test';
import { NO_WEBGL, resign } from './board2d';
import { game, GAME_ID, mockApi } from './mockApi';

/**
 * Ожидание, ошибка и повтор (CHE-266): ссылка, поиск, партия, разбор, профиль. Сервер подменяет `mockApi.ts`: ответы
 * держим или обрываем, медленную связь проматываем часами страницы. Кнопки в это время с места не сходят.
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

const SIZES = [
  { width: 390, height: 664 },
  { width: 1280, height: 720 },
];
const SLOW_MS = 6_500;
const FIVE = { initialSec: 300, incrementSec: 0 };

const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/wait-${name}-${page.viewportSize()!.width}.png`, animations: 'disabled' });
};
const note = (page: Page) => page.getByTestId('wait-note');
const button = (page: Page, name: string | RegExp) => page.getByRole('button', { name });
/** Где стоит кнопка. Ждём одинаковых замеров: при уменьшенной анимации отступы нового экрана приходят на кадр позже. */
async function top(page: Page, name: string | RegExp): Promise<number> {
  const read = async () => Math.round((await button(page, name).boundingBox())!.y);
  let y = await read();
  await expect(async () => {
    const before = y;
    await page.waitForTimeout(50);
    y = await read();
    expect(y).toBe(before);
  }).toPass({ timeout: 5_000 });
  return y;
}

/** Ответы на `method url`: по очереди `hold` (ждём `release` или `drop`), `down` (обрыв) или готовый JSON; последний повторяется. */
async function answers(page: Page, url: string | RegExp, method: string, ...plan: ('hold' | 'down' | object)[]) {
  const held: Route[] = [];
  const state = {
    calls: 0,
    release: async (json: object) => {
      await expect.poll(() => held.length).toBeGreaterThan(0);
      await held.shift()!.fulfill({ json }).catch(() => {}); // страница могла уйти
    },
    drop: async () => {
      await expect.poll(() => held.length).toBeGreaterThan(0);
      await held.shift()!.abort('internetdisconnected');
    },
  };
  await page.route(url, (route) => {
    if (route.request().method() !== method) return route.fallback();
    const step = plan[Math.min(state.calls++, plan.length - 1)]!;
    if (step === 'hold') return void held.push(route);
    return step === 'down' ? route.abort('internetdisconnected') : route.fulfill({ json: step });
  });
  return state;
}

for (const size of SIZES) {
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size, hasTouch: size.width < 600 });
    test.beforeEach(({ page }) => page.clock.install());

    test('ссылка другу на медленной связи: видно, чего ждём, кнопка на месте, запрос один', async ({ page }) => {
      await mockApi(page, { kind: 'waiting' });
      const post = await answers(page, '**/api/v1/games', 'POST', 'hold');
      await page.goto('/');
      await page.getByRole('radio', { name: 'С другом по ссылке' }).click();
      await page.getByText('1+1', { exact: true }).click();
      const before = await top(page, 'Создать ссылку');
      await button(page, 'Создать ссылку').dblclick();
      await expect(button(page, 'Создать ссылку')).toHaveAttribute('aria-busy', 'true');
      await page.clock.fastForward(700);
      await expect(note(page)).toHaveText('Создаём ссылку…');
      await page.clock.fastForward(SLOW_MS);
      await expect(note(page)).toContainText('Связь медленная, ждём ответа сервера.');
      expect(await top(page, 'Создать ссылку'), 'кнопка не прыгнула').toBe(before);
      await shot(page, 'link-slow');

      await post.release(game('waiting'));
      await expect(page).toHaveURL(new RegExp(`/play/${GAME_ID}$`));
      expect(post.calls, 'двойное нажатие — один запрос').toBe(1);
    });

    test('ссылка другу без связи: настройки на месте, «Повторить» — одна новая попытка', async ({ page }) => {
      await mockApi(page, { kind: 'waiting' });
      const post = await answers(page, '**/api/v1/games', 'POST', 'down', game('waiting'));
      await page.goto('/');
      await page.getByRole('radio', { name: 'С другом по ссылке' }).click();
      await page.getByText('1+1', { exact: true }).click();
      await button(page, 'Создать ссылку').click();
      await expect(page.getByRole('alert').filter({ hasText: 'Не удалось создать ссылку' })).toBeVisible();
      await expect(page.getByRole('radio', { name: 'С другом по ссылке' })).toBeChecked();
      await expect(page.getByRole('radio', { name: '1+1' })).toBeChecked();
      await expect(note(page)).toBeEmpty();
      await shot(page, 'link-error');
      await button(page, 'Повторить').dblclick();
      await expect(page).toHaveURL(new RegExp(`/play/${GAME_ID}$`));
      expect(post.calls).toBe(2);
    });

    test('ушли, не дождавшись ссылки: поздний ответ никуда не переводит', async ({ page }) => {
      await mockApi(page, { kind: 'waiting' });
      const post = await answers(page, '**/api/v1/games', 'POST', 'hold');
      const abort = await answers(page, `**/api/v1/games/${GAME_ID}/abort`, 'POST', { ...game('waiting'), status: 'aborted' });
      await page.goto('/');
      await page.getByRole('radio', { name: 'С другом по ссылке' }).click();
      await button(page, 'Создать ссылку').click();
      await page.getByRole('link', { name: 'О проекте' }).click();
      await expect(page).toHaveURL(/\/about$/);
      await post.release(game('waiting'));
      await expect.poll(() => abort.calls).toBe(1);
      await expect(page).toHaveURL(/\/about$/);
    });

    test('поиск: начало, отмена без связи и подтверждённая отмена', async ({ page }) => {
      await mockApi(page);
      const search = { search: { timeControl: FIVE, startedAt: new Date().toISOString() }, gameId: null };
      const start = await answers(page, '**/api/v1/me/search', 'POST', 'hold');
      await page.goto('/');
      await page.getByRole('radio', { name: 'Рейтинговая игра' }).click();
      await button(page, 'Найти соперника').dblclick();
      await page.clock.fastForward(700);
      await expect(note(page)).toHaveText('Начинаем поиск…');
      await shot(page, 'search-start');
      await start.release(search);
      await expect(page.getByTestId('search')).toBeVisible();
      expect(start.calls).toBe(1);

      const cancel = await answers(page, '**/api/v1/me/search', 'DELETE', 'down', 'hold');
      const before = await top(page, 'Отменить поиск');
      await button(page, 'Отменить поиск').click();
      await expect(page.getByRole('alert').filter({ hasText: 'не подтвердил отмену' })).toBeVisible();
      await expect(page.getByTestId('search'), 'сервер не подтвердил — поиск на экране').toBeVisible();
      await shot(page, 'cancel-error');

      await button(page, 'Отменить поиск').click();
      await page.clock.fastForward(700);
      await expect(note(page)).toHaveText('Отменяем поиск…');
      await expect(button(page, 'Отменить поиск')).toBeDisabled();
      expect(await top(page, 'Отменить поиск')).toBe(before);
      await shot(page, 'cancel-wait');
      await cancel.release({ search: null, gameId: null });
      await expect(button(page, 'Найти соперника')).toBeEnabled();
      await expect(page.getByRole('alert').filter({ hasText: /./ })).toHaveCount(0);
      expect(cancel.calls).toBe(2);
    });

    test('соперник нашёлся раньше отмены: партия сама не открывается', async ({ page }) => {
      await mockApi(page);
      await answers(page, '**/api/v1/me/search', 'DELETE', { search: null, gameId: GAME_ID });
      await answers(page, '**/api/v1/me/search', 'GET', { search: null, gameId: GAME_ID });
      await page.goto('/');
      await page.getByRole('radio', { name: 'Рейтинговая игра' }).click();
      await button(page, 'Найти соперника').click();
      await button(page, 'Отменить поиск').click();
      const found = page.getByTestId('match-found');
      await expect(found).toContainText('Отмена опоздала');
      await page.clock.fastForward(11_000); // сверка с сервером объяснение не стирает
      await expect(found).toContainText('рейтинг не изменится');
      await expect(page).toHaveURL(/\/$/);
      await shot(page, 'found-late');
      await found.getByRole('link', { name: 'Открыть партию' }).click();
      await expect(page).toHaveURL(new RegExp(`/play/${GAME_ID}$`));
    });

    test('партия по ссылке: медленно, обрыв, повтор', async ({ page }) => {
      await mockApi(page);
      const get = await answers(page, `**/api/v1/games/${GAME_ID}`, 'GET', 'hold');
      await page.goto(`/play/${GAME_ID}`);
      await expect(page.getByText('Расставляем фигуры…')).toBeVisible();
      await expect.poll(() => get.calls).toBe(1); // страница ожила, ожидание пошло
      await page.clock.fastForward(SLOW_MS);
      await expect(page.getByText('Связь медленная, ждём ответа сервера.')).toBeInViewport({ ratio: 1 });
      await shot(page, 'game-slow');
      await get.drop();
      await expect(page.getByRole('alert').filter({ hasText: 'Нет связи с сервером' })).toBeVisible();
      await shot(page, 'game-error');
      await button(page, 'Повторить').dblclick();
      await expect(button(page, 'Пробуем…')).toBeDisabled();
      await get.release({ game: game('active'), moves: [] });
      await expect(page.locator('.cb-sq[data-square="e2"]')).toBeVisible();
      expect(get.calls).toBe(2);
    });

    test('первый заход: место рейтинговой игры занято, карточки не прыгают', async ({ page }) => {
      await mockApi(page, { account: false });
      const config = await answers(page, '**/api/v1/config', 'GET', 'down', 'hold');
      await page.goto('/');
      const pending = page.getByTestId('rated-pending');
      await expect(pending).toContainText('Сервер не отвечает');
      await expect(pending).toBeDisabled();
      const ai = page.getByRole('radio', { name: 'Против ИИ' });
      const before = Math.round((await ai.boundingBox())!.y);
      await shot(page, 'config-offline');
      await page.clock.fastForward(2_100);
      await config.release({ rated: true });
      await expect(pending).toHaveCount(0);
      await expect(page.getByRole('radio', { name: 'Рейтинговая игра' })).toBeEnabled();
      expect(Math.round((await ai.boundingBox())!.y)).toBe(before);
    });

    test('профиль: пока грузится — без нулей, обрыв — «—» и «Повторить»', async ({ page }) => {
      await mockApi(page);
      const stats = { online: { wins: 3, draws: 1, losses: 0 }, vsAi: { wins: 0, draws: 0, losses: 2 } };
      const get = await answers(page, '**/api/v1/me/stats', 'GET', 'hold');
      await page.goto('/profile');
      const table = page.getByTestId('stats');
      await expect.poll(() => get.calls).toBe(1); // запрос ушёл, ответ держим
      await expect(table).toHaveAttribute('aria-busy', 'true');
      await expect(table).not.toContainText('0');
      await shot(page, 'profile-loading');
      await page.unroute('**/api/v1/me/stats');
      const retry = await answers(page, '**/api/v1/me/stats', 'GET', 'down', stats);
      await page.reload();
      await expect(page.getByRole('alert').filter({ hasText: 'Не удалось загрузить историю' })).toBeVisible();
      await expect(table).toContainText('—');
      await expect(table).not.toContainText('0');
      await shot(page, 'profile-error');
      await button(page, 'Повторить').click();
      await expect(table).toContainText('Онлайн310');
      expect(retry.calls).toBe(2);
    });
  });
}

test.describe('разбор', () => {
  for (const size of SIZES) {
    test(`движок не загрузился, потом грузится медленно (${size.width}×${size.height})`, async ({ page }) => {
      test.setTimeout(90_000);
      await page.setViewportSize(size);
      const phone = size.width < 600;
      await page.addInitScript((save) => localStorage.setItem('chess.ai', save), JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5', 'd1h5', 'a7a6'] }));
      let engine: 'down' | 'hold' | 'ok' = 'down';
      let go = () => {};
      const ready = new Promise<void>((r) => (go = r));
      await page.route('**/engine/**', async (route) => {
        if (engine === 'down') return route.abort('internetdisconnected');
        if (engine === 'hold') await ready;
        return route.continue();
      });
      await page.goto('/ai');
      if (phone) await page.locator('.ph-bar').getByRole('button', { name: 'Ещё' }).click();
      await resign(page);
      if (phone) await page.getByRole('dialog', { name: 'Партия окончена' }).getByRole('button').last().click();
      await button(page, 'Разобрать партию').click();
      await expect(page.getByRole('alert').filter({ hasText: 'Не удалось разобрать партию' })).toBeVisible();
      for (const c of ['w', 'b']) await expect(page.getByTestId(`review-${c}`).locator('.acc')).toHaveText('—');
      await shot(page, 'review-error');

      engine = 'hold';
      await button(page, 'Повторить разбор').click();
      const progress = page.getByTestId('review-progress');
      await expect(progress).toContainText('Запускаем движок…');
      await expect(progress).not.toContainText(/\d/);
      await expect(progress).toContainText('движок ещё загружается', { timeout: 10_000 });
      await shot(page, 'review-slow');
      go();
      await expect(page.locator('.cats')).toBeVisible({ timeout: 60_000 });
      await expect(page.getByTestId('review-w').locator('.acc')).toHaveText(/^\d+%$/);
    });
  }
});

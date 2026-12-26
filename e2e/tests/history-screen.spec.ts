import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { game, mockApi } from './mockApi';

/**
 * История партий (CHE-293): последняя партия до фильтров, пусто / фильтр / обрыв сети, возврат из разбора и очистка.
 * Сервер подменяет `mockApi.ts`, партии — тестовые: настоящих данных очистка не касается.
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

const SIZES = [
  { width: 390, height: 844 },
  { width: 1440, height: 900 },
];
const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const ME = game('finished').whiteId;
const KEY = 'chess.history.v1';

/** Партия в браузере в том виде, в каком её писали до аккаунтов: без контроля, времени ходов и отмен. */
const entry = (n: number, over: object = {}) => ({
  id: `old-${n}`, mode: 'ai', playedAt: new Date(Date.UTC(2026, 0, 28 - n, 12, 30)).toISOString(), me: 'w',
  white: { name: 'Игрок', avatar: 1 }, black: { name: 'Хитрец', avatar: { aiLevel: 3 } },
  result: n % 2 ? '0-1' : '1-0', endReason: 'resign', ucis: ['e2e4', 'e7e5', 'g1f3', 'b8c6'], initialFen: START, meta: '2 хода · 3+2', ...over,
});
const many = Array.from({ length: 24 }, (_, i) => entry(i));

const store = (page: Page, list: object[]) =>
  page.addInitScript(([k, v]) => {
    // Только при первом открытии: перезагрузка не должна возвращать стёртое.
    if (!sessionStorage.getItem('seeded')) localStorage.setItem(k!, v!);
    sessionStorage.setItem('seeded', '1');
  }, [KEY, JSON.stringify(list)]);
const stored = (page: Page) => page.evaluate((k) => localStorage.getItem(k), KEY);
const rows = (page: Page) => page.getByTestId('history-list').getByRole('button');
const last = (page: Page) => page.getByTestId('last-game');
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true });
const dialog = (page: Page) => page.getByRole('alertdialog');
const askClear = async (page: Page) => {
  await button(page, 'Ещё действия с историей').click();
  await page.getByRole('menuitem', { name: 'Очистить историю' }).click();
};
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/history-${name}-${page.viewportSize()!.width}x${page.viewportSize()!.height}.png`, animations: 'disabled' });
};
/** Прокрутка того, что прокручивается на этом размере: страницы, панели или её тела. */
const scrolled = (page: Page) =>
  page.evaluate(() => [document.documentElement, ...document.querySelectorAll('.panel, .panel-body')].reduce((n, el) => n + el.scrollTop, 0));

for (const size of SIZES) {
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size, hasTouch: size.width < 600 });

    test('гость: последняя партия, фильтры, возврат из разбора и очистка', async ({ page }) => {
      await mockApi(page, { account: false });
      await store(page, many);
      await page.goto('/profile');

      // До фильтров и без прокрутки: соперник, итог, дата, действие.
      for (const text of ['ИИ · Хитрец', 'Победа', '28 янв.']) await expect(last(page)).toContainText(text);
      await expect(last(page).getByRole('button', { name: 'Разобрать партию' })).toBeInViewport({ ratio: 1 });
      expect((await last(page).boundingBox())!.y).toBeLessThan((await page.getByRole('radiogroup', { name: 'Режим' }).boundingBox())!.y);
      await shot(page, 'last');

      // Пустой фильтр снимается одной кнопкой, последняя партия на месте.
      await page.getByText('Ничьи', { exact: true }).last().click();
      await button(page, 'Сбросить фильтры').scrollIntoViewIfNeeded();
      await expect(last(page)).toContainText('28 янв.');
      await shot(page, 'empty-filter');
      await button(page, 'Сбросить фильтры').click();
      await expect(rows(page)).toHaveCount(24);

      // Из разбора — на то же место: кнопкой и «Назад» браузера.
      await page.getByRole('radiogroup', { name: 'Итог' }).getByText('Поражения').click();
      await expect(rows(page)).toHaveCount(12);
      for (const how of ['кнопка', 'браузер']) {
        await rows(page).nth(9).scrollIntoViewIfNeeded();
        const before = await scrolled(page);
        expect(before).toBeGreaterThan(100);
        await rows(page).nth(9).click();
        await expect(page.getByRole('complementary', { name: 'Разбор партии из истории' })).toBeVisible();
        expect(await scrolled(page)).toBe(0);
        if (how === 'браузер') await page.goBack();
        else await page.getByRole('button', { name: size.width < 600 ? 'Назад' : 'К истории партий' }).click();
        await expect(rows(page)).toHaveCount(12);
        await expect.poll(() => scrolled(page)).toBe(before);
        await expect(page.getByRole('radio', { name: 'Поражения' })).toBeChecked();
      }

      // Отмена не меняет ничего, подтверждение стирает историю насовсем.
      const before = await stored(page);
      await button(page, 'Ещё действия с историей').click();
      await expect(page.getByRole('menuitem', { name: 'Очистить историю' })).toBeInViewport({ ratio: 1 });
      await shot(page, 'menu');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu')).toHaveCount(0);
      await askClear(page);
      await expect(dialog(page)).toContainText('24 партии и счёт в этом браузере');
      await shot(page, 'clear-guest');
      await button(page, 'Отмена').click();
      await expect(dialog(page)).toHaveCount(0);
      expect(await stored(page)).toBe(before);
      await expect(rows(page)).toHaveCount(12);
      await askClear(page);
      await button(page, 'Очистить').click();
      expect(await stored(page)).toBeNull();
      await button(page, 'Сбросить фильтры').click();
      await page.reload();
      await expect(page.getByText('Сыгранных партий пока нет')).toBeVisible();
      await expect(last(page)).toHaveCount(0);
      await expect(button(page, 'Ещё действия с историей')).toHaveCount(0);
      await shot(page, 'empty');
      await page.getByRole('link', { name: 'Сыграть с ИИ' }).click();
      await expect(page).toHaveURL(/\/ai$/);
    });

    test('аккаунт: очистка не трогает сервер, обрыв сети предлагает повторить', async ({ page }) => {
      await mockApi(page);
      const writes: string[] = [];
      page.on('request', (r) => /\/me\/games|\/games\//.test(r.url()) && r.method() !== 'GET' && writes.push(`${r.method()} ${r.url()}`));
      // Короткая партия с сервера — последняя: причина вместо кнопки.
      const short = { ...game('finished'), id: '00000000-0000-4000-8000-000000000051', pgn: '1. e4', finishedAt: '2026-01-29T12:00:00Z' };
      let down = false;
      await page.route('**/api/v1/me/games*', (r) =>
        down ? r.abort('internetdisconnected') : r.fulfill({ json: { items: [short, game('finished')], nextCursor: null } }),
      );
      await store(page, [entry(1, { owner: ME, rejected: true })]);
      await page.goto('/profile');
      await expect(last(page)).toContainText('Партия короткая: точность и разбор есть со второго хода.');
      await expect(last(page).getByRole('button')).toHaveCount(0);
      await shot(page, 'last-short');

      const before = await stored(page);
      await expect(rows(page)).toHaveCount(3);
      await askClear(page);
      await expect(dialog(page)).toContainText('Останется: партии и счёт аккаунта');
      await shot(page, 'clear-account');
      await button(page, 'Отмена').click();
      expect(await stored(page)).toBe(before);
      await expect(rows(page)).toHaveCount(3);
      await askClear(page);
      await button(page, 'Очистить').click();
      await expect(rows(page)).toHaveCount(2);
      expect(await stored(page)).toBeNull();
      // Стирать больше нечего: окно говорит, где история, и предлагает только закрыть его.
      await askClear(page);
      await expect(dialog(page)).toContainText('История хранится в аккаунте');
      await expect(dialog(page).locator('.confirm-acts').getByRole('button')).toHaveCount(1);
      await shot(page, 'clear-account-server');
      await button(page, 'Понятно').click();
      expect(writes).toEqual([]);

      down = true;
      await page.reload();
      await expect(page.getByText('Не удалось загрузить историю')).toBeVisible();
      await expect(button(page, 'Сбросить фильтры')).toHaveCount(0);
      await button(page, 'Повторить').scrollIntoViewIfNeeded();
      await shot(page, 'error');
      down = false;
      await button(page, 'Повторить').click();
      await expect(rows(page)).toHaveCount(2);
    });
  });
}

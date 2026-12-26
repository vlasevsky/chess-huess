import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import { NO_WEBGL, play, resign } from './board2d';
import { GAME_ID, game, mockApi } from './mockApi';

/**
 * «Сыграть» у закрытого монстра (CHE-297). Вариант включается при сборке, поэтому сценарии идут на сборке с
 * `NEXT_PUBLIC_ALBUM_PLAY=1` и с `E2E_ALBUM_PLAY=1`; на обычной сборке проверяем, что варианта нет. Сервер не нужен.
 */
const ON = process.env.E2E_ALBUM_PLAY === '1';
const SIZES = [[390, 844], [1440, 900]] as const;
/** До детского мата белых один ход: h5f7. */
const MATE_IN_ONE = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'];

test.use(NO_WEBGL);

const at = (page: Page, no: number) => page.getByTestId(`album-${no}`);
const playCard = (page: Page, no: number) => at(page, no).getByRole('button', { name: /^Сыграть: / });
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/album-goal-${name}.png` });
};
/** Все записи сайта. */
const saves = (page: Page) => page.evaluate(() => Object.fromEntries(Object.keys(localStorage).sort().map((k) => [k, localStorage.getItem(k)])));
const saved = (page: Page, key: string) => page.evaluate((k) => JSON.parse(localStorage.getItem(k) ?? 'null'), key);

async function seed(context: BrowserContext, { owned = [1], ai }: { owned?: number[]; ai?: { level: number; moves: string[] } } = {}) {
  await context.addInitScript(
    ({ owned, ai }) => {
      if (localStorage.getItem('e2e.seeded')) return;
      localStorage.setItem('e2e.seeded', '1');
      const put = (key: string, state: object, version: number) => localStorage.setItem(key, JSON.stringify({ state, version }));
      put('chess.album', { owned, unseen: false }, 1);
      put('chess.brains.v1', { balance: 100 }, 0);
      put('chess.profile', { displayName: 'Игрок #297', avatar: 1 }, 1);
      if (ai) localStorage.setItem('chess.ai', JSON.stringify({ v: 1, colorChoice: 'w', me: 'w', id: 'e2e', ...ai }));
    },
    { owned, ai },
  );
}

async function openAlbum(page: Page) {
  await page.getByTestId('hud-album-btn').click();
  await expect(page.getByTestId('album-modal')).toBeVisible();
}

/** Итог партии: на телефоне сначала полоса у доски, полный экран — по кнопке. */
async function openResult(page: Page) {
  const strip = page.getByRole('button', { name: 'Итоги и разбор' });
  const result = page.getByRole('dialog', { name: 'Итог партии' });
  await expect(strip.or(result).first()).toBeVisible();
  if (await strip.isVisible()) await strip.click();
  await expect(result).toBeVisible();
  return result;
}

/** Открыта та же карточка: видна целиком, фокус на ней. */
async function expectBackAt(page: Page, no: number) {
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByTestId('album-modal')).toBeVisible();
  await expect(at(page, no)).toBeInViewport({ ratio: 0.99 });
  expect(await at(page, no).evaluate((el) => el.contains(document.activeElement))).toBe(true);
}

test('обычная сборка: кнопок и страниц цели нет', async ({ page, context }) => {
  test.skip(ON, 'Сборка с вариантом');
  await mockApi(page, { account: false });
  await seed(context);
  await page.goto('/');
  await openAlbum(page);
  await expect(at(page, 6)).toHaveText('#06БроПобедите Хитреца');
  await expect(page.getByRole('button', { name: /^Сыграть/ })).toHaveCount(0);
  expect((await page.request.get('/goal/6')).status()).toBe(404);
});

for (const [width, height] of SIZES) {
  test.describe(`вариант включён, ${width}×${height}`, () => {
    test.skip(!ON, 'Нужна сборка с NEXT_PUBLIC_ALBUM_PLAY=1 и E2E_ALBUM_PLAY=1');
    test.use({ viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000, reducedMotion: 'reduce' });

    test('туда и обратно: кнопкой, «Назад» браузера и после перезагрузки; сохранения прежние', async ({ page, context }) => {
      test.setTimeout(180_000);
      await mockApi(page, { account: false });
      await seed(context, { ai: { level: 2, moves: ['e2e4', 'e7e5'] } });
      await page.goto('/');
      await openAlbum(page);
      await expect(page.getByRole('button', { name: /^Сыграть: / })).toHaveCount(7);
      for (const no of [1, 3, 20]) await expect(at(page, no).getByRole('button')).toHaveCount(0);
      await shot(page, `${width}-album`);
      const before = await saves(page);

      for (const no of [4, 5, 6, 7, 8, 10, 18]) {
        await playCard(page, no).click();
        await expect(page).toHaveURL(new RegExp(`/goal/${no}$`));
        await expect(page.getByTestId('album-modal')).toHaveCount(0);
        await expect(page.getByTestId('goal-text')).toBeVisible();
        expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
        if (no === 6) await page.reload();
        if (no % 2) await page.goBack();
        else await page.getByRole('button', { name: 'В альбом' }).click();
        await expectBackAt(page, no);
        if (no === 18) await shot(page, `${width}-back`);
      }
      expect(await saves(page)).toEqual(before);

      // Закрыли альбом — «Вперёд» и снова «Назад» работают, а с главной альбом сам не открывается.
      await page.keyboard.press('Escape');
      await page.goto('/about');
      await page.goBack();
      await expect(page.getByTestId('hud-album-btn')).toBeVisible();
      await expect(page.getByTestId('album-modal')).toHaveCount(0);
    });

    test('ИИ: первый ход, мат, один монстр и возврат к его карточке', async ({ page, context }) => {
      test.setTimeout(180_000);
      await mockApi(page, { account: false });
      await seed(context, { owned: [1, 4, 5, 10] });
      await page.goto('/');
      await openAlbum(page);
      await playCard(page, 6).click();
      await expect(page.getByTestId('goal-rival')).toContainText('Хитрец · уровень 3');
      await shot(page, `${width}-ai`);
      await page.getByRole('button', { name: 'Начать партию' }).click();
      await expect(page).toHaveURL(/\/ai$/);
      await play(page, 'e2e4');
      await expect.poll(async () => (await saved(page, 'chess.ai')).moves.length, { timeout: 60_000 }).toBeGreaterThanOrEqual(2);
      expect(await saved(page, 'chess.ai')).toMatchObject({ level: 3, me: 'w' });

      // «Назад» из партии — на экран цели: партия цела, новая — только через вопрос.
      await page.goBack();
      await expect(page.getByRole('region', { name: 'Незаконченная партия' })).toContainText('Хитрец');
      await page.getByRole('button', { name: 'Начать партию' }).click();
      await expect(page.getByRole('alertdialog')).toBeVisible();
      await shot(page, `${width}-unfinished`);
      await page.getByRole('button', { name: 'Нет' }).click();
      // Ответы движка не угадываем: подкладываем той же партии позицию за ход до мата.
      await page.evaluate((moves) => {
        const g = JSON.parse(localStorage.getItem('chess.ai')!);
        localStorage.setItem('chess.ai', JSON.stringify({ ...g, moves }));
      }, MATE_IN_ONE);
      await page.getByRole('link', { name: 'Продолжить' }).click();
      await play(page, 'h5f7');
      // Пятый монстр: награда альбома выдана один раз.
      await page.getByTestId('album-reward').getByRole('button', { name: 'Забрать' }).click();
      const result = await openResult(page);
      await expect(result).toContainText('Победа!');
      await expect(result.getByTestId('album-new')).toContainText('Бро');
      await shot(page, `${width}-result`);
      await expect.poll(async () => (await saved(page, 'chess.brains.v1')).state.balance).toBe(150);

      await page.goBack();
      await expect(page.getByTestId('goal-text')).toHaveText('Бро уже в альбоме.');
      await expect(page.getByRole('button', { name: 'Начать партию' })).toHaveCount(0);
      await expect(page.locator('.cb-sq.last')).toHaveCount(0); // доска чистая, следов партии нет
      await shot(page, `${width}-found`);
      await page.reload();
      expect((await saved(page, 'chess.album')).state.owned).toEqual([1, 4, 5, 10, 6]);
      expect((await saved(page, 'chess.brains.v1')).state.balance).toBe(150);
    });

    test('обычный путь и «Сыграть» дают одну и ту же партию; сдача монстра не даёт', async ({ page, context }) => {
      test.setTimeout(180_000);
      await mockApi(page, { account: false });
      await seed(context);
      const run = async (enter: () => Promise<void>) => {
        await enter();
        await page.getByRole('button', { name: 'Начать партию' }).click();
        await expect(page).toHaveURL(/\/ai$/);
        await play(page, 'e2e4');
        const { level, me, colorChoice, preset } = await saved(page, 'chess.ai');
        const more = page.getByRole('button', { name: 'Ещё', exact: true });
        if (await more.isVisible()) await more.click();
        await resign(page);
        await expect(await openResult(page)).toContainText('Поражение');
        expect((await saved(page, 'chess.album')).state.owned).toEqual([1]);
        return { level, me, colorChoice, preset, left: await saved(page, 'chess.ai') };
      };
      const usual = await run(() => page.goto('/').then(() => {}));
      const goal = await run(async () => {
        await page.goto('/');
        await openAlbum(page);
        await playCard(page, 4).click();
        await expect(page).toHaveURL(/\/goal\/4$/); // на главной такая же кнопка «Начать партию»
      });
      expect(goal).toEqual(usual);
      await page.goBack();
      await expect(page.getByRole('button', { name: 'Начать партию' })).toBeEnabled();
      await page.goBack();
      await expectBackAt(page, 4);
    });

    test('друг: ссылка только по кнопке, доигранная партия открывает Ушастика один раз', async ({ page, context }) => {
      test.setTimeout(120_000);
      await mockApi(page, { account: false, kind: 'finished' });
      let created = 0;
      await page.route('**/api/v1/games', (route) => {
        created++;
        return route.fulfill({ status: 201, json: game('waiting') });
      });
      await seed(context);
      await page.goto('/');
      await openAlbum(page);
      await playCard(page, 10).click();
      await expect(page.getByTestId('goal-text')).toContainText('партию с другом по ссылке');
      await shot(page, `${width}-friend`);
      expect(created).toBe(0);
      await page.getByRole('button', { name: 'Создать ссылку' }).click();
      await expect(page).toHaveURL(new RegExp(`/play/${GAME_ID}`));
      expect(created).toBe(1);
      await openResult(page);
      await expect(page.getByTestId('album-new')).toContainText('Ушастик');
      await page.reload();
      await openResult(page);
      await expect(page.getByTestId('album-new')).toHaveCount(0);
      expect((await saved(page, 'chess.album')).state.owned).toEqual([1, 10]);
    });

    test('Огонёк: условие без обещания, уровень выбирает игрок', async ({ page, context }) => {
      await mockApi(page, { account: false });
      await seed(context);
      await page.goto('/goal/18');
      await expect(page.getByTestId('goal-text')).toContainText('если вы победите ИИ');
      await page.getByRole('button', { name: 'Следующий уровень' }).click();
      await shot(page, `${width}-brilliant`);
      await page.getByRole('button', { name: 'Начать партию' }).click();
      await expect(page).toHaveURL(/\/ai$/);
      expect((await saved(page, 'chess.ai')).level).toBe(2);
      expect(await saved(page, 'chess.home')).toBeNull();
    });

    test('идёт поиск рейтингового соперника: начать нельзя, поиск не тронут', async ({ page, context }) => {
      await mockApi(page);
      let cancelled = 0;
      await page.route('**/api/v1/me/search', (route) => {
        if (route.request().method() === 'DELETE') cancelled++;
        return route.fulfill({ json: { search: { timeControl: { initialSec: 600, incrementSec: 0 }, startedAt: new Date().toISOString() }, gameId: null } });
      });
      // Личный канал открыт — тогда сайт спрашивает сервер об идущем поиске.
      await page.routeWebSocket(/\/ws$/, (ws) => ws.onMessage((m) => String(m).startsWith('CONNECT') && ws.send('CONNECTED\nversion:1.2\nheart-beat:0,0\n\n\0')));
      await seed(context);
      await page.goto('/goal/6');
      await expect(page.getByTestId('goal-wait')).toContainText('Идёт поиск соперника');
      await expect(page.getByRole('button', { name: 'Начать партию' })).toBeDisabled();
      await shot(page, `${width}-search`);
      expect(cancelled).toBe(0);
    });
  });
}

test('шрифты не загрузились: кнопки и подписи не шире карточки', async ({ page, context }) => {
  test.skip(!ON, 'Нужна сборка с NEXT_PUBLIC_ALBUM_PLAY=1 и E2E_ALBUM_PLAY=1');
  test.setTimeout(120_000);
  await page.route('**/*.woff2', (route) => route.abort());
  await mockApi(page, { account: false });
  await seed(context);
  for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1280, 720], [1440, 900]] as const) {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await openAlbum(page);
    const wide = await page.locator('.album-card').evaluateAll((cards) =>
      cards.filter((c) => [...c.querySelectorAll('b, .album-play')].some((el) => el.getBoundingClientRect().width > c.getBoundingClientRect().width + 0.5 || el.scrollWidth > el.clientWidth + 2)).map((c) => c.textContent));
    expect(wide, `${width}×${height}`).toEqual([]);
    for (const no of [6, 10, 18]) {
      await page.goto(`/goal/${no}`);
      await expect(page.getByTestId('goal-text')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${no}: ${width}×${height}`).toBe(true);
    }
  }
});

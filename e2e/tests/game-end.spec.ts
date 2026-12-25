import { expect, test, type Locator, type Page } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';
import { game, GAME_ID, mockApi } from './mockApi';

/**
 * Конец партии (CHE-245, CHE-287): результат, причина и реванш рядом с доской, затем итог из трёх частей —
 * результат, точность обеих сторон, что дальше. Партия против ИИ подложена сохранением, онлайн — моком сервера.
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

const SIZES = [
  { width: 390, height: 664 },
  { width: 320, height: 460 },
  { width: 1280, height: 720 },
];
/** Белым осталось поставить мат: 4. Фxf7#. */
const MATE = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'];
/** Самый короткий пат: 10. Фe6. */
const STALEMATE = ['e2e3', 'a7a5', 'd1h5', 'a8a6', 'h5a5', 'h7h5', 'h2h4', 'a6h6', 'a5c7', 'f7f6', 'c7d7', 'e8f7', 'd7b7', 'd8d3', 'b7b8', 'd3h7', 'b8c8', 'f7g6'];
const MOVES = [['e2e4', 'e4'], ['d7d5', 'd5'], ['e4d5', 'exd5'], ['d8d5', 'Qxd5'], ['b1c3', 'Nc3'], ['d5g2', 'Qxg2'], ['f1g2', 'Bxg2'], ['b8c6', 'Nc6']] as const;

const isPhone = (page: Page) => page.viewportSize()!.width < 600;
const card = (page: Page) => page.getByRole('dialog', { name: 'Итог партии' });
const strip = (page: Page) => page.getByRole('dialog', { name: 'Партия окончена' });
const shot = async (page: Page, name: string) => {
  if (!process.env.E2E_SHOTS) return;
  const { width, height } = page.viewportSize()!;
  await page.screenshot({ path: `screenshots/end-${name}-${width}x${height}.png`, animations: 'disabled' });
};

async function openAi(page: Page, moves: string[], me: 'w' | 'b' = 'w') {
  await page.addInitScript((save) => {
    addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' })));
    localStorage.setItem('chess.ai', save);
  }, JSON.stringify({ v: 1, level: 1, colorChoice: me, me, moves }));
  await page.goto('/ai');
}

/** Законченная онлайн-партия: что ответил сервер. */
async function openOnline(page: Page, over: object, { plies = MOVES.length, friends = true } = {}) {
  await mockApi(page, { kind: 'finished' });
  if (!friends) await page.route('**/api/v1/me/friends', (route) => route.fulfill({ json: { friends: [], incoming: [], outgoing: [], blocked: [], challenges: [] } }));
  const moves = MOVES.slice(0, plies).map(([uci, san], i) => ({ gameId: GAME_ID, ply: i + 1, san, uci, fenAfter: game('finished').initialFen, clockMs: 500_000, createdAt: game('finished').createdAt }));
  await page.route(`**/api/v1/games/${GAME_ID}`, (route) => route.fulfill({ json: { game: { ...game('finished'), ...over }, moves } }));
  await page.goto(`/play/${GAME_ID}`);
}

/** Целиком на экране, текст не обрезан. */
async function expectWhole(target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 });
  const cut = await target.locator('b, span, p, h2, small, .btn').evaluateAll((els) => els.filter((el) => el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1 && !el.closest('.end-player') && !el.matches('.visually-hidden')).map((el) => el.textContent));
  expect(cut, 'текст не обрезан').toEqual([]);
}

/** Первый шаг: на телефоне — полоса под доской, на компьютере — карточка в панели; доска видна целиком. */
async function expectNearBoard(page: Page, title: string, reason: string) {
  const near = isPhone(page) ? strip(page) : card(page);
  await expect(near).toContainText(title);
  await expect(near).toContainText(reason);
  await expectWhole(near);
  await expect(page.locator('.cb')).toBeInViewport({ ratio: 1 });
  const [board, box] = [(await page.locator('.cb').boundingBox())!, (await near.boundingBox())!];
  expect(box.y >= board.y + board.height - 0.6 || box.x >= board.x + board.width - 0.6, 'итог не закрывает доску').toBe(true);
  return near;
}

const openResult = async (page: Page) => {
  if (isPhone(page)) await strip(page).getByRole('button', { name: 'Итоги и разбор' }).click();
  return card(page);
};

for (const size of SIZES) {
  test.describe(`${size.width}×${size.height}`, () => {
    test.use({ viewport: size, hasTouch: size.width < 600 });

    test('мат: от доски к итогу, точности и обратно', async ({ page }) => {
      test.setTimeout(90_000);
      await openAi(page, MATE);
      await play(page, 'h5f7');
      const near = await expectNearBoard(page, isPhone(page) ? 'Мат! Вы победили' : 'Победа!', 'Мат');
      await expect(near.getByRole('button', { name: 'Реванш' })).toBeVisible();
      // Enter — следующий шаг, а не новая партия.
      await expect(near.getByRole('button', { name: isPhone(page) ? 'Итоги и разбор' : 'Разобрать партию' })).toBeFocused();
      await shot(page, 'mate-1');

      const result = await openResult(page);
      await expect(result.getByTestId('end-accuracy-w')).toHaveText(/^\d+%$/, { timeout: 60_000 });
      await expect(result.getByTestId('end-accuracy-b')).toHaveText(/^\d+%$/);
      await expectWhole(result);
      await expect(result.getByTestId('rating-result')).toHaveCount(0);
      const order = await Promise.all(['Победа!', '4 хода', 'Точность', 'Разобрать партию'].map(async (text) => (await result.getByText(text, { exact: false }).first().boundingBox())!.y));
      expect(order, 'результат, точность, разбор — сверху вниз').toEqual([...order].sort((a, b) => a - b));
      await shot(page, 'mate-2');

      // Посмотреть доску и вернуться: партия та же, новая не началась.
      if (isPhone(page)) {
        await result.getByRole('button', { name: 'К доске' }).click();
        await expect(strip(page)).toBeVisible();
      } else {
        await result.getByRole('button', { name: 'Закрыть итог' }).click();
        await expect(result).toHaveCount(0);
        await page.getByRole('button', { name: 'Итог партии' }).click();
      }
      await expect(page.locator('.cb-sq[data-square="f7"]')).toHaveAccessibleName(/белый ферзь/);
      await expect(await openResult(page)).toContainText('4 хода');

      // Те же числа — в разборе и на карточке для отправки.
      const accuracy = { w: await result.getByTestId('end-accuracy-w').innerText(), b: await result.getByTestId('end-accuracy-b').innerText() };
      await result.getByRole('button', { name: 'Разобрать партию' }).click();
      for (const c of ['w', 'b'] as const) await expect(page.getByTestId(`review-${c}`).locator('.acc')).toHaveText(accuracy[c]);
      if (!isPhone(page)) await page.getByTestId('review-start').click();
      await page.getByRole('button', { name: 'Поделиться карточкой' }).click();
      const share = page.getByTestId('share-card');
      await expect(share).toContainText('Победа!');
      await expect(share).toContainText(`Точность${accuracy.w}`);
      await expect(share).toContainText('Ходов4');
    });

    test('пат: ничья, причина и реванш', async ({ page }) => {
      await openAi(page, STALEMATE);
      await play(page, 'c8e6');
      const near = await expectNearBoard(page, 'Ничья', 'Пат');
      await shot(page, 'stalemate-1');
      await near.getByRole('button', { name: 'Реванш' }).click();
      await expect(near).toHaveCount(0);
      await expect(page.locator('.cb-sq[data-square="e6"]')).not.toHaveAccessibleName(/ферзь/);
    });

    test('короткая партия: почему нет точности и разбора', async ({ page }) => {
      await openOnline(page, { result: '0-1', endReason: 'resign' }, { plies: 2 });
      await expectNearBoard(page, 'Вы проиграли', 'Вы сдались');
      const result = await openResult(page);
      await expect(result.getByTestId('end-note')).toHaveText('Партия короткая: точность и разбор есть со второго хода.');
      await expect(result.getByRole('button', { name: 'Разобрать партию' })).toHaveCount(0);
      await expect(result.getByRole('button', { name: 'Реванш' })).toBeVisible();
      await expectWhole(result);
      await shot(page, 'short-2');
    });

    test('онлайн на рейтинг: время вышло, рейтинг в итоге', async ({ page }) => {
      test.setTimeout(90_000);
      await openOnline(page, { result: '1-0', endReason: 'timeout', rated: true, clock: { w: 25_000, b: 0 }, ratingChange: { w: { before: 1248, after: 1262 }, b: { before: 1310, after: 1296 } } });
      const near = await expectNearBoard(page, 'Вы победили', 'У соперника вышло время');
      await expect(near.getByRole('button', { name: 'Реванш' })).toBeVisible();
      await shot(page, 'timeout-1');
      const result = await openResult(page);
      await expect(result.getByTestId('rating-result')).toContainText('1262 (+14)');
      await expect(result.locator('.skel')).toHaveCount(0, { timeout: 60_000 });
      await expectWhole(result);
      await shot(page, 'timeout-2');
    });

    test('отменённая партия: сразу итог, без точности и рейтинга', async ({ page }) => {
      await openOnline(page, { status: 'aborted', result: '*', endReason: null, rated: true }, { plies: 0 });
      await expect(card(page)).toContainText('Партия отменена');
      await expect(card(page)).toContainText('Рейтинг не изменился');
      await expect(card(page).locator('.end-players')).toHaveCount(0);
      await expect(strip(page)).toHaveCount(0);
      await shot(page, 'aborted');
    });
  });
}

/** Новый монстр, причина и «Добавить в друзья» вместе: карточка не вылезает, до каждой кнопки можно дойти. */
for (const size of [...SIZES, { width: 1024, height: 600 }, { width: 844, height: 390 }]) {
  test(`самый длинный итог помещается (${size.width}×${size.height})`, async ({ page }) => {
    await page.setViewportSize(size);
    await openOnline(page, { result: '0-1', endReason: 'timeout' }, { friends: false });
    const result = await openResult(page);
    await expect(result).toContainText('Новый монстр в альбоме');
    await expect(result.getByRole('button', { name: /друз/ })).toBeVisible();
    await shot(page, 'long');
    await expect(result.getByRole('button', { name: 'Разобрать партию' }), 'следующий шаг виден без прокрутки').toBeInViewport({ ratio: 0.98 });
    const box = (await result.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(-0.6);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height + 0.6);
    for (const button of await result.locator('.acts .btn').all()) {
      await button.scrollIntoViewIfNeeded();
      await expect(button).toBeInViewport({ ratio: 0.98 }); // прокрутка останавливается на целом пикселе
    }
  });
}

import { expect, test, type Browser, type Page } from '@playwright/test';
import { play } from './board2d';
import { GAME_ID, mockApi, type GameEnding } from './mockApi';

/**
 * Конец партии в два шага (CHE-287): карточка рядом с доской, потом «Итог партии» с результатом, точностью и разбором.
 * Мат и пат ставятся на доске, остальные концы приходят от `mockApi.ts`. `E2E_SHOTS=1` — снимки `screenshots/end-*.png`.
 */
const SIZES = [
  { width: 390, height: 664 },
  { width: 1280, height: 720 },
];
/** 4. Фxf7#. */
const MATE = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6', 'h5f7'];
/** Самый быстрый пат: 10. Фe6. */
const STALEMATE = 'e2e3 a7a5 d1h5 a8a6 h5a5 h7h5 h2h4 a6h6 a5c7 f7f6 c7d7 e8f7 d7b7 d8d3 b7b8 d3h7 b8c8 f7g6 c8e6'.split(' ');

const step = (page: Page) => page.getByRole('dialog', { name: 'Партия окончена' });
const end = (page: Page) => page.getByRole('dialog', { name: 'Итог партии' });
const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/end-${name}-${page.viewportSize()!.width}.png`, animations: 'disabled' });
};

async function open(browser: Browser, baseURL: string | undefined, size: { width: number; height: number }, url: string, { ending, plies, ai }: { ending?: GameEnding; plies?: number; ai?: string[] } = {}) {
  const touch = size.width < 600;
  const context = await browser.newContext({ baseURL, viewport: size, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce', deviceScaleFactor: 2 });
  const page = await context.newPage();
  await mockApi(page, { kind: 'finished', ending, plies });
  await page.addInitScript(() => addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: 'nextjs-portal{display:none}' }))));
  if (ai) await page.addInitScript((save) => localStorage.setItem('chess.ai', save), JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ai }));
  await page.goto(url);
  return page;
}

/** Первый шаг: доска целиком видна и не закрыта карточкой, кнопки — тоже. */
async function expectStep(page: Page, text: string, buttons = ['Итоги и разбор', 'Реванш']) {
  await expect(step(page)).toContainText(text);
  await expect(page.locator('.cb')).toBeInViewport({ ratio: 1 });
  for (const name of buttons) {
    const button = step(page).getByRole('button', { name });
    await expect(button).toBeInViewport({ ratio: 1 });
    expect((await button.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
  const [board, card] = [(await page.locator('.cb').boundingBox())!, (await step(page).boundingBox())!];
  expect(card.x >= board.x + board.width - 1 || card.y >= board.y + board.height - 1, 'карточка не закрывает доску').toBe(true);
}

for (const size of SIZES) {
  test.describe(`${size.width}×${size.height}`, () => {
    test('мат: осмотреть доску, открыть итог, вернуться — партия та же, числа как на карточке', async ({ browser, baseURL }) => {
      test.setTimeout(90_000);
      const page = await open(browser, baseURL, size, '/ai', { ai: MATE.slice(0, -1) });
      await expect(page.locator('.cb')).toBeVisible();
      const board = await page.locator('.cb').boundingBox();
      await play(page, MATE.at(-1)!);
      await expectStep(page, 'Мат! Вы победили');
      expect(await page.locator('.cb').boundingBox()).toEqual(board);
      await shot(page, 'mate-1');

      await step(page).getByRole('button', { name: 'Итоги и разбор' }).click();
      await expect(end(page)).toContainText('Мат · 4 хода');
      await expect(end(page).getByRole('button', { name: 'Разобрать партию' })).toBeInViewport({ ratio: 1 });
      await expect(page.getByTestId('rating-result')).toHaveCount(0); // против ИИ рейтинга нет
      for (const c of ['w', 'b']) await expect(page.getByTestId(`end-accuracy-${c}`)).toHaveText(/^(\d+%|—)$/, { timeout: 60_000 });
      await shot(page, 'mate-2');
      const accuracy = await page.getByTestId('end-accuracy-w').innerText();

      await page.getByRole('button', { name: 'К доске' }).click();
      await expectStep(page, 'Мат! Вы победили');
      await expect(page.locator('[data-square=f7]')).toHaveAccessibleName(/белый ферзь/);
      expect(await page.locator('.cb').boundingBox()).toEqual(board);

      await step(page).getByRole('button', { name: 'Итоги и разбор' }).click();
      await end(page).getByRole('button', { name: 'Разобрать партию' }).click();
      if (size.width > 600) await page.getByTestId('review-start').click();
      await page.getByRole('button', { name: 'Поделиться карточкой' }).click();
      const card = page.getByTestId('share-card');
      await expect(card).toContainText(`Точность${accuracy}`);
      await expect(card).toContainText('Ходов4');
      await expect(card).toContainText('Мат на 4-м ходу');
      await page.context().close();
    });

    test('пат', async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, size, '/ai', { ai: STALEMATE.slice(0, -1) });
      await play(page, STALEMATE.at(-1)!);
      await expectStep(page, 'НичьяПат');
      await shot(page, 'stalemate-1');
      await page.context().close();
    });

    test('рейтинговая: сдача соперника, рейтинг виден только в итоге', async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, size, `/play/${GAME_ID}`, {
        ending: { rated: true, ratingChange: { w: { before: 1248, after: 1262 }, b: { before: 1248, after: 1234 } } },
      });
      await expectStep(page, 'Вы победилиСоперник сдался');
      await shot(page, 'rated-1');
      await step(page).getByRole('button', { name: 'Итоги и разбор' }).click();
      await expect(end(page)).toContainText('Соперник сдался · 4 хода · 10+0');
      await expect(page.getByTestId('rating-result')).toContainText('1262 (+14)');
      for (const c of ['w', 'b']) await expect(page.getByTestId(`end-accuracy-${c}`)).toHaveText(/^(\d+%|—)$/, { timeout: 60_000 });
      await shot(page, 'rated-2');
      await page.context().close();
    });

    test('с другом: время вышло, рейтинга нет', async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, size, `/play/${GAME_ID}`, { ending: { result: '0-1', endReason: 'timeout' } });
      await expectStep(page, 'Вы проигралиУ вас вышло время');
      await shot(page, 'timeout-1');
      await step(page).getByRole('button', { name: 'Итоги и разбор' }).click();
      await expect(page.getByTestId('rating-result')).toHaveCount(0);
      await page.context().close();
    });

    test('короткая партия: вместо разбора объяснение, у каждого цвета причина', async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, size, `/play/${GAME_ID}`, { plies: 2 });
      await expectStep(page, 'Соперник сдался', ['Итоги', 'Реванш']);
      await step(page).getByRole('button', { name: 'Итоги' }).click();
      await expect(end(page)).toContainText('Разбор доступен со второго хода белых');
      await expect(page.getByRole('button', { name: 'Разобрать партию' })).toHaveCount(0);
      for (const c of ['w', 'b']) {
        await expect(page.getByTestId(`end-accuracy-${c}`)).toHaveText('—');
        await expect(page.getByTestId(`end-accuracy-why-${c}`)).toHaveText('Слишком мало ходов');
      }
      await shot(page, 'short-2');
      await page.context().close();
    });

    test('реванш на первом шаге: ждём ответа и предложение соперника', async ({ browser, baseURL }) => {
      const wait = await open(browser, baseURL, size, `/play/${GAME_ID}`, { ending: { rematchOfferBy: 'w' } });
      await expectStep(wait, 'Соперник сдался', ['Итоги и разбор', 'Отменить']);
      await expect(step(wait).getByRole('status')).toHaveText('Ждём ответа…');
      await shot(wait, 'rematch-wait-1');
      await wait.context().close();
      const offer = await open(browser, baseURL, size, `/play/${GAME_ID}`, { ending: { rematchOfferBy: 'b' } });
      await expectStep(offer, 'Соперник сдался', ['Итоги и разбор', 'Принять реванш']);
      await shot(offer, 'rematch-offer-1');
      await offer.context().close();
    });

    test('отменённая партия: один шаг, без точности и разбора', async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, size, `/play/${GAME_ID}`, { plies: 0, ending: { status: 'aborted', result: '*', endReason: null } });
      await expect(end(page)).toContainText('Партия отменена');
      await expect(end(page).getByRole('link', { name: 'Новая партия' })).toBeInViewport({ ratio: 1 });
      await expect(page.locator('.end-accuracy')).toHaveCount(0);
      await shot(page, 'aborted');
      await page.context().close();
    });
  });
}

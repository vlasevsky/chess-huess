import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL, play, square } from './board2d';
import { openReview } from './openReview';

/**
 * Разбор с первого хода и своя ошибка по шагам (CHE-253, docs/design/review.md). Партия против ИИ подложена
 * сохранением, последний ход — сдача; оценки считает настоящий Stockfish. Сервер не нужен.
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

/** 3. Фxf7+?? — зевок белых. */
const WHITE_BLUNDER = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7', 'g1f3', 'g8f6'];
/** 3. Фxf7+?? — зевок белых, 4… Фg5?? — зевок чёрных. */
const BOTH_BLUNDER = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7', 'g1f3', 'd8g5', 'f3g5', 'f7e8', 'b1c3'];
/** Дебютные ходы без ошибок. */
const CLEAN = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6', 'b5a4', 'g8f6'];

const next = (page: Page) => page.getByTestId('review-next');
const ownError = (page: Page) => page.getByTestId('review-own-error');
const card = (page: Page) => page.getByTestId('review-current');
const arrows = async (page: Page) => ({
  best: await page.getByTestId('best-arrow').count(),
  reply: await page.getByTestId('reply-arrow').count(),
});

test('партия со своим зевком проходится кнопкой «Дальше» от первого хода до последнего', async ({ page }) => {
  test.setTimeout(120_000);
  await openReview(page, WHITE_BLUNDER);
  await expect(square(page, 'e2')).toHaveAccessibleName('e2, белая пешка');
  await expect(ownError(page)).toHaveText('К моей ошибке (1/1)');

  // Первые четыре полухода — по экрану на ход, в карточке видно, чей он.
  for (const [who, san] of [['Ваш ход', 'e4'], ['Ученик', 'e5'], ['Ваш ход', '♕h5'], ['Ученик', '♘c6']] as const) {
    await next(page).click();
    await expect(card(page)).toContainText(san);
    await expect(page.getByTestId('review-who')).not.toContainText(' из ');
    if (who === 'Ваш ход') await expect(page.getByTestId('review-who')).toHaveText(who);
    else await expect(page.getByTestId('review-who')).not.toHaveText('Ваш ход');
  }

  // Свой зевок — четыре шага, на каждом не больше одной стрелки.
  await next(page).click();
  await expect(card(page)).toContainText('Ваш ход. Что бы вы сыграли?');
  await expect(square(page, 'h5')).toHaveAccessibleName(/белый ферзь/);
  expect(await arrows(page)).toEqual({ best: 0, reply: 0 });

  await next(page).click();
  await expect(card(page)).toContainText('Вы сыграли ♕xf7+. Зевок');
  await expect(page.locator('.cb-sq[data-square=f7]')).toHaveAccessibleName(/белый ферзь/);
  await expect(page.getByTestId('review-layer')).toHaveAttribute('data-square', 'f7');
  expect(await arrows(page)).toEqual({ best: 0, reply: 0 });

  await next(page).click();
  await expect(card(page)).toContainText('соперник забирает ферзя');
  expect(await arrows(page)).toEqual({ best: 0, reply: 1 });

  await next(page).click();
  await expect(card(page)).toContainText('Лучше было');
  await expect(square(page, 'h5')).toHaveAccessibleName(/белый ферзь/);
  expect(await arrows(page)).toEqual({ best: 1, reply: 0 });
  await expect(ownError(page)).toHaveCount(0);

  // «Назад» и стрелки клавиатуры ходят по шагам.
  await page.keyboard.press('ArrowLeft');
  await expect(card(page)).toContainText('соперник забирает ферзя');
  await page.keyboard.press('ArrowRight');

  // «Показать продолжение» — лучшая линия от позиции перед ходом; «К партии» возвращает на тот же шаг.
  await page.getByTestId('review-show-line').click();
  await expect(page.getByTestId('review-preview-bar')).toBeVisible();
  await page.getByRole('button', { name: 'К партии' }).click();
  await expect(card(page)).toContainText('4 из 4');

  for (const san of ['♔xf7', '♘f3', '♘f6']) {
    await next(page).click();
    await expect(card(page)).toContainText(san);
  }
  await expect(next(page)).toHaveText('Завершить разбор');
  await next(page).click();
  await expect(page.getByTestId('review-complete')).toBeVisible();
  await expect(page.getByTestId('review-complete-count')).toContainText('Просмотрено ошибок: 1 из 1');
  await expect(page.getByTestId('review-to-errors')).toBeVisible();
  await page.getByTestId('review-back-to-game').click();
  await expect(page.getByTestId('review-start')).toBeVisible();
});

for (const [me, blunder] of [['w', '5'], ['b', '8']] as const) {
  test(`«К моей ошибке» ведёт только к своим (${me === 'w' ? 'белые' : 'чёрные'})`, async ({ page }) => {
    test.setTimeout(120_000);
    await openReview(page, me === 'w' ? BOTH_BLUNDER.slice(0, 10) : BOTH_BLUNDER, me);
    const seen: string[] = [];
    while (await ownError(page).count()) {
      await ownError(page).click();
      await expect(card(page)).toContainText('Ваш ход. Что бы вы сыграли?');
      seen.push((await page.locator('.rv-nav-pos').innerText()).split(' ')[0]!);
      await next(page).click();
      await expect(card(page)).toContainText('Вы сыграли');
      expect(seen.length).toBeLessThan(12);
    }
    expect(seen.length).toBeGreaterThan(0);
    expect(seen.every((n) => Number(n) % 2 === (me === 'w' ? 1 : 0)), `полуходы ${seen.join()}`).toBe(true);
    expect(seen).toContain(blunder);
  });
}

for (const [me, theirs] of [['w', '♕g5'], ['b', '♕xf7+']] as const) {
  test(`партия с ошибками обеих сторон от первого хода до последнего (${me === 'w' ? 'белые' : 'чёрные'}): не больше одной стрелки, на ошибке соперника — красная`, async ({ page }) => {
    test.setTimeout(120_000);
    await openReview(page, me === 'w' ? BOTH_BLUNDER.slice(0, 10) : BOTH_BLUNDER, me);
    let seen = false;
    for (let i = 0; (await next(page).innerText()) !== 'Завершить разбор'; i++) {
      expect(i).toBeLessThan(40);
      await next(page).click();
      const a = await arrows(page);
      const text = await card(page).innerText();
      expect(a.best + a.reply, text).toBeLessThanOrEqual(1);
      if (!text.includes(theirs) || text.includes(' из ')) continue;
      seen = true;
      expect(a, text).toEqual({ best: 0, reply: 1 });
      expect(text).toContain('Лучше было');
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/review-their-error-${me}.png` });
    }
    expect(seen).toBe(true);
  });
}

test('без своих ошибок: кнопки «К моей ошибке» нет, разбор проходится до конца', async ({ page }) => {
  test.setTimeout(120_000);
  await openReview(page, CLEAN);
  for (let i = 1; i <= CLEAN.length; i++) {
    await expect(ownError(page)).toHaveCount(0);
    await next(page).click();
    await expect(page.locator('.rv-nav-pos')).toHaveText(`${i} / ${CLEAN.length}`);
  }
  await expect(next(page)).toHaveText('Завершить разбор');
  await next(page).click();
  await expect(page.getByTestId('review-complete')).toBeVisible();
  await expect(page.getByTestId('review-to-errors')).toHaveCount(0);
});

test('«Найти лучший ход»: неверный ход, ответ, дальше по шагам', async ({ page }) => {
  test.setTimeout(120_000);
  await openReview(page, WHITE_BLUNDER);
  await ownError(page).click();
  await page.getByTestId('retry-start').click();
  await expect(card(page)).toContainText('Попытка 1 из 3');
  await play(page, 'h5g6');
  await expect(card(page)).toContainText('Не то — попробуйте ещё', { timeout: 20_000 });
  await expect(card(page)).toContainText('Попытка 2 из 3');
  await expect(square(page, 'h5')).toHaveAccessibleName(/белый ферзь/);
  await page.getByTestId('retry-reveal').click();
  await expect(card(page)).toContainText('Лучше было');
  expect(await arrows(page)).toEqual({ best: 1, reply: 0 });
  await next(page).click();
  await expect(card(page)).toContainText('Вы сыграли ♕xf7+');
});

for (const [width, height] of [[390, 664], [320, 460]] as const) {
  test(`телефон ${width}×${height}: на каждом шаге доска, карточка и кнопки видны без прокрутки`, async ({ browser, baseURL }) => {
    test.setTimeout(120_000);
    const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
    const page = await context.newPage();
    await openReview(page, WHITE_BLUNDER);
    const check = async () => {
      const box = await page.evaluate(() =>
        ['.cb', '.ph-card', '.ph-card-main', '.ph-review-bar'].map((css) => {
          const r = document.querySelector(css)!.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom };
        }),
      );
      const [board, cardBox, text, bar] = box as [{ top: number; bottom: number }, { top: number; bottom: number }, { top: number; bottom: number }, { top: number; bottom: number }];
      expect(board.top).toBeGreaterThanOrEqual(0);
      expect(cardBox.top).toBeGreaterThanOrEqual(board.bottom - 0.6);
      expect(text.top, 'текст не выходит из карточки').toBeGreaterThanOrEqual(cardBox.top);
      expect(text.bottom).toBeLessThanOrEqual(cardBox.bottom);
      expect(bar.top).toBeGreaterThanOrEqual(cardBox.bottom - 0.6);
      expect(bar.bottom).toBeLessThanOrEqual(height + 0.6);
      const cut = await page.locator('.ph-review-bar .btn, .ph-card-act').evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).map((el) => el.textContent));
      expect(cut, 'надписи кнопок не обрезаны').toEqual([]);
    };
    const shot = async (n: number) => {
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/review-${width}x${height}-${String(n).padStart(2, '0')}.png` });
    };
    await check();
    await shot(0);
    for (let i = 0; i < WHITE_BLUNDER.length + 3; i++) {
      await next(page).tap();
      await check();
      await shot(i + 1);
    }
    await expect(next(page)).toHaveText('Завершить разбор');
    await next(page).tap();
    await expect(page.getByTestId('review-complete')).toBeVisible();
    await context.close();
  });
}

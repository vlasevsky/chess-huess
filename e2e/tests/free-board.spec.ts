import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL, play, square } from './board2d';
import { GAME_ID, mockApi } from './mockApi';

/**
 * Свободная доска на главной (CHE-256): ходы за обе стороны до выбора соперника. Живёт только на главной:
 * ни сохранений, ни запросов к серверу, партии начинаются и продолжаются со своей позиции. Сервер — mockApi.
 */
test.use(NO_WEBGL);
test.describe.configure({ mode: 'parallel' });

const bar = (page: Page) => page.getByTestId('free-board');
const button = (page: Page, name: string) => bar(page).getByRole('button', { name, exact: true });
const history = (page: Page) => bar(page).getByRole('list', { name: 'История ходов' });
const status = (page: Page) => bar(page).getByRole('status');
const opening = (page: Page) => bar(page).getByTestId('free-opening');
const line = async (page: Page, moves: string[]) => {
  for (const uci of moves) await play(page, uci);
};
/** Позиция по именам клеток. */
const position = (page: Page) => page.locator('.cb-sq.has-piece').evaluateAll((els) => els.map((el) => el.getAttribute('aria-label')).sort());
const storage = (page: Page) => page.evaluate(() => JSON.stringify(Object.entries({ ...localStorage }).sort()));
const save = (page: Page, moves: string[]) =>
  page.addInitScript((value) => localStorage.getItem('chess.ai') ?? localStorage.setItem('chess.ai', value), JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves }));

for (const account of [false, true]) {
  test(`${account ? 'игрок с аккаунтом' : 'гость'}: линия, откат, другая линия, поворот, сброс и возврат без следов`, async ({ page }) => {
    const writes: string[] = [];
    await mockApi(page, { account });
    await page.addInitScript(() => localStorage.setItem('chess.settings', JSON.stringify({ state: { notation: 'ru' }, version: 0 })));
    await page.goto('/');
    await expect(status(page)).toHaveText('Пробуйте ходы за обе стороны');
    await expect(bar(page).getByRole('button')).toHaveCount(0);
    await expect(square(page, 'e2')).toBeEnabled();
    // Ответы сервера при входе (профиль, доступность рейтинга) тоже пишутся в хранилище: снимок — после них.
    await expect.poll(() => storage(page)).toContain('chess.rated');
    if (account) await expect.poll(() => storage(page)).toContain('Максимилиан Грозн');
    const before = await storage(page);
    page.on('request', (r) => r.url().includes('/api/v1/') && r.method() !== 'GET' && writes.push(`${r.method()} ${r.url()}`));

    await play(page, 'e2e4');
    await expect(status(page)).toHaveText('Ход чёрных');
    await line(page, ['e7e5', 'g1f3']);
    await expect(history(page)).toHaveText('1.e4e52.Кf3');
    await expect(button(page, 'Вперёд')).toBeDisabled();

    await button(page, 'Назад').click();
    await button(page, 'Назад').click();
    await expect(square(page, 'e7')).toHaveAccessibleName('e7, чёрная пешка');
    await expect(square(page, 'e4')).toHaveAccessibleName('e4, белая пешка');
    await play(page, 'c7c5');
    await expect(history(page)).toHaveText('1.e4c5');

    await button(page, 'Перевернуть доску').click();
    await expect(page.locator('.cb')).toHaveAttribute('data-orientation', 'b');
    await play(page, 'g1f3');
    await expect(page.locator('.cb')).toHaveAttribute('data-orientation', 'b');
    const played = await position(page);

    await button(page, 'Собрать фигуры').click();
    await expect(status(page)).toHaveText('Ход белых');
    await expect(square(page, 'e2')).toHaveAccessibleName('e2, белая пешка');
    await expect(button(page, 'Назад')).toBeDisabled();
    await button(page, 'Вернуть позицию').click();
    expect(await position(page)).toEqual(played);
    await expect(history(page)).toHaveText('1.e4c52.Кf3');

    // Возврат предлагается только до следующего хода.
    await button(page, 'Собрать фигуры').click();
    await play(page, 'd2d4');
    await expect(button(page, 'Вернуть позицию')).toHaveCount(0);

    expect(await storage(page)).toBe(before);
    expect(writes).toEqual([]);
  });
}

test('правила: нелегальный ход, шах, рокировка и взятие на проходе после отката, превращение, мат', async ({ page }) => {
  await mockApi(page, { account: false });
  await page.goto('/');
  const undo = async (n: number) => {
    for (let i = 0; i < n; i++) await button(page, 'Назад').click();
  };

  await square(page, 'e2').click();
  await square(page, 'e5').click();
  await expect(square(page, 'e2')).toHaveAccessibleName('e2, белая пешка');
  await expect(status(page)).toHaveText('Этой фигурой сюда нельзя');
  await page.keyboard.press('Escape');
  await expect(status(page)).toHaveText('Пробуйте ходы за обе стороны');

  await line(page, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5', 'e1f1', 'g8f6']);
  await undo(2);
  await play(page, 'e1g1');
  await expect(square(page, 'f1')).toHaveAccessibleName('f1, белая ладья');

  await button(page, 'Собрать фигуры').click();
  await line(page, ['e2e4', 'a7a6', 'e4e5', 'd7d5', 'a2a3']);
  await undo(1);
  await play(page, 'e5d6');
  await expect(square(page, 'd5')).toHaveAccessibleName('d5');

  await button(page, 'Собрать фигуры').click();
  await line(page, ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'h7h6']);
  await square(page, 'b7').click();
  await square(page, 'a8').click();
  await page.locator('.promo-piece').nth(3).click();
  await expect(history(page)).toContainText('bxa8=♘');

  await button(page, 'Собрать фигуры').click();
  await line(page, ['e2e4', 'f7f6', 'd1h5']);
  await expect(status(page)).toHaveText('Шах! Ход чёрных');
  await expect(page.locator('.cb-sq.check')).toHaveAttribute('data-square', 'e8');

  await button(page, 'Собрать фигуры').click();
  await line(page, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  await expect(status(page)).toHaveText('Мат. Победа чёрных');
  await undo(1);
  await expect(status(page)).toHaveText('Ход чёрных');
  await expect(page.locator('.cb-sq.check')).toHaveCount(0);
  await button(page, 'Вперёд').click();
  await button(page, 'Собрать фигуры').click();
  await expect(status(page)).toHaveText('Ход белых');
});

test('дебют: название по базе, откат, выбор хода, новая ветка, разворот и сброс; партия начинается с начала, движок на главной не грузится (CHE-264)', async ({ page }) => {
  const engine: string[] = [];
  page.on('request', (r) => r.url().includes('/engine/') && engine.push(r.url()));
  page.on('worker', (w) => engine.push(w.url()));
  await mockApi(page, { account: false });
  await page.addInitScript(() => localStorage.setItem('chess.settings', JSON.stringify({ state: { notation: 'ru' }, version: 0 })));
  await page.goto('/');
  await expect(square(page, 'e2')).toBeEnabled();
  const start = await position(page);
  const move = (name: string) => history(page).getByRole('button', { name, exact: true });

  await line(page, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5']);
  await expect(opening(page)).toHaveText('Испанская партия');
  await line(page, ['h7h5']);
  await expect(opening(page)).toHaveText('Последний известный дебют: Испанская партия');

  // Выбранный ход — на доске, продолжение ждёт; другой ход его заменяет.
  await move('Ход 2 чёрных: Кc6').click();
  await expect(move('Ход 2 чёрных: Кc6')).toHaveAttribute('aria-current', 'step');
  await expect(square(page, 'f1')).toHaveAccessibleName('f1, белый слон');
  await expect(opening(page)).toHaveText('Дебют королевского коня');
  await expect(history(page)).toHaveText('1.e4e52.Кf3Кc63.Сb5h5');
  await play(page, 'f1c4');
  await expect(history(page)).toHaveText('1.e4e52.Кf3Кc63.Сc4');
  await expect(opening(page)).toHaveText('Итальянская партия');

  await button(page, 'Перевернуть доску').click();
  await expect(opening(page)).toHaveText('Итальянская партия');
  await button(page, 'Собрать фигуры').click();
  await expect(opening(page)).toHaveText('Начальная позиция');
  await button(page, 'Вернуть позицию').click();
  await expect(opening(page)).toHaveText('Итальянская партия');
  await button(page, 'Собрать фигуры').click();
  await play(page, 'a2a3');
  await expect(opening(page)).toHaveText('Дебюта нет в базе');
  expect(engine).toEqual([]);

  await page.getByRole('button', { name: 'Начать партию' }).click();
  await expect(page).toHaveURL(/\/ai$/);
  await expect(page.locator('.play-moves')).toContainText('Ходов пока нет');
  expect(await position(page)).toEqual(start);
  await expect(page.getByTestId('free-opening')).toHaveCount(0);
});

for (const [width, height] of [[844, 390], [667, 375], [568, 320], [768, 1024]] as const) {
  test(`дебют на сенсорном экране ${width}×${height}: название целиком, меню не перекрыто, ход выбирается пальцем`, async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: true, isMobile: true });
    const page = await context.newPage();
    await mockApi(page, { account: false });
    await page.goto('/');
    await line(page, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'g8f6', 'd2d3']);
    await expect(opening(page)).toHaveText('Последний известный дебют: Испанская партия (берлинская защита)');
    const seen = await page.evaluate(() => {
      const r = (css: string) => document.querySelector(css)!.getBoundingClientRect();
      const text = document.querySelector('.free-opening')!;
      return {
        cut: text.scrollWidth > text.clientWidth,
        barToPanel: r('.panel').top - r('.free-bar').bottom,
        startBottom: innerHeight - r('.panel-foot .btn.primary').bottom,
        sideways: document.documentElement.scrollWidth - innerWidth,
      };
    });
    expect(seen.cut).toBe(false);
    expect(seen.barToPanel).toBeGreaterThanOrEqual(0);
    expect(seen.startBottom).toBeGreaterThanOrEqual(0);
    expect(seen.sideways).toBeLessThanOrEqual(0);

    // Палец попадает в ход и на 18px ниже середины: запас вокруг строки.
    const last = history(page).getByRole('button', { name: /^Ход 3 чёрных/ });
    const box = (await last.boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(40);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2 + 18);
    await expect(last).toHaveAttribute('aria-current', 'step');
    await expect(opening(page)).toHaveText('Испанская партия (берлинская защита)');
    await context.close();
  });
}

test('ход перетаскиванием', async ({ page }) => {
  await mockApi(page, { account: false });
  await page.goto('/');
  await expect(square(page, 'g1')).toBeEnabled();
  const center = async (sq: string) => {
    const box = (await square(page, sq).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await page.mouse.move(...(await center('g1')));
  await page.mouse.down();
  await page.mouse.move(...(await center('f3')), { steps: 8 });
  await page.mouse.up();
  await expect(square(page, 'f3')).toHaveAccessibleName('f3, белый конь');
  await expect(status(page)).toHaveText('Ход чёрных');
});

test('новая партия после мата на свободной доске начинается со стартовой позиции, по «Назад» доска снова чистая', async ({ page }) => {
  await mockApi(page, { account: false });
  await page.goto('/');
  await expect(square(page, 'e2')).toBeEnabled();
  const start = await position(page);
  await line(page, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  await page.getByRole('button', { name: 'Начать партию' }).click();
  await expect(page).toHaveURL(/\/ai$/);
  await expect(page.locator('.play-moves')).toContainText('Ходов пока нет');
  expect(await position(page)).toEqual(start);
  await expect(page.locator('.cb-sq:is(.check, .last)')).toHaveCount(0);
  await expect(bar(page)).toHaveCount(0);
  await play(page, 'd2d4');

  await page.goBack();
  await expect(status(page)).toHaveText('Пробуйте ходы за обе стороны');
  await expect(page.locator('.cb-sq.check')).toHaveCount(0);
});

test('приглашение друга: мат со свободной доски не переезжает в лобби и не возвращается на главную', async ({ page }) => {
  await mockApi(page, { account: false, kind: 'waiting' });
  await page.route('**/api/v1/games', (route) => route.fulfill({ json: { id: GAME_ID } }));
  await page.goto('/');
  await expect(square(page, 'e2')).toBeEnabled();
  const start = await position(page);
  await line(page, ['f2f3', 'e7e5', 'g2g4', 'd8h4']);
  await page.getByRole('radio', { name: 'С другом по ссылке' }).click();
  await page.getByRole('button', { name: 'Создать ссылку' }).click();
  await expect(page).toHaveURL(new RegExp(`/play/${GAME_ID}`));
  await expect(bar(page)).toHaveCount(0);
  await expect(square(page, 'e2')).toBeDisabled();
  expect(await position(page)).toEqual(start);
  await expect(page.locator('.cb-sq:is(.check, .last)')).toHaveCount(0);

  await page.goBack();
  await expect(status(page)).toHaveText('Пробуйте ходы за обе стороны');
  await play(page, 'e2e4');
});

test('сохранённая партия: ходы на главной её не меняют, «Продолжить» открывает точную позицию', async ({ page }) => {
  await mockApi(page, { account: false });
  await save(page, ['e2e4', 'e7e5', 'g1f3', 'b8c6']);
  await page.goto('/');
  await expect(page.getByTestId('resume-card')).toBeVisible();
  const stored = await page.evaluate(() => localStorage.getItem('chess.ai'));

  await line(page, ['d2d4', 'd7d5', 'c1f4']);
  await button(page, 'Собрать фигуры').click();
  await play(page, 'c2c4');
  expect(await page.evaluate(() => localStorage.getItem('chess.ai'))).toBe(stored);

  await page.getByRole('link', { name: 'Продолжить' }).click();
  await expect(page).toHaveURL(/\/ai$/);
  await expect(page.locator('.play-moves')).toContainText('♘c6');
  for (const [sq, piece] of [['e4', 'белая пешка'], ['e5', 'чёрная пешка'], ['f3', 'белый конь'], ['c6', 'чёрный конь'], ['c2', 'белая пешка'], ['d2', 'белая пешка']])
    await expect(square(page, sq!)).toHaveAccessibleName(`${sq}, ${piece}`);
  await expect(page.locator('.cb-piece')).toHaveCount(32);
  await play(page, 'f1c4');
});

for (const [width, height] of [[1280, 720], [1440, 900]] as const) {
  for (const saved of [false, true]) {
    test(`панель не сдвигает доску и запуск (${width}×${height}${saved ? ', с сохранённой партией' : ''})`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await mockApi(page);
      if (saved) await save(page, ['e2e4', 'e7e5']);
      await page.goto('/');
      await expect(page.getByRole('radio', { name: 'Рейтинговая игра' })).toBeEnabled(); // до ответа сервера карточка уже стоит, но неактивна (CHE-266)
      const layout = () =>
        page.evaluate(() => {
          const box = (css: string) => {
            const r = document.querySelector(css)!.getBoundingClientRect();
            return [r.x, r.y, r.width, r.height].map(Math.round);
          };
          const body = document.querySelector('.panel-body')!;
          return {
            board: box('.cb'),
            start: box('.panel-foot .btn.primary'),
            modes: box('.modes'),
            scroll: [document.documentElement.scrollHeight - innerHeight, body.scrollHeight - body.clientHeight].map((n) => n > 0),
          };
        });
      const before = await layout();
      expect(before.scroll).toEqual([false, false]);
      await line(page, ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1b5', 'a7a6']);
      expect(await layout()).toEqual(before);
      await button(page, 'Собрать фигуры').click();
      expect(await layout()).toEqual(before);
      const tools = (await bar(page).boundingBox())!;
      expect(tools.y).toBeGreaterThanOrEqual(before.board[1]! + before.board[3]!);
      expect(tools.y + tools.height).toBeLessThanOrEqual(height);
    });
  }
}

test('телефон стоя: доски на главной по-прежнему нет, боком позиция сохраняется', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  const page = await context.newPage();
  await mockApi(page, { account: false });
  await page.goto('/');
  await expect(square(page, 'e2')).toBeEnabled();
  await square(page, 'e2').tap();
  await square(page, 'e4').tap();
  await expect(status(page)).toHaveText('Ход чёрных');
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.locator('.cb')).toBeHidden();
  await expect(bar(page)).toBeHidden();
  await page.setViewportSize({ width: 844, height: 390 });
  await expect(square(page, 'e4')).toHaveAccessibleName('e4, белая пешка');
  await expect(button(page, 'Собрать фигуры')).toBeVisible();
  await context.close();
});

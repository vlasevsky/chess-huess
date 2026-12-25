import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_WEBGL, play, resign, square } from './board2d';

/**
 * Онлайн-реванш в двух контекстах браузера против настоящего сервера (CHE-118):
 * предложение + отмена, отказ, принятие со сменой цветов и теми же часами.
 * Кнопки баннера над доской (CHE-252): нажимает настоящая мышь, предлагают обе стороны, встречные предложения, обрыв связи.
 */
test.use(NO_WEBGL);

const API = process.env.E2E_API_URL;
test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

async function newPage(browser: Browser, viewport = DESKTOP) {
  const context = await browser.newContext({ viewport });
  return { context, page: await context.newPage() };
}

/** Партия 5+0 по ссылке: по одному ходу, потом сдаётся `loser`. */
async function playAndResign(w: Page, b: Page, loser: Page) {
  await w.goto('/play');
  const form = w.getByRole('form', { name: 'Игра с другом' });
  await form.getByText('5+0', { exact: true }).click();
  await form.getByText('Белые', { exact: true }).click();
  await form.getByRole('button', { name: 'Создать ссылку' }).click();
  const link = w.getByRole('textbox', { name: 'Ссылка-приглашение' });
  await expect(link).toHaveValue(/\/play\/.+\?code=/);

  await b.goto(await link.inputValue());
  await b.getByRole('button', { name: 'Принять вызов' }).click();
  await expect(w.getByText('Ваш ход')).toBeVisible({ timeout: 30_000 });

  await play(w, 'e2e4');
  await expect(square(b, 'e4')).toHaveAccessibleName(/белая пешка/, { timeout: 30_000 });
  await play(b, 'e7e5');
  await expect(square(w, 'e5')).toHaveAccessibleName(/чёрная пешка/, { timeout: 30_000 });

  await resign(loser);
  // На телефоне итог — сначала полоса «Партия окончена» под доской.
  for (const p of [w, b]) await expect(p.getByRole('dialog', { name: /^(Итог партии|Партия окончена)$/ })).toBeVisible({ timeout: 15_000 });
}

const card = (p: Page) => p.getByRole('dialog', { name: 'Итог партии' });
const bannerButton = (p: Page, name: 'Принять' | 'Отклонить') => p.getByTestId('rematch-banner').getByRole('button', { name });

/** id партии из адреса (у приглашённого в нём ещё и `?code=`). */
const gameId = (p: Page) => new URL(p.url()).pathname.split('/').at(-1)!;

/** Оба в одной новой партии 5+0, начинает `white` — прошлый раз он играл чёрными. */
async function expectNextGame(first: string, white: Page, black: Page) {
  for (const p of [white, black]) await expect.poll(() => gameId(p), { timeout: 15_000 }).not.toBe(first);
  expect(gameId(white)).toBe(gameId(black));
  // Белые внизу у белых, чёрные — у чёрных.
  await expect(white.locator('[data-square]').first()).toHaveAttribute('data-square', 'a8');
  await expect(black.locator('[data-square]').first()).toHaveAttribute('data-square', 'h1');
  for (const p of [white, black]) await expect(p.getByRole('timer', { name: 'Ваши часы' })).toHaveText('5:00');
  await play(white, 'd2d4');
  await expect(square(black, 'd4')).toHaveAccessibleName(/белая пешка/, { timeout: 15_000 });
}

test('онлайн-реванш: отмена, принятие (смена цветов и те же часы), отказ', async ({ browser }) => {
  test.setTimeout(180_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const w = white.page;
  const b = black.page;

  try {
    await playAndResign(w, b, b);
    const firstUrl = w.url();

    // 1. Предложение и отмена.
    await w.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Реванш' }).click();
    await expect(w.getByText('Ждём ответа соперника…')).toBeVisible();
    await expect(b.getByTestId('rematch-banner')).toContainText('зовёт на реванш', { timeout: 15_000 });

    await w.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Отменить' }).click();
    await expect(b.getByTestId('rematch-banner')).toHaveCount(0, { timeout: 15_000 });

    // 2. Повторное предложение и принятие → новая партия со сменой цветов и часами 5:00.
    await w.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Реванш' }).click();
    await expect(b.getByTestId('rematch-banner')).toContainText('зовёт на реванш', { timeout: 15_000 });
    await b.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Принять реванш' }).click();

    await expect(w).not.toHaveURL(firstUrl, { timeout: 15_000 });
    await expect(b).not.toHaveURL(firstUrl, { timeout: 15_000 });
    // Бывшие чёрные теперь играют белыми и ходят первыми.
    await expect(b.getByText('Ваш ход')).toBeVisible({ timeout: 15_000 });
    await expect(b.getByRole('timer', { name: 'Ваши часы' })).toHaveText('5:00');
    await expect(w.getByRole('timer', { name: 'Ваши часы' })).toHaveText('5:00');

    // 3. Отказ от реванша в новой партии.
    await resign(w);
    await expect(b.getByRole('dialog', { name: 'Итог партии' })).toBeVisible({ timeout: 15_000 });

    await b.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Реванш' }).click();
    await expect(w.getByTestId('rematch-banner')).toContainText('зовёт на реванш', { timeout: 15_000 });
    await w.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Отклонить' }).click();
    await expect(b.getByTestId('rematch-banner')).toContainText('Соперник отказался от реванша', { timeout: 15_000 });
    await expect(b.getByRole('dialog', { name: 'Итог партии' }).getByRole('button', { name: 'Реванш' })).toBeDisabled();
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

for (const [inviter, device, viewport] of [
  ['белые', 'десктоп', DESKTOP],
  ['чёрные', 'десктоп', DESKTOP],
  ['белые', 'телефон', PHONE],
  ['чёрные', 'телефон', PHONE],
] as const) {
  test(`баннер «зовёт на реванш»: зовут ${inviter}, «Принять» и «Отклонить» нажимаются, ${device}`, async ({ browser }) => {
    test.setTimeout(120_000);
    const byWhite = inviter === 'белые';
    const white = await newPage(browser, byWhite ? DESKTOP : viewport);
    const black = await newPage(browser, byWhite ? viewport : DESKTOP);
    try {
      const [from, to] = byWhite ? [white.page, black.page] : [black.page, white.page];
      await playAndResign(white.page, black.page, from);
      const first = gameId(from);

      await card(from).getByRole('button', { name: 'Реванш' }).click();
      await bannerButton(to, 'Принять').click({ timeout: 15_000 });
      await expectNextGame(first, black.page, white.page);

      // В новой партии зовёт тот же игрок, соперник отказывается.
      await resign(from);
      await card(from).getByRole('button', { name: 'Реванш' }).click();
      await bannerButton(to, 'Отклонить').click({ timeout: 15_000 });
      await expect(from.getByTestId('rematch-banner')).toContainText('Соперник отказался от реванша', { timeout: 15_000 });
      await expect(to.getByTestId('rematch-banner')).toHaveCount(0);
    } finally {
      await white.context.close();
      await black.context.close();
    }
  });
}

test('оба предложили реванш одновременно: одна новая партия на двоих', async ({ browser }) => {
  test.setTimeout(120_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const pages = [white.page, black.page];
  try {
    await playAndResign(white.page, black.page, black.page);
    const first = gameId(white.page);
    // Оба запроса ждут друг друга: ни один игрок ещё не видит предложения соперника.
    let release = () => {};
    const bothSent = new Promise<void>((resolve) => { release = resolve; });
    const sent: (string | null)[] = [];
    for (const p of pages) {
      await p.route('**/rematch', async (route) => {
        if (route.request().method() === 'POST' && sent.push(route.request().postData()) === 2) release();
        await bothSent;
        await route.continue();
      });
    }
    await Promise.all(pages.map((p) => card(p).getByRole('button', { name: 'Реванш' }).click()));
    await expectNextGame(first, black.page, white.page);
    expect(sent).toEqual(['{"action":"offer"}', '{"action":"offer"}']);
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

test('реванш и обрыв связи: предложение ждёт соперника, а позвавший возвращается сразу в новую партию', async ({ browser }) => {
  test.setTimeout(180_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const w = white.page;
  const b = black.page;
  const lost = 'Соединение потеряно, переподключаемся…';
  try {
    await playAndResign(w, b, b);
    const first = gameId(w);
    // Обрыв у того, кого зовут: после возврата предложение на месте.
    await card(w).getByRole('button', { name: 'Реванш' }).click();
    await expect(bannerButton(b, 'Принять')).toBeVisible({ timeout: 15_000 });
    await black.context.setOffline(true);
    await expect(b.getByText(lost)).toBeVisible();
    await expect(bannerButton(b, 'Принять')).toHaveCount(0);
    await black.context.setOffline(false);
    await expect(bannerButton(b, 'Принять')).toBeVisible({ timeout: 20_000 });

    // Пропадает позвавший: событие о согласии до него не дойдёт. Баннера нет, принять можно в карточке.
    await white.context.setOffline(true);
    await expect(w.getByText(lost)).toBeVisible();
    await card(b).getByRole('button', { name: 'Принять реванш' }).click();
    await expect(b.getByText('Ваш ход')).toBeVisible({ timeout: 15_000 });
    expect(gameId(w)).toBe(first);
    await white.context.setOffline(false);
    await expectNextGame(first, b, w);
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

test('соперник ушёл в ожидании: вернулся до срока — предложение ждёт, не вернулся — снято (CHE-290)', async ({ browser }) => {
  test.setTimeout(180_000);
  const white = await newPage(browser);
  const black = await newPage(browser);
  const w = white.page;
  const b = black.page;
  const note = card(w).getByTestId('rematch-note');
  const waiting = card(w).getByText('Ждём ответа соперника…');
  try {
    await playAndResign(w, b, b);
    const first = gameId(w);
    const game = b.url();
    await card(w).getByRole('button', { name: 'Реванш' }).click();
    await expect(bannerButton(b, 'Принять')).toBeVisible({ timeout: 15_000 });

    // Ушёл с партии и вернулся: предложение на месте.
    await b.goto('/about');
    await expect(note).toContainText('Соперник не на связи', { timeout: 15_000 });
    await b.goto(game);
    await expect(note).toBeEmpty({ timeout: 15_000 });
    await expect(waiting).toBeVisible();
    await expect(card(b).getByRole('button', { name: 'Принять реванш' })).toBeVisible({ timeout: 15_000 });

    // Ушёл насовсем: через 30 секунд предложение снято и на сервере.
    await b.goto('/about');
    await expect(note).toContainText('Соперник ушёл, предложение снято', { timeout: 50_000 });
    await expect(card(w).getByRole('button', { name: 'Реванш' })).toBeDisabled();
    await b.goto(game);
    await expect(card(b).getByRole('button', { name: 'Реванш', exact: true })).toBeEnabled({ timeout: 15_000 });

    // Повторный матч.
    await expect(card(w).getByRole('button', { name: 'Реванш' })).toBeEnabled({ timeout: 15_000 });
    await card(w).getByRole('button', { name: 'Реванш' }).click();
    await card(b).getByRole('button', { name: 'Принять реванш' }).click({ timeout: 15_000 });
    await expectNextGame(first, b, w);
  } finally {
    await white.context.close();
    await black.context.close();
  }
});

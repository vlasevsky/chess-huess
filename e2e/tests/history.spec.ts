import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL, play, resign } from './board2d';

/**
 * История партий против настоящего сервера (CHE-147, CHE-149): партия гостя переезжает в аккаунт и видна
 * на другом устройстве, доигранная без связи — уходит позже. Нужен `E2E_API_URL`, как в online-clock.spec.ts.
 */
test.use(NO_WEBGL);
test.skip(!process.env.E2E_API_URL, 'нужен сервер: задайте E2E_API_URL');

const rows = (page: Page) => page.getByTestId('history-list').getByRole('button');
const vsAi = (page: Page) => page.getByTestId('stats').getByRole('row', { name: /Против ИИ/ }).getByRole('cell');
const result = (page: Page) => page.getByRole('dialog', { name: 'Итог партии' });
const myTurn = (page: Page) => expect(page.locator('.play-status .s1')).toHaveText('Ваш ход', { timeout: 20_000 });

/** Продолжает подложенную партию (белые ставят мат в один ход) и доигрывает её. */
async function winVsAi(page: Page) {
  await page.evaluate(() => {
    const moves = ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'];
    localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves }));
  });
  await page.goto('/ai', { waitUntil: 'networkidle' });
  await myTurn(page);
  await play(page, 'h5f7');
  await expect(result(page)).toContainText('Победа!');
}

async function loseVsAi(page: Page) {
  await page.goto('/ai', { waitUntil: 'networkidle' });
  const form = page.getByRole('form', { name: 'Против ИИ' });
  await form.getByText('Белые', { exact: true }).click();
  await form.getByRole('button', { name: 'Начать партию' }).click();
  for (const uci of ['e2e4', 'd2d4']) {
    await myTurn(page);
    await play(page, uci);
  }
  await myTurn(page);
  await resign(page);
  await expect(result(page)).toContainText('Поражение');
}

test('партия гостя переезжает в аккаунт, доигранная без связи уходит позже', async ({ page, browser }) => {
  const id = `hist_${Date.now().toString(36)}`;
  await page.goto('/', { waitUntil: 'networkidle' });
  await winVsAi(page);

  // Гость: партия лежит в браузере.
  await page.goto('/profile', { waitUntil: 'networkidle' });
  await expect(rows(page)).toHaveCount(1);
  await expect(vsAi(page)).toHaveText(['1', '0', '0']);
  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  const signUp = page.getByRole('dialog', { name: 'Создать аккаунт' });
  await signUp.getByLabel('Почта').fill(`${id}@example.com`);
  await signUp.getByLabel('Пароль').fill('secret123');
  await signUp.getByLabel('Имя для друзей').fill(id);
  await signUp.getByRole('button', { name: 'Создать аккаунт' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click();
  await expect(page.getByText(`@${id}`)).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await expect(vsAi(page)).toHaveText(['1', '0', '0']);
  await expect.poll(() => page.evaluate(() => localStorage.getItem('chess.history.v1'))).toBeNull();

  // Сервер пропал: партия доиграна, ждёт в браузере и видна в истории.
  await page.route('**/api/v1/**', (r) => r.abort());
  await loseVsAi(page);
  await page.goto('/profile', { waitUntil: 'networkidle' });
  await expect(page.getByText(/Ждёт отправки в аккаунт: 1/)).toBeVisible();
  await expect(page.getByText('Не удалось загрузить историю')).toBeVisible();
  await expect(rows(page)).toHaveCount(1);
  await page.unroute('**/api/v1/**');
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(rows(page)).toHaveCount(2);
  await expect(vsAi(page)).toHaveText(['1', '0', '1']);

  // Другое устройство: те же партии, фильтр, разбор.
  const other = await (await browser.newContext()).newPage();
  await other.goto('/profile', { waitUntil: 'networkidle' });
  await other.getByRole('button', { name: 'Создать аккаунт' }).click();
  await other.getByRole('dialog').getByRole('button', { name: 'Войти', exact: true }).click();
  const signIn = other.getByRole('dialog', { name: 'Войти' });
  await signIn.getByLabel('Почта').fill(`${id}@example.com`);
  await signIn.getByLabel('Пароль').fill('secret123');
  await signIn.getByRole('button', { name: 'Войти' }).click();
  await expect(rows(other)).toHaveCount(2);
  await other.getByRole('radiogroup', { name: 'Итог' }).getByText('Победы').click();
  await expect(rows(other)).toHaveCount(1);
  await rows(other).click();
  await expect(other.getByRole('complementary', { name: 'Разбор партии из истории' })).toBeVisible();
  await other.getByRole('button', { name: 'К истории партий' }).click();
  await expect(rows(other)).toHaveCount(1);
});

test('время ходов, отмены и партия в один ход доходят до аккаунта (CHE-225)', async ({ page }) => {
  const id = `stat_${Date.now().toString(36)}`;
  await page.goto('/ai', { waitUntil: 'networkidle' });
  const form = page.getByRole('form', { name: 'Против ИИ' });
  await form.getByText('Белые', { exact: true }).click();
  await form.getByRole('button', { name: 'Начать партию' }).click();
  await myTurn(page);
  await play(page, 'e2e4');
  await myTurn(page);
  await page.getByRole('button', { name: 'Отменить' }).click();
  await play(page, 'd2d4');
  await myTurn(page);
  await resign(page);
  await expect(result(page)).toContainText('Поражение');

  // Гость: партия уже в истории, но разобрать её нельзя, и строка говорит почему.
  await page.goto('/profile', { waitUntil: 'networkidle' });
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toBeDisabled();
  await expect(rows(page)).toContainText('Партия короткая');

  await page.getByRole('button', { name: 'Создать аккаунт' }).click();
  const signUp = page.getByRole('dialog', { name: 'Создать аккаунт' });
  await signUp.getByLabel('Почта').fill(`${id}@example.com`);
  await signUp.getByLabel('Пароль').fill('secret123');
  await signUp.getByLabel('Имя для друзей').fill(id);
  await signUp.getByRole('button', { name: 'Создать аккаунт' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).click();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('chess.history.v1'))).toBeNull();
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page)).toBeDisabled();
  await expect(rows(page)).toContainText('Партия короткая');

  const token = await page.evaluate(() => JSON.parse(localStorage.getItem('chess.auth')!).accessToken as string);
  const get = async (path: string) => {
    const res = await page.request.get(`${process.env.E2E_API_URL}${path}`, { headers: { Authorization: `Bearer ${token}` } });
    expect(res.ok()).toBe(true);
    return res.json();
  };
  const [saved] = (await get('/me/games')).items;
  expect(saved.takebacks).toBe(1);
  const { moves } = (await get(`/games/${saved.id}`)) as { moves: { uci: string; timeMs: number; clockMs: null }[] };
  expect(moves).toHaveLength(2);
  expect(moves[0]!.uci).toBe('d2d4');
  // ИИ думает не меньше 400 мс (MIN_THINK_MS), игрок в этом сценарии — точно меньше минуты.
  expect(moves[1]!.timeMs).toBeGreaterThanOrEqual(400);
  for (const m of moves) {
    expect(m.timeMs).toBeGreaterThan(0);
    expect(m.timeMs).toBeLessThan(60_000);
    expect(m.clockMs).toBeNull();
  }
});

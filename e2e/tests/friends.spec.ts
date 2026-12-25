import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_WEBGL, play, resign } from './board2d';
import { openEnd } from './openReview';

/**
 * Друзья и вызов на партию против настоящего сервера (CHE-151, CHE-154): заявка по ссылке, поиск по имени,
 * вызов, партия, чужой профиль, отказ. Нужен `E2E_API_URL`, как в online-clock.spec.ts.
 */
test.use(NO_WEBGL);
const API = process.env.E2E_API_URL;
test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

/** Игрок с аккаунтом в своём браузере: регистрацию через форму проверяет account.spec.ts. */
async function newPlayer(browser: Browser, name: string, username: string): Promise<Page> {
  const post = (path: string, method: string, body: unknown, token?: string) =>
    fetch(API + path, {
      method,
      headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
      body: JSON.stringify(body),
    }).then((r) => r.json());
  const auth = await post('/auth/register', 'POST', { email: `${username}@example.com`, password: 'secret123', username });
  auth.profile = await post('/me', 'PATCH', { displayName: name }, auth.accessToken);
  const context = await browser.newContext();
  await context.addInitScript((value) => {
    if (!localStorage.getItem('chess.auth')) localStorage.setItem('chess.auth', value);
  }, JSON.stringify(auth));
  return context.newPage();
}

const link = (page: Page) => page.getByLabel('Ссылка «добавь меня»');
const incoming = (page: Page) => page.getByTestId('challenge-in');

test('заявка по ссылке, вызов, партия и отказ', async ({ browser }) => {
  test.setTimeout(120_000);
  const run = Date.now().toString(36);
  const sova = await newPlayer(browser, 'Сова', `sova_${run}`);
  const barsuk = await newPlayer(browser, 'Барсук', `barsuk_${run}`);

  // Барсук открывает ссылку Совы и просится в друзья, у Совы заявка появляется сама.
  await sova.goto('/friends', { waitUntil: 'networkidle' });
  await expect(link(sova)).toHaveValue(/\/player\/.+/);
  await barsuk.goto(await link(sova).inputValue(), { waitUntil: 'networkidle' });
  await expect(barsuk.getByText('История скрыта')).toBeVisible();
  await barsuk.getByRole('button', { name: 'Добавить в друзья: Сова' }).click();
  await expect(sova.getByRole('link', { name: 'Друзья, новых заявок: 1' })).toBeVisible();
  await sova.getByRole('button', { name: 'Принять заявку: Барсук' }).click();
  await expect(sova.getByTestId('player-row')).toContainText('в сети');
  await expect(barsuk.getByRole('button', { name: 'Сыграть: Сова' })).toBeVisible();
  await expect(barsuk.getByTestId('stats')).toBeVisible();

  // Сова зовёт, Барсук в это время смотрит главную.
  await barsuk.goto('/', { waitUntil: 'networkidle' });
  await sova.getByLabel('Найти игрока').fill(`barsuk_${run}`);
  await sova.getByRole('button', { name: 'Сыграть: Барсук' }).click();
  await sova.getByText('Белые', { exact: true }).click();
  await sova.getByText('3+2', { exact: true }).click();
  await sova.getByRole('button', { name: 'Вызвать' }).click();
  await expect(sova.getByTestId('challenge-out')).toContainText('Ждём ответа: Барсук');
  await expect(incoming(barsuk)).toContainText('Сова зовёт сыграть');
  await expect(incoming(barsuk)).toContainText('3+2, вы играете чёрными');
  await incoming(barsuk).getByRole('button', { name: 'Принять' }).click();

  // Партия открылась у обоих.
  for (const p of [sova, barsuk]) await expect(p).toHaveURL(/\/play\/[0-9a-f-]{36}$/);
  await expect(sova.getByText('Ваш ход')).toBeVisible();
  await play(sova, 'e2e4');
  await expect(barsuk.locator('.play-moves')).toContainText('e4');
  await play(barsuk, 'e7e5');
  await expect(sova.locator('.play-moves')).toContainText('e5');
  await resign(barsuk);
  await expect(sova.getByRole('dialog', { name: 'Партия окончена' })).toContainText('Вы победили');
  await openEnd(sova);
  await expect(sova.getByRole('button', { name: 'Добавить в друзья' })).toHaveCount(0);

  // Партия видна в профиле друга глазами друга.
  await sova.goto('/friends', { waitUntil: 'networkidle' });
  await sova.getByRole('link', { name: /Барсук/ }).click();
  await expect(sova.getByTestId('history-list').getByRole('button')).toHaveCount(1);
  await expect(sova.getByTestId('history-list')).toContainText('Поражение');

  // Второй вызов отклонён.
  await sova.getByRole('button', { name: 'Сыграть: Барсук' }).click();
  await sova.getByRole('button', { name: 'Вызвать' }).click();
  await incoming(barsuk).getByRole('button', { name: 'Отклонить' }).click();
  await expect(sova.getByTestId('challenge-closed')).toContainText('Вызов отклонён');
  await expect(incoming(barsuk)).toHaveCount(0);
});

test('приватность и удаление аккаунта глазами друга', async ({ browser }) => {
  test.setTimeout(120_000);
  const run = Date.now().toString(36);
  const lisa = await newPlayer(browser, 'Лиса', `lisa_${run}`);
  const volk = await newPlayer(browser, 'Волк', `volk_${run}`);
  await lisa.goto('/friends', { waitUntil: 'networkidle' });
  const lisaPage = await link(lisa).inputValue();
  await volk.goto(lisaPage, { waitUntil: 'networkidle' });
  await volk.getByRole('button', { name: 'Добавить в друзья: Лиса' }).click();
  await lisa.getByRole('button', { name: 'Принять заявку: Волк' }).click();
  await expect(volk.getByTestId('stats')).toBeVisible();

  // Лиса закрывает историю: другу её больше не видно.
  await lisa.getByRole('navigation', { name: 'Кабинет игрока' }).getByRole('link', { name: 'Аккаунт' }).click();
  await lisa.getByRole('radiogroup', { name: 'Кто видит мои партии и счёт' }).getByText('Никто').click();
  await expect(lisa.getByText('Сохранено')).toBeVisible();
  await lisa.reload({ waitUntil: 'networkidle' });
  await expect(lisa.getByRole('radiogroup', { name: 'Кто видит мои партии и счёт' }).getByLabel('Никто')).toBeChecked();
  await volk.reload({ waitUntil: 'networkidle' });
  await expect(volk.getByText('История скрыта')).toBeVisible();

  // Удаление: без имени кнопка закрыта, потом Лиса — гость, а у Волка пустой список и нет её страницы.
  await volk.goto('/friends', { waitUntil: 'networkidle' });
  await expect(volk.getByTestId('player-row')).toHaveCount(1);
  await lisa.getByRole('button', { name: 'Удалить…' }).click();
  const confirm = lisa.getByRole('button', { name: 'Удалить навсегда' });
  await expect(confirm).toBeDisabled();
  await lisa.getByLabel('Для удаления введите своё имя').fill(`lisa_${run}`);
  await confirm.click();
  await expect(lisa.getByRole('heading', { name: 'Аккаунт удалён' })).toBeVisible();
  await expect(volk.getByText('Пока никого')).toBeVisible();
  await volk.goto(lisaPage, { waitUntil: 'networkidle' });
  await expect(volk.getByRole('heading', { name: 'Игрока нет' })).toBeVisible();
});

import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL } from './board2d';

/**
 * Аккаунт против настоящего сервера (CHE-145): гость создаёт аккаунт, выходит, входит снова.
 * Нужен `E2E_API_URL`, как в online-clock.spec.ts. Вход через Google здесь не проверяется: нужен живой аккаунт Google,
 * его серверную часть закрывает GoogleAuthTest.
 */
test.use(NO_WEBGL);
test.skip(!process.env.E2E_API_URL, 'нужен сервер: задайте E2E_API_URL');

const dialog = (page: Page, name: string) => page.getByRole('dialog', { name });

test('гость создаёт аккаунт, выходит и входит снова', async ({ page, browser }) => {
  const id = `e2e_${Date.now().toString(36)}`;
  const email = `${id}@example.com`;

  await page.goto('/', { waitUntil: 'networkidle' });
  await page.getByRole('button', { name: /^Профиль/ }).click();
  const profile = dialog(page, 'Профиль и настройки');
  await profile.getByLabel('Ник', { exact: true }).fill('Ночная Сова');
  await profile.getByRole('button', { name: 'Сохранить' }).click();

  await page.getByRole('button', { name: 'Войти в аккаунт' }).click();
  await dialog(page, 'Войти').getByRole('button', { name: 'Создать' }).click();
  const signUp = dialog(page, 'Создать аккаунт');
  await signUp.getByLabel('Почта').fill(email);
  await signUp.getByLabel('Пароль').fill('secret123');
  await signUp.getByLabel('Имя для друзей').fill(id);
  await signUp.getByRole('button', { name: 'Создать аккаунт' }).click();

  // Профиль открылся сам: ник гостя перешёл, имя для друзей на месте.
  await expect(profile.getByText('Аккаунт создан.')).toBeVisible();
  await expect(profile.getByLabel('Ник', { exact: true })).toHaveValue('Ночная Сова');
  await expect(profile.getByLabel('Имя для друзей')).toHaveValue(id);
  await expect(profile.getByText(email)).toBeVisible();

  // Другое устройство: неверный пароль, потом верный — ник приходит с сервера.
  const other = await (await browser.newContext()).newPage();
  await other.goto('/', { waitUntil: 'networkidle' });
  await other.getByRole('button', { name: 'Войти в аккаунт' }).click();
  const signIn = dialog(other, 'Войти');
  await signIn.getByLabel('Почта').fill(email);
  await signIn.getByLabel('Пароль').fill('wrong-password');
  await signIn.getByRole('button', { name: 'Войти' }).click();
  await expect(signIn.getByRole('alert')).toHaveText('Неверная почта или пароль.');
  await signIn.getByLabel('Пароль').fill('secret123');
  await signIn.getByRole('button', { name: 'Войти' }).click();
  await expect(signIn).toBeHidden();
  await expect(other.getByRole('button', { name: 'Профиль: Ночная Сова' })).toBeVisible();

  // Выход с первого устройства: здесь новый гость, второе остаётся в аккаунте.
  await profile.getByRole('button', { name: 'Выйти' }).click();
  await expect(page.getByRole('button', { name: /^Профиль: Игрок #\d{3}$/ })).toBeVisible();
  await other.reload();
  await expect(other.getByRole('button', { name: 'Профиль: Ночная Сова' })).toBeVisible();
});

test('сбой обновления сессии не превращает игрока в гостя', async ({ page }) => {
  const id = `keep_${Date.now().toString(36)}`;
  const res = await page.request.post(`${process.env.E2E_API_URL}/auth/register`, {
    data: { email: `${id}@example.com`, password: 'secret123', username: id },
  });
  const auth = await res.json();
  // Access-токен просрочен, refresh-токен живой.
  auth.accessToken = `h.${Buffer.from(JSON.stringify({ exp: 1 })).toString('base64url')}.s`;
  await page.addInitScript((value) => {
    if (!localStorage.getItem('chess.auth')) localStorage.setItem('chess.auth', value);
  }, JSON.stringify(auth));
  const guests: string[] = [];
  page.on('request', (r) => r.url().endsWith('/auth/guest') && guests.push(r.url()));

  // Сервер не отвечает на обновление: игрок остаётся в аккаунте.
  await page.route('**/api/v1/auth/refresh', (r) => r.fulfill({ status: 503, body: 'bad gateway' }));
  await page.goto('/profile', { waitUntil: 'networkidle' });
  await expect(page.getByText(`@${id}`)).toBeVisible();
  await expect(page.getByText('Не удалось загрузить историю')).toBeVisible();

  // Сервер вернулся: та же сессия продолжается без входа.
  await page.unroute('**/api/v1/auth/refresh');
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByText('Сыгранных партий пока нет')).toBeVisible();
  await expect(page.getByText(`@${id}`)).toBeVisible();

  // Сессию отозвали: зовём войти, гостя сами не создаём.
  await page.route('**/api/v1/auth/refresh', (r) =>
    r.fulfill({ status: 401, contentType: 'application/json', body: '{"error":{"code":"invalid_token","message":""}}' }),
  );
  await page.evaluate(() => {
    const a = JSON.parse(localStorage.getItem('chess.auth')!);
    a.accessToken = `h.${btoa(JSON.stringify({ exp: 1 }))}.s`;
    localStorage.setItem('chess.auth', JSON.stringify(a));
  });
  await page.reload({ waitUntil: 'networkidle' });
  await expect(page.getByText('Сессия закончилась')).toBeVisible();
  expect(guests).toEqual([]);
});

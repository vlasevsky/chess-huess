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

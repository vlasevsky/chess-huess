import { expect, test, type Page } from '@playwright/test';
import { game, GAME_ID, mockApi } from './mockApi';

/**
 * Настройки партии (CHE-281): контроль времени словами, свой выбор у каждого режима и у каждого игрока.
 * Сервер — mockApi, вход подменён здесь же.
 */
const NOTES = {
  '1+1': '1 минута каждому, за ход добавляется 1 секунда',
  '3+2': '3 минуты каждому, за ход добавляется 2 секунды',
  '5+0': '5 минут каждому, без прибавки за ход',
  '10+0': '10 минут каждому, без прибавки за ход',
  'Без лимита': 'Время не ограничено ни на партию, ни на ход',
};
type Control = keyof typeof NOTES;
const FRIEND = Object.keys(NOTES) as Control[];
const RATED: Control[] = ['3+2', '5+0', '10+0'];

const radio = (page: Page, name: string) => page.getByRole('radio', { name, exact: true });
/** Радиокнопка спрятана, нажимают подпись. */
const press = (page: Page, name: string) => page.locator('.chip, .segment label').filter({ hasText: name }).click();
const level = (page: Page) => page.locator('.level-title');
const start = (page: Page) => page.locator('.panel-foot .btn.primary');
const home = async (page: Page) => {
  await page.goto('/');
  await expect(radio(page, 'Рейтинговая игра')).toBeEnabled();
};

async function checkNotes(page: Page, controls: Control[]) {
  await expect(page.locator('.chip')).toHaveText(controls);
  const y = (await start(page).boundingBox())!.y;
  for (const control of controls) {
    await press(page, control);
    const note = page.locator('.time-note');
    await expect(note).toHaveText(NOTES[control]);
    await expect(note).toBeInViewport({ ratio: 1 });
    expect((await start(page).boundingBox())!.y, `${control}: кнопка на месте`).toBeCloseTo(y, 0);
  }
}

for (const [width, height] of [[1440, 900], [1280, 720], [390, 844]] as const) {
  for (const fonts of [true, false]) {
    test(`подпись под каждым контролем, ${width}×${height}${fonts ? '' : ', без веб-шрифтов'}`, async ({ page }) => {
      test.setTimeout(120_000);
      await page.setViewportSize({ width, height });
      if (!fonts) await page.route('**/*.woff2', (r) => r.abort());
      await mockApi(page);
      await home(page);
      await radio(page, 'Рейтинговая игра').click();
      await checkNotes(page, RATED);
      await radio(page, 'С другом по ссылке').click();
      await checkNotes(page, FRIEND);
      for (const path of ['/play', '/ai']) {
        await page.goto(path);
        await checkNotes(page, FRIEND);
      }
    });
  }
}

test('у каждого режима свой выбор, он переживает обновление страницы', async ({ page }) => {
  test.setTimeout(120_000);
  await mockApi(page);
  await home(page);
  await page.getByRole('button', { name: 'Следующий уровень' }).click();
  await press(page, 'Чёрные');
  const monster = (await level(page).textContent())!;
  await radio(page, 'Рейтинговая игра').click();
  await press(page, '10+0');
  await radio(page, 'С другом по ссылке').click();
  await press(page, 'Белые');
  await press(page, '3+2');

  await page.reload();
  await expect(radio(page, 'С другом по ссылке')).toBeChecked();
  await expect(radio(page, 'Белые')).toBeChecked();
  await expect(radio(page, '3+2')).toBeChecked();
  await expect(page.locator('.time-note')).toHaveText(NOTES['3+2']);
  await radio(page, 'Рейтинговая игра').click();
  await expect(radio(page, '10+0')).toBeChecked();
  await radio(page, 'Против ИИ').click();
  await expect(level(page)).toHaveText(monster);
  await expect(radio(page, 'Чёрные')).toBeChecked();

  // /ai: уровень и цвет те же, время своё; на главной часы сами не включаются.
  await page.goto('/ai');
  await expect(level(page)).toHaveText(monster);
  await expect(radio(page, 'Чёрные')).toBeChecked();
  await expect(radio(page, 'Без лимита')).toBeChecked();
  await press(page, '1+1');
  await page.reload();
  await expect(radio(page, '1+1')).toBeChecked();
  await home(page);
  await radio(page, 'Против ИИ').click();
  await start(page).click();
  await expect(page).toHaveURL(/\/ai$/);
  await expect(page.getByRole('timer')).toHaveCount(0);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('chess.ai')!).preset)).toBeUndefined();
});

test('недоступные старые значения сбрасываются, остальные остаются', async ({ page }) => {
  await mockApi(page);
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() =>
    localStorage.setItem('chess.home', JSON.stringify({ state: { mode: 'friend', level: 9, aiColor: 'b', friendColor: 'w', friendPreset: '15+10', ratedPreset: '1+1' }, version: 2 })),
  );
  await home(page);
  await expect(radio(page, 'С другом по ссылке')).toBeChecked();
  await expect(radio(page, 'Белые')).toBeChecked();
  await expect(radio(page, '5+0')).toBeChecked();
  await radio(page, 'Рейтинговая игра').click();
  await expect(radio(page, '5+0')).toBeChecked();
  await radio(page, 'Против ИИ').click();
  await expect(radio(page, 'Чёрные')).toBeChecked();
  await expect(level(page)).toHaveText('Пупсик');
  expect(errors).toEqual([]);
});

test('чужое приглашение показывает свои условия и не меняет сохранённый выбор', async ({ page }) => {
  await mockApi(page, { account: false, kind: 'invite', timeControl: null });
  await home(page);
  await radio(page, 'С другом по ссылке').click();
  await press(page, 'Чёрные');
  await press(page, '3+2');
  const saved = () => page.evaluate(() => localStorage.getItem('chess.home'));
  const before = await saved();
  expect(before).toContain('3+2');

  await page.goto(`/play/${GAME_ID}?code=AbCd1234`);
  await expect(page.getByText('без лимита', { exact: true })).toBeVisible();
  await expect(page.getByText(NOTES['Без лимита'])).toBeVisible();
  await expect(page.getByText('Вы играете белыми')).toBeVisible();
  expect(await saved()).toBe(before);

  // Принял вызов: партия идёт по условиям автора, выбор прежний.
  await page.route('**/api/v1/games/*/join', (r) => r.fulfill({ json: { ...game('active', null), clock: null } }));
  await page.getByRole('button', { name: 'Принять вызов' }).click();
  await expect(page.getByText(/^С другом по ссылке · без лимита/)).toBeVisible();
  expect(await saved()).toBe(before);
  await home(page);
  await expect(radio(page, '3+2')).toBeChecked();
  await expect(radio(page, 'Чёрные')).toBeChecked();
});

/** Вход по почте: `anna@example.com` → аккаунт `anna`. */
async function mockLogin(page: Page) {
  await page.route('**/api/v1/auth/login', (r) => {
    const id = (r.request().postDataJSON() as { email: string }).email.split('@')[0]!;
    return r.fulfill({ json: tokens(id) });
  });
  await page.route('**/api/v1/auth/logout', (r) => r.fulfill({ status: 204 }));
  // Профиль — того, чей токен: в mockApi игрок один.
  await page.route('**/api/v1/me', (r) => {
    const id = (r.request().headers().authorization ?? '').split('.').at(-1)!;
    return r.fulfill({ json: tokens(id).profile });
  });
}
const tokens = (id: string) => ({
  accessToken: `x.${Buffer.from(JSON.stringify({ exp: 4102444800 })).toString('base64')}.${id}`,
  refreshToken: `refresh-${id}`,
  profile: {
    id, username: id, displayName: id, avatar: 1, avatarUrl: null, rating: 1200, ratingProvisional: false, isGuest: false,
    createdAt: '2026-01-01T00:00:00Z', email: `${id}@example.com`, hasPassword: true, hasGoogle: false,
  },
});

async function login(page: Page, id: string) {
  await page.getByRole('button', { name: 'Войти в аккаунт' }).click();
  const dialog = page.getByRole('dialog', { name: 'Войти' });
  await dialog.getByLabel('Почта').fill(`${id}@example.com`);
  await dialog.getByLabel('Пароль').fill('secret123');
  await dialog.getByRole('button', { name: 'Войти', exact: true }).click();
  await expect(dialog).toBeHidden();
}
async function logout(page: Page) {
  await page.getByRole('button', { name: /^Профиль/ }).click();
  await page.getByRole('button', { name: 'Выйти' }).click();
}

test('первый визит — CHE-244; выход и смена аккаунта чужой выбор не показывают', async ({ page }) => {
  test.setTimeout(150_000);
  await mockApi(page, { account: false });
  await mockLogin(page);
  await home(page);
  const firstVisit = async () => {
    await expect(page.locator('.mode .t')).toHaveText(['Рейтинговая игра', 'Против ИИ', 'С другом по ссылке']);
    await expect(radio(page, 'Против ИИ')).toBeChecked();
    await expect(level(page)).toHaveText('Пупсик');
    await expect(radio(page, 'Белые')).toBeChecked();
  };
  await firstVisit();

  // Гость выбрал рейтинговую игру и вошёл: она осталась выбранной.
  await radio(page, 'Рейтинговая игра').click();
  await expect(start(page)).toHaveText('Создать аккаунт');
  await login(page, 'anna');
  await expect(radio(page, 'Рейтинговая игра')).toBeChecked();
  await expect(start(page)).toHaveText('Найти соперника');
  await press(page, '10+0');

  await logout(page);
  await firstVisit();
  await page.reload();
  await firstVisit();

  await login(page, 'boris');
  await firstVisit();
  await radio(page, 'Рейтинговая игра').click();
  await expect(radio(page, '5+0')).toBeChecked();
  await press(page, '3+2');
  await logout(page);

  await login(page, 'anna');
  await expect(radio(page, 'Рейтинговая игра')).toBeChecked();
  await expect(radio(page, '10+0')).toBeChecked();
  await page.reload();
  await expect(radio(page, '10+0')).toBeChecked();
});

test('хранилище браузера переполнено: выбор работает до закрытия страницы', async ({ page }) => {
  await mockApi(page, { account: false });
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.addInitScript(() => {
    const set = Storage.prototype.setItem;
    Storage.prototype.setItem = function (key, value) {
      if (key.startsWith('chess.home')) throw new DOMException('full', 'QuotaExceededError');
      set.call(this, key, value);
    };
  });
  await home(page);
  await radio(page, 'С другом по ссылке').click();
  await press(page, '1+1');
  await page.getByRole('link', { name: 'О проекте' }).click();
  await expect(page).toHaveURL(/about/);
  await page.goBack();
  await expect(radio(page, '1+1')).toBeChecked();
  expect(errors).toEqual([]);
});

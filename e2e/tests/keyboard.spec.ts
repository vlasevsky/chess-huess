import { expect, test, type Browser, type Locator, type Page } from '@playwright/test';
import { mockApi } from './mockApi';

/**
 * Поля ввода при открытой экранной клавиатуре (CHE-271, docs/design/responsive.md): поле, подпись и ошибка в видимой части,
 * последняя кнопка достижима, прокрутка одна, после скрытия всё на месте. В Chromium клавиатуры нет: уменьшаем
 * `visualViewport`, как это делают iOS Safari и Android Chrome, а её место закрываем плашкой.
 */
const SIZES = [
  { name: 'iPhone SE', width: 320, height: 568, keyboard: 253 },
  { name: 'iPhone с панелями браузера', width: 390, height: 664, keyboard: 336 },
  { name: 'Android', width: 412, height: 839, keyboard: 310 },
  { name: 'телефон боком', width: 667, height: 375, keyboard: 209 },
  { name: 'планшет стоя', width: 768, height: 1024, keyboard: 320 },
  { name: 'планшет боком', width: 1024, height: 768, keyboard: 400 },
];
type Size = (typeof SIZES)[number];

declare global {
  interface Window {
    setKeyboard: (px: number) => void;
  }
}

async function open(browser: Browser, baseURL: string | undefined, { width, height }: { width: number; height: number }, url: string, account = false) {
  const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await mockApi(page, { account });
  await page.addInitScript(() => {
    let keyboard = 0;
    const view = Object.defineProperties(new EventTarget(), {
      width: { get: () => innerWidth },
      height: { get: () => innerHeight - keyboard },
      offsetTop: { value: 0 },
      offsetLeft: { value: 0 },
      scale: { value: 1 },
    });
    Object.defineProperty(window, 'visualViewport', { value: view });
    window.setKeyboard = (px) => {
      keyboard = px;
      document.querySelector('#kb')?.remove();
      if (px) {
        const plate = Object.assign(document.createElement('div'), { id: 'kb', textContent: 'клавиатура' });
        plate.style.cssText = `position:fixed;inset:auto 0 0;height:${px}px;z-index:9999;display:grid;place-items:center;background:#cfd6de;color:#55606c;font:600 15px sans-serif`;
        document.body.append(plate);
      }
      view.dispatchEvent(new Event('resize'));
    };
  });
  await page.goto(url, { waitUntil: 'networkidle' });
  return page;
}
const keyboard = (page: Page, px: number) => page.evaluate((v) => window.setKeyboard(v), px);

/** Элемент целиком над клавиатурой, и по нему попадает палец. */
async function expectSeen(target: Locator, bottom: number, message: string) {
  await expect
    .poll(
      () =>
        target.evaluate((el, edge) => {
          const b = el.getBoundingClientRect();
          if (b.top < -0.6 || b.bottom > edge + 0.6) return `не видно: ${Math.round(b.top)}…${Math.round(b.bottom)} из ${edge}`;
          const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
          return hit && (el.contains(hit) || hit.contains(el)) ? 'ok' : `закрыт: ${hit?.className}`;
        }, bottom),
      { message },
    )
    .toBe('ok');
}
const group = (page: Page, label: string) => page.locator('.group', { has: page.getByLabel(label, { exact: true }) });

/** Касание поля поднимает клавиатуру: поле с подписью и подсказкой или ошибкой видно целиком. */
async function tapField(page: Page, size: Size, label: string) {
  await page.getByLabel(label, { exact: true }).tap();
  await keyboard(page, size.keyboard);
  await expectSeen(group(page, label), size.height - size.keyboard, label);
}

const scrollers = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('.scrim, .scrim *')]
      .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)
      .map((el) => el.className),
  );
/** Через три кадра: показ поля, которое только что коснулись, приходит на кадр позже и вернул бы прокрутку назад. */
const scrollToEnd = (page: Page) =>
  page.locator('.scrim').evaluate(async (el) => {
    for (let i = 0; i < 3; i++) await new Promise(requestAnimationFrame);
    el.scrollTo(0, el.scrollHeight);
  });
const signUp = async (page: Page) => {
  await page.getByRole('button', { name: 'Войти в аккаунт' }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Создать' }).tap();
};

for (const size of SIZES) {
  const top = size.height - size.keyboard;
  const name = `${size.name}, ${size.width}×${size.height}`;

  test(`вход и регистрация: поле и ошибка над клавиатурой (${name})`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, size, '/');
    await signUp(page);
    const dialog = page.getByRole('dialog');
    const full = (await dialog.boundingBox())!;

    await tapField(page, size, 'Почта');
    await page.keyboard.type('owl@example');
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Пароль')).toBeFocused();
    await expectSeen(group(page, 'Пароль'), top, 'Enter ведёт к паролю');
    await page.keyboard.type('123');
    await page.keyboard.press('Enter');
    await expect(page.getByLabel('Имя для друзей')).toBeFocused();
    await expectSeen(group(page, 'Имя для друзей'), top, 'Enter ведёт к имени');
    await page.keyboard.type('сова');
    await page.keyboard.press('Enter');

    // Ошибки у всех трёх: фокус на первой, причина видна.
    await expect(page.getByLabel('Почта')).toBeFocused();
    await expect(group(page, 'Почта').getByRole('alert')).toBeVisible();
    await expectSeen(group(page, 'Почта'), top, 'ошибка почты');
    for (const label of ['Пароль', 'Имя для друзей']) {
      await tapField(page, size, label);
      await expectSeen(group(page, label).getByRole('alert'), top, `ошибка: ${label}`);
    }

    // До последней кнопки можно докрутить, крутится только подложка.
    expect((await scrollers(page)).filter((c) => !c.includes('scrim'))).toEqual([]);
    await scrollToEnd(page);
    await expectSeen(dialog.locator('.auth-switch'), top, 'последняя кнопка');

    // Касание мимо прячет клавиатуру, окно и текст на месте.
    await page.getByLabel('Почта').tap();
    await page.locator('.scrim').dispatchEvent('pointerdown');
    await keyboard(page, 0);
    await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await expect.poll(async () => Math.round((await dialog.boundingBox())!.width)).toBe(Math.round(full.width));
    const box = (await dialog.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(size.height);
    await expect(page.getByLabel('Почта')).toHaveValue('owl@example');
    await expect(page.getByLabel('Пароль')).toHaveValue('123');
    await expect(page.getByLabel('Имя для друзей')).toHaveValue('сова');
    expect(await page.evaluate(() => document.documentElement.dataset.kb)).toBeUndefined();
    await page.context().close();
  });

  test(`ник и удаление аккаунта над клавиатурой (${name})`, async ({ browser, baseURL }) => {
    const page = await open(browser, baseURL, size, '/profile/account', true);
    await page.getByRole('button', { name: /^Профиль/ }).tap();
    await tapField(page, size, 'Ник');
    await page.getByLabel('Ник', { exact: true }).fill('');
    await expectSeen(group(page, 'Ник').getByRole('alert'), top, 'ошибка ника');
    await tapField(page, size, 'Имя для друзей');
    await scrollToEnd(page);
    await expectSeen(page.getByRole('button', { name: 'Сохранить' }), top, '«Сохранить»');
    await keyboard(page, 0);
    await page.getByRole('dialog').getByRole('button', { name: 'Закрыть' }).tap();

    await page.getByRole('button', { name: 'Удалить…' }).tap();
    await tapField(page, size, 'Для удаления введите своё имя');
    const last = page.getByRole('button', { name: 'Оставить аккаунт' });
    await last.evaluate((el) => el.scrollIntoView({ block: 'nearest' }));
    await page.evaluate(() => {
      for (const el of [document.scrollingElement!, ...document.querySelectorAll('.panel, .panel-body')]) el.scrollTo(0, el.scrollHeight);
    });
    await expectSeen(last, top, 'последняя кнопка удаления');
    await page.context().close();
  });
}

test('поворот, автозаполнение и повторное открытие не стирают набранное', async ({ browser, baseURL }) => {
  // Разминка с ИИ: стоя шапка другая, чем боком (CHE-245), окно входа её смену переживает.
  const page = await open(browser, baseURL, { width: 844, height: 390 }, '/ai');
  await page.getByRole('button', { name: /^Профиль/ }).tap();
  await page.getByRole('dialog').getByRole('button', { name: 'Войти' }).tap();
  // Браузер подставляет оба поля сразу и сообщает об этом событием input.
  await page.evaluate(() => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    for (const [name, value] of [['email', 'owl@example.com'], ['password', 'secret123']] as const) {
      const input = document.querySelector<HTMLInputElement>(`.auth-modal input[name="${name}"]`)!;
      set.call(input, value);
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  });
  await page.getByLabel('Почта').tap();
  await keyboard(page, 200);
  for (const [width, height, px] of [[390, 844, 336], [844, 390, 200], [390, 844, 336]] as const) {
    await page.setViewportSize({ width, height });
    await keyboard(page, px);
    await expect(page.getByLabel('Почта')).toHaveValue('owl@example.com');
    await expect(page.getByLabel('Пароль')).toHaveValue('secret123');
    await expectSeen(group(page, 'Почта'), height - px, `почта после поворота ${width}×${height}`);
  }
  await keyboard(page, 0);
  // Вход открыт из профиля: крестик возвращает в него (CHE-275).
  await page.getByRole('dialog', { name: 'Войти' }).getByRole('button', { name: 'Закрыть' }).tap();
  await page.getByRole('dialog', { name: 'Профиль и настройки' }).getByRole('button', { name: 'Закрыть' }).tap();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await page.context().close();
});

test('клавиша ввода отправляет вход один раз', async ({ browser, baseURL }) => {
  const page = await open(browser, baseURL, { width: 390, height: 664 }, '/');
  let sent = 0;
  await page.route('**/api/v1/auth/login', async (route) => {
    sent++;
    await new Promise((r) => setTimeout(r, 400));
    await route.fulfill({ status: 401, json: { error: { code: 'invalid_credentials', message: '' } } });
  });
  await page.getByRole('button', { name: 'Войти в аккаунт' }).tap();
  await page.getByLabel('Почта').fill('owl@example.com');
  await page.getByLabel('Пароль').fill('wrong-password');
  await expect(page.getByLabel('Пароль')).toHaveAttribute('enterkeyhint', 'go');
  for (let i = 0; i < 4; i++) await page.keyboard.press('Enter');
  await expect(page.getByRole('dialog').getByRole('alert')).toBeVisible();
  expect(sent).toBe(1);
  await expect(page.getByLabel('Почта')).toHaveValue('owl@example.com');
  await page.context().close();
});

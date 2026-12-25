import { expect, test, type Browser, type Page } from '@playwright/test';
import { GAME_ID, mockApi } from './mockApi';

/**
 * Окно «Сдаться?» (CHE-267): обе кнопки на экране и не мельче пальца, клавиатура, доступные названия,
 * сдача уходит один раз. Описание — docs/design/match.md.
 */
const SIZES = [
  { width: 320, height: 460 },
  { width: 320, height: 568 },
  { width: 390, height: 844 },
  { width: 667, height: 375 },
  { width: 844, height: 390 },
  { width: 1440, height: 900 },
];

async function openGame(browser: Browser, baseURL: string | undefined, viewport: { width: number; height: number }, url = '/ai') {
  const touch = viewport.width < 1200;
  const context = await browser.newContext({ baseURL, viewport, hasTouch: touch, isMobile: touch, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await mockApi(page, { kind: 'active' });
  const save = JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] });
  await page.addInitScript((value) => localStorage.setItem('chess.ai', value), save);
  await page.goto(url);
  return page;
}

const dialogOf = (page: Page) => page.getByRole('alertdialog', { name: 'Сдаться?' });
async function ask(page: Page) {
  const more = page.locator('.ph-bar').getByRole('button', { name: 'Ещё' });
  await page.locator('.actions').or(more).first().waitFor();
  if (await more.isVisible()) await more.click();
  await page.getByRole('button', { name: 'Сдаться' }).click();
  await expect(dialogOf(page)).toBeVisible();
}

for (const size of SIZES) {
  test(`окно и кнопки (${size.width}×${size.height})`, async ({ browser, baseURL }) => {
    const page = await openGame(browser, baseURL, size);
    await ask(page);
    const dialog = dialogOf(page);
    await expect(dialog).toHaveAccessibleDescription('Партия будет засчитана как поражение.');
    for (const name of ['Закрыть', 'Продолжить игру', 'Сдаться']) {
      const button = dialog.getByRole('button', { name, exact: true });
      await expect(button).toBeInViewport({ ratio: 0.99 });
      const box = (await button.boundingBox())!;
      expect(box.width, name).toBeGreaterThanOrEqual(44);
      expect(box.height, name).toBeGreaterThanOrEqual(44);
    }
    // Картинки загружены, пешка видна всегда, монстры — когда хватает высоты; за край ничего не выходит.
    await expect.poll(() => dialog.locator('.resign-art').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    expect((await dialog.locator('.resign-art').boundingBox())!.height).toBeGreaterThan(80);
    const monsters = dialog.locator('.resign-mon');
    if (size.height < 540) await expect(monsters.first()).toBeHidden();
    else for (const monster of await monsters.all()) await expect(monster).toBeInViewport({ ratio: 0.99 });
    expect(await page.locator('.scrim').evaluate((el) => el.scrollHeight - el.clientHeight), 'окно без прокрутки').toBeLessThanOrEqual(0);
    await page.context().close();
  });
}

test('клавиатура: фокус на безопасной кнопке, Tab внутри окна, Esc и крестик возвращают в позицию', async ({ browser, baseURL }) => {
  const page = await openGame(browser, baseURL, { width: 1440, height: 900 });
  const dialog = dialogOf(page);
  const focused = (name: string) => expect(dialog.getByRole('button', { name, exact: true })).toBeFocused();
  const stillPlaying = async () => {
    await expect(dialog).toHaveCount(0);
    await expect(page.getByRole('dialog', { name: 'Итог партии' })).toHaveCount(0);
    await expect(page.locator('.cb-sq[data-square="e4"]')).toHaveAccessibleName(/белая пешка/);
    await expect(page.getByRole('button', { name: 'Сдаться' })).toBeFocused();
  };

  await page.getByRole('button', { name: 'Сдаться' }).waitFor();
  await page.getByRole('button', { name: 'Сдаться' }).press('Enter');
  await focused('Продолжить игру');
  await page.keyboard.press('Tab');
  await focused('Сдаться');
  await page.keyboard.press('Tab');
  await focused('Закрыть');
  await page.keyboard.press('Shift+Tab');
  await focused('Сдаться');
  await page.keyboard.press('Escape');
  await stillPlaying();

  // Клик по тексту окна не уводит фокус наружу: Esc по-прежнему закрывает.
  await ask(page);
  await dialog.getByText('Партия будет засчитана').click();
  await page.keyboard.press('Escape');
  await stillPlaying();

  await ask(page);
  await dialog.getByRole('button', { name: 'Закрыть' }).click();
  await stillPlaying();

  // Enter сразу после открытия — «Продолжить игру», а не сдача.
  await ask(page);
  await page.keyboard.press('Enter');
  await stillPlaying();

  await ask(page);
  await dialog.getByRole('button', { name: 'Сдаться' }).dblclick();
  await expect(page.getByRole('dialog', { name: 'Итог партии' })).toContainText('Вы сдались');
});

test('онлайн: на сервер уходит одна сдача', async ({ browser, baseURL }) => {
  const page = await openGame(browser, baseURL, { width: 1440, height: 900 }, `/play/${GAME_ID}`);
  let requests = 0;
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(`**/games/${GAME_ID}/resign`, async (route) => {
    if (route.request().method() === 'POST') requests += 1;
    await held;
    await route.fallback();
  });
  await ask(page);
  await dialogOf(page).getByRole('button', { name: 'Сдаться' }).dblclick();
  await expect.poll(() => requests).toBe(1);
  // Ответа ещё нет: вторая попытка запрос не повторяет.
  await ask(page);
  await dialogOf(page).getByRole('button', { name: 'Сдаться' }).click();
  await page.waitForTimeout(300);
  expect(requests).toBe(1);
  answer();
  await page.context().close();
});

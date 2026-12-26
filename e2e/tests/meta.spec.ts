import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL, resign } from './board2d';
import { mockApi } from './mockApi';

/** Мета-игры (CHE-160…163): панель слева, бонус дня, задача дня, инвентарь, «Сдаться?». */
test.use({ ...NO_WEBGL, viewport: { width: 1280, height: 720 } });

const balance = (page: Page) => page.locator('.brain-val');

test('бонус дня: закрытие начисляет один раз, перезагрузка не даёт повторить', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('hud-daily-btn').click();
  await page.keyboard.press('Escape');
  await expect(balance(page)).toHaveText('55');
  await page.reload();
  await page.getByTestId('hud-daily-btn').click();
  await page.getByTestId('daily-bonus-modal').getByText('Закрыть', { exact: true }).click();
  await expect(balance(page)).toHaveText('55');
});

test('бонус дня: вторая открытая вкладка не выдаёт награду ещё раз', async ({ page, context }) => {
  await page.goto('/');
  const second = await context.newPage();
  await second.goto('/');
  await second.getByTestId('hud-daily-btn').click();
  await page.getByTestId('hud-daily-btn').click();
  await page.keyboard.press('Escape');
  await expect(balance(second)).toHaveText('55');
  await second.keyboard.press('Escape');
  await expect(second.getByTestId('daily-bonus-modal')).toHaveCount(0);
  await expect(balance(second)).toHaveText('55');
});

test('бонус дня: 7-й день даёт 40 мозгов и монстра в альбом', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('chess.dailyBonus'))
      localStorage.setItem('chess.dailyBonus', JSON.stringify({ state: { streakDay: 7, lastClaimDate: null }, version: 1 }));
    if (!localStorage.getItem('chess.brains.v1'))
      localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance: 100 }, version: 0 }));
  });
  await page.goto('/');
  await page.getByTestId('hud-daily-btn').click();
  const modal = page.getByTestId('daily-bonus-modal');
  await modal.getByRole('button', { name: 'Забрать награду' }).click();
  await expect(modal.getByRole('status')).toContainText('+40 мозгов');
  await expect(modal.getByTestId('album-new')).toBeVisible();
  await expect(balance(page)).toHaveText('140');
  await page.waitForTimeout(600); // та же кнопка: сразу второе нажатие — двойной щелчок (CHE-265)
  await modal.getByText('Закрыть', { exact: true }).click();
  await page.getByTestId('hud-album-btn').click();
  await expect(page.locator('.album-card:not(.locked)')).toHaveCount(2); // Рожок открыт сразу
});

test('задача дня: одна сложность в сутки, прямая ссылка просит выбрать', async ({ page }) => {
  await page.goto('/tasks');
  await page.getByRole('button', { name: 'Выбрать задачу' }).click();
  await expect(page.getByTestId('task-card-hard').getByText('Реально сложно', { exact: true })).toBeVisible();
  // Монстры на карточках одного размера (CHE-168): у файлов общее полотно.
  const sizes = await page.locator('.task-avatar').evaluateAll((els) =>
    Promise.all((els as HTMLImageElement[]).map(async (i) => (await i.decode(), `${i.naturalWidth}x${i.naturalHeight}`))),
  );
  expect(sizes).toEqual(['300x248', '300x248', '300x248']);
  await page.getByTestId('task-card-hard').getByRole('link', { name: 'Начать' }).click();
  await expect(page.locator('.puzzle-goal')).toContainText(/Поставьте мат за|Найдите сильнейшее продолжение за/);
  await page.getByTestId('hud-tasks-btn').click();
  await expect(page.getByTestId('task-card-easy').getByRole('button')).toBeDisabled();
  await expect(page.getByTestId('task-card-medium').getByRole('button')).toBeDisabled();
});

test('инвентарь: влезает в 1280×720, покупка через «Вы уверены?» сразу меняет доску', async ({ page }) => {
  await page.addInitScript(() => {
    if (!localStorage.getItem('chess.brains.v1'))
      localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance: 200 }, version: 0 }));
  });
  await page.goto('/');
  await page.getByTestId('hud-inventory-btn').click();
  for (const part of [page.getByTestId('inventory-modal'), page.locator('.meta-header-img')]) {
    const box = (await part.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(720);
  }
  // Вторая строка карточек видна целиком, прокручивать не нужно (CHE-205).
  for (const [tab, last] of [['Фигуры', 'inv-pieces-album'], ['Фоны', 'inv-background-album'], ['Доски', 'inv-board-stickers']] as const) {
    await page.getByRole('tab', { name: tab }).click();
    await expect(page.getByTestId(last)).toBeInViewport({ ratio: 1 });
  }
  await page.getByTestId('inv-board-classic').getByRole('button', { name: /Купить за/ }).click();
  await expect(page.getByTestId('buy-confirm-balance')).toContainText('Стоимость: 50 · Останется: 150 мозгов');
  await page.getByTestId('inventory-buy-confirm').getByRole('button', { name: 'ДА' }).click();
  await expect(balance(page)).toHaveText('150');
  await expect(page.locator('html')).toHaveAttribute('data-board-skin', 'classic');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-board-skin', 'classic');
});

test('панель слева: скрыта в партии с ИИ, возвращается после сдачи', async ({ page }) => {
  await page.goto('/ai');
  await expect(page.getByTestId('hud-daily-btn')).toBeVisible();
  await page.getByRole('button', { name: 'Начать партию' }).click();
  await expect(page.getByRole('button', { name: 'Сдаться' })).toBeVisible();
  await expect(page.getByTestId('hud-daily-btn')).toHaveCount(0);
  await resign(page);
  await expect(page.getByTestId('hud-daily-btn')).toBeVisible();
});

for (const [width, height] of [[768, 1024], [1024, 768], [1240, 900]] as const) {
  test(`панель слева не закрывает доску на ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const nav = (await page.locator('.left-hud-nav').boundingBox())!;
    const board = (await page.locator('.cb').boundingBox())!;
    expect(nav.y + nav.height <= board.y || nav.x + nav.width <= board.x).toBe(true);
    expect(nav.x + nav.width).toBeLessThanOrEqual(width);
  });
}

for (const [width, height] of [[1360, 900], [1440, 900], [1366, 768], [1920, 1080]] as const) {
  test(`табличка альбома не закрывает доску на ${width}×${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await page.goto('/');
    const plaque = (await page.getByTestId('hud-album-btn').boundingBox())!;
    const board = (await page.locator('.cb').boundingBox())!;
    expect(plaque.x + plaque.width).toBeLessThanOrEqual(board.x);
  });
}

test('альбом: победа над ИИ открывает монстра, он остаётся после перезагрузки', async ({ page }) => {
  // Партия за ход до детского мата.
  await page.addInitScript(() => {
    if (localStorage.getItem('chess.album')) return;
    const moves = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'];
    localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves }));
  });
  await page.goto('/ai');
  await page.locator('[data-square=h5]').click();
  await page.locator('[data-square=f7]').click();
  await expect(page.getByTestId('album-new')).toContainText('Малыш');
  await page.getByTestId('album-new').click();
  await expect(page.getByRole('progressbar', { name: 'Прогресс коллекции' })).toHaveAttribute('aria-valuenow', '10');
  await page.keyboard.press('Escape');
  await page.reload();
  await page.getByTestId('hud-album-btn').click();
  await expect(page.getByTestId('album-4')).not.toHaveClass(/locked/);
});

test('скины: арт доски, фигур и фона загружается на главной, в партии и в задачах', async ({ page }) => {
  await page.addInitScript(() => {
    const state = {
      board: 'magic', pieces: 'dragons', background: 'space',
      ownedBoards: ['cyan', 'magic'], ownedPieces: ['fluffy', 'dragons'], ownedBackgrounds: ['light', 'space'],
    };
    localStorage.setItem('chess.inventory', JSON.stringify({ state, version: 3 }));
  });
  const broken: string[] = [];
  page.on('response', (r) => {
    if (r.url().includes('/assets/skins/') && r.status() >= 400) broken.push(r.url());
  });
  for (const path of ['/', '/ai', '/tasks']) {
    await page.goto(path);
    await expect(page.locator('.cb-art')).toHaveJSProperty('complete', true);
    expect(await page.locator('.cb-art').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator('.cb-piece image')).toHaveCount(32);
    // Сетка ввода совпадает с нарисованными клетками: a8 начинается сразу за рамкой картинки.
    const art = (await page.locator('.cb-art').boundingBox())!;
    const a8 = (await page.locator('[data-square=a8]').boundingBox())!;
    expect((a8.x - art.x) / art.width).toBeCloseTo(0.0193, 2);
  }
  expect(broken).toEqual([]);
});

test('награды альбома: пропущенные ступени догоняют при входе, скин надевается и остаётся', async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('chess.album')) return;
    localStorage.setItem('chess.album', JSON.stringify({ state: { owned: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], unseen: false }, version: 1 }));
  });
  await page.goto('/');
  const reward = page.getByTestId('album-reward');
  await expect(reward).toContainText('+50 мозгов');
  await page.keyboard.press('Escape');
  await expect(reward).toContainText('Доска «Наклейки»');
  const box = (await reward.boundingBox())!;
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.y + box.height).toBeLessThanOrEqual(720);
  await reward.getByRole('button', { name: 'Надеть сейчас' }).click();
  await expect(reward).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('data-board-skin', 'stickers');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-board-skin', 'stickers');
  await expect(reward).toHaveCount(0);
  await page.getByTestId('hud-album-btn').click();
  await expect(page.getByTestId('album-reward-10')).toHaveClass(/got/);
  await expect(page.getByTestId('album-reward-15')).not.toHaveClass(/got/);
});

/** Баланс, с которым игрок пришёл; после перезагрузки остаётся тот, что был. */
const withBrains = (page: Page, amount: number) =>
  page.addInitScript((n) => {
    if (!localStorage.getItem('chess.brains.v1'))
      localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance: n }, version: 0 }));
  }, amount);

for (const [width, height] of [[1280, 720], [390, 844]] as const) {
  test(`магазин: влезает в ${width}×${height}, случайный монстр покупается за 100 после подтверждения (CHE-261)`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page);
    await withBrains(page, 100);
    await page.goto('/');
    await page.getByTestId('brain-counter').click();
    const shop = page.getByRole('dialog', { name: 'Магазин мозгов' });
    // Публичная версия: бесплатных наборов и цен в долларах нет.
    await expect(shop.getByTestId('shop-earn')).toBeVisible();
    await expect(shop).not.toContainText('$');
    const monster = shop.getByRole('button', { name: /^Случайный монстр/ });
    await expect(page.getByTestId('shop-monster')).toBeInViewport({ ratio: 1 });

    await monster.click();
    const confirm = page.getByRole('dialog', { name: 'Случайный монстр' });
    await expect(confirm).toContainText('Новый секретный монстр без повторов');
    await confirm.getByRole('button', { name: 'Отмена' }).click();
    await expect(page.getByTestId('shop-balance')).toHaveText('100');

    await monster.click();
    await confirm.getByRole('button', { name: /^Купить за 100/ }).dblclick();
    await expect(page.getByTestId('shop-balance')).toHaveText('0');
    await expect(shop.getByTestId('album-new')).toBeVisible();
    await expect(page.getByTestId('shop-monster')).toBeInViewport({ ratio: 1 });
    await expect(monster).toBeDisabled();
    await page.reload();
    await expect(balance(page)).toHaveText('0');
    await page.getByTestId('hud-album-btn').click();
    await expect(page.locator('.album-card:not(.locked)')).toHaveCount(2); // Рожок открыт сразу
  });
}

test('магазин: двойной щелчок по «Случайному монстру» и по «Купить» не покупает лишнего', async ({ page }) => {
  await mockApi(page);
  await withBrains(page, 300);
  await page.goto('/');
  await page.getByTestId('brain-counter').click();
  await page.getByRole('button', { name: /^Случайный монстр/ }).dblclick();
  await expect(page.getByTestId('shop-confirm')).toContainText('Баланс сейчас300');
  await page.getByRole('button', { name: /^Купить за 100/ }).dblclick();
  await expect(balance(page)).toHaveText('200');
});

for (const phone of [false, true]) {
  test(`магазин из «Проверить ход» ${phone ? 'на телефоне' : 'на компьютере'}: гость видит вход, а не покупку`, async ({ page }) => {
    if (phone) await page.setViewportSize({ width: 390, height: 844 });
    await mockApi(page, { account: false });
    await page.addInitScript(() => {
      const moves = ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'g8f6'];
      localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves, id: 'shop' }));
      localStorage.setItem('chess.check.shop.w', JSON.stringify({ v: 1, ply: 0, cls: 'best', all: [{ ply: 0, cls: 'best' }] }));
      localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance: 0 }, version: 0 }));
    });
    await page.goto('/ai');
    await page.getByRole('button', { name: /Проверить ход/ }).click();
    await expect(page.getByRole('dialog', { name: 'Магазин мозгов' })).toBeVisible();
    await expect(page.getByTestId('shop-earn')).toBeVisible();
    await page.getByRole('button', { name: /^Случайный монстр/ }).click();
    await expect(page.getByRole('button', { name: /^Купить/ })).toHaveCount(0);
    await page.getByTestId('shop-confirm').getByRole('button', { name: 'Войти' }).click();
    await expect(page.getByRole('dialog', { name: 'Войти' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('shop-confirm')).toBeVisible();
  });
}

import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { mockApi } from './mockApi';

/**
 * Прогресс аккаунта с сервера, окно переноса при входе, чистый выход и подсказки гостю
 * (CHE-219, CHE-226, CHE-228, CHE-229, CHE-230).
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

const NOW = '2026-12-26T12:00:00Z';

function serverProgress(over: Record<string, unknown> = {}) {
  return {
    revision: 2,
    brains: 175,
    monsters: [
      { no: 1, obtainedAt: NOW, seen: true },
      { no: 4, obtainedAt: NOW, seen: true },
    ],
    albumRewards: [],
    skins: {
      owned: [
        { category: 'board', id: 'cyan' },
        { category: 'board', id: 'classic' },
        { category: 'pieces', id: 'fluffy' },
        { category: 'background', id: 'light' },
      ],
      equipped: { board: 'classic', pieces: 'fluffy', background: 'light' },
    },
    dailyBonus: { day: 3, claimedToday: false },
    quests: { done: [], claimed: [], carried: 0 },
    dailyPuzzle: { difficulty: null, hintUsed: false, solved: false },
    today: new Date().toLocaleDateString('sv'),
    nextDayAt: NOW,
    timeZone: 'UTC',
    importAvailable: true,
    ...over,
  };
}

async function hideDevPortal(page: Page) {
  await page.addStyleTag({ content: 'nextjs-portal { pointer-events: none !important; visibility: hidden !important; }' }).catch(() => undefined);
}

test('гость: метка «!» на аватаре и одноразовые подсказки в альбоме, бонусе и инвентаре (CHE-226)', async ({ page }) => {
  await mockApi(page, { account: false });
  await page.addInitScript(() => {
    localStorage.setItem('chess.album', JSON.stringify({ state: { owned: [1, 4], unseen: false }, version: 1 }));
    localStorage.setItem('chess.dailyBonus', JSON.stringify({ state: { streakDay: 2, lastClaimDate: null }, version: 1 }));
    localStorage.setItem(
      'chess.inventory',
      JSON.stringify({
        state: {
          board: 'classic',
          pieces: 'fluffy',
          background: 'light',
          ownedBoards: ['cyan', 'classic'],
          ownedPieces: ['fluffy'],
          ownedBackgrounds: ['light'],
        },
        version: 1,
      }),
    );
  });

  await page.goto('/');
  await hideDevPortal(page);

  // Метка «!» на аватаре гостя.
  await expect(page.getByTestId('guest-unsaved-badge')).toBeVisible();

  // Подсказка в альбоме: показывается один раз и закрывается одним нажатием.
  await page.getByTestId('hud-album-btn').click();
  await expect(page.getByTestId('guest-hint-monster')).toContainText('Сохраните альбом — войдите, чтобы не потерять монстров');
  await page.getByTestId('guest-hint-monster').getByRole('button', { name: 'Закрыть подсказку' }).click();
  await expect(page.getByTestId('guest-hint-monster')).toHaveCount(0);
  await page.getByTestId('album-modal').locator('.meta-close').click();

  // Подсказка на 2-й день подарка дня.
  await page.getByTestId('hud-daily-btn').click();
  await expect(page.getByTestId('guest-hint-bonusDay2')).toContainText('Ваша серия хранится только в этом браузере');
  await page.getByTestId('daily-bonus-modal').locator('.meta-close').click();

  // Подсказка при купленном скине.
  await page.getByTestId('hud-inventory-btn').click();
  await expect(page.getByTestId('guest-hint-skin')).toContainText('Создайте аккаунт, чтобы скин был на всех устройствах');
  await page.getByTestId('inventory-modal').locator('.meta-close').click();

  // После перезагрузки закрытая подсказка альбома не возвращается.
  await page.reload();
  await hideDevPortal(page);
  await page.getByTestId('hud-album-btn').click();
  await expect(page.getByTestId('guest-hint-monster')).toHaveCount(0);
});

test('аккаунт: загрузка прогресса с сервера, перенос гостя с повтором после обрыва и чистый выход (CHE-228, CHE-229)', async ({ page }) => {
  await mockApi(page, { account: true });
  let importAttempt = 0;
  const baseProgress = serverProgress({ brains: 200 });
  const afterImport = serverProgress({ revision: 3, brains: 215, importAvailable: false });

  await page.route('**/api/v1/me/progress**', (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    if (route.request().method() === 'GET' && path === '/me/progress') {
      return route.fulfill({ json: importAttempt >= 2 ? afterImport : baseProgress });
    }
    if (route.request().method() === 'POST' && path === '/me/progress/import/preview') {
      return route.fulfill({
        json: { status: 'ready', monsters: [5], skins: [{ category: 'board', id: 'magic' }], brains: 15, balanceAfter: 215, bonusDay: 3 },
      });
    }
    if (route.request().method() === 'POST' && path === '/me/progress/import') {
      importAttempt += 1;
      if (importAttempt === 1) return route.abort('failed');
      return route.fulfill({
        json: {
          import: { status: 'ready', monsters: [5], skins: [{ category: 'board', id: 'magic' }], brains: 15, balanceAfter: 215, bonusDay: 3 },
          progress: afterImport,
        },
      });
    }
    return route.fallback();
  });
  await page.route('**/api/v1/me/settings', (route) =>
    route.fulfill({
      json: { settings: { showMoves: true, autoQueen: true, premoves: true, notation: 'ru', showCoords: true, pieceSet: 'master-hall' } },
    }),
  );

  // Гостевой снимок, отложенный перед входом.
  await page.addInitScript(() => {
    localStorage.setItem(
      'chess.guestImport.pending',
      JSON.stringify({
        opId: '00000000-0000-4000-8000-000000000999',
        guest: {
          brains: { balance: 65, startBalance: 50, testGranted: 0, testUnknown: false },
          monsters: [1, 5],
          albumRewards: [],
          skins: { owned: [{ category: 'board', id: 'magic' }], equipped: { board: 'magic', pieces: 'fluffy', background: 'light' } },
          dailyBonus: { day: 2, lastClaimDate: null },
          quests: { date: null, done: [], claimed: [] },
          dailyPuzzle: { date: null, difficulty: null, hintUsed: false, solved: false },
        },
      }),
    );
  });

  await page.goto('/');
  await hideDevPortal(page);

  // Для аккаунта гостевой метки «!» нет, баланс загружен с сервера (200).
  await expect(page.getByTestId('guest-unsaved-badge')).toHaveCount(0);
  await expect(page.getByTestId('brain-counter')).toContainText('200');

  // Открылось окно предпросмотра переноса.
  const modal = page.getByTestId('guest-import-modal');
  await expect(modal).toBeVisible();
  await expect(page.getByTestId('guest-import-summary')).toContainText('Перенесём: 1 монстр, 1 скин, 15 мозгов');

  // Первая попытка — обрыв сети: локальный снимок цел, показана ошибка и «Повторить».
  await page.getByTestId('guest-import-confirm').click();
  await expect(page.getByTestId('guest-import-error')).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('chess.guestImport.pending'))).not.toBeNull();

  // Вторая попытка — успех: окно закрыто, баланс 215, снимок очищен.
  await page.getByTestId('guest-import-confirm').click();
  await expect(modal).toHaveCount(0);
  await expect(page.getByTestId('brain-counter')).toContainText('215');
  expect(await page.evaluate(() => localStorage.getItem('chess.guestImport.pending'))).toBeNull();
});

test.describe('серверная синхронизация на двух устройствах и чистый выход (CHE-230)', () => {
  test.skip(!process.env.E2E_API_URL, 'нужен сервер: задайте E2E_API_URL');

  test('два устройства одного аккаунта видят общий баланс и подарок дня, а выход очищает чужой браузер', async ({ browser }) => {
    const id = `prog_${Date.now().toString(36)}`;
    const email = `${id}@example.com`;
    const pass = 'secret123';

    // Устройство A: регистрируемся через UI с уже набранным гостевым прогрессом (65 мозгов при старте 50).
    const ctxA = await browser.newContext();
    const pageA = await ctxA.newPage();
    await pageA.addInitScript(() => {
      if (sessionStorage.getItem('e2e_prog_seeded')) return;
      sessionStorage.setItem('e2e_prog_seeded', '1');
      localStorage.setItem(
        'chess.brains.v1',
        JSON.stringify({ state: { balance: 65, startBalance: 50, testGranted: 0, testUnknown: false }, version: 0 }),
      );
    });
    await pageA.goto('/', { waitUntil: 'networkidle' });
    await hideDevPortal(pageA);
    await pageA.getByRole('button', { name: 'Войти в аккаунт' }).click();
    await pageA.getByRole('dialog', { name: 'Войти' }).getByRole('button', { name: 'Создать' }).click();
    const signUp = pageA.getByRole('dialog', { name: 'Создать аккаунт' });
    await signUp.getByLabel('Почта').fill(email);
    await signUp.getByLabel('Пароль').fill(pass);
    await signUp.getByLabel('Имя для друзей').fill(id);
    await signUp.getByRole('button', { name: 'Создать аккаунт' }).click();

    // Подтверждаем перенос гостевого прогресса, затем закрываем окно профиля (открывается при регистрации).
    const importModal = pageA.getByTestId('guest-import-modal');
    await expect(importModal).toBeVisible({ timeout: 10_000 });
    await pageA.getByTestId('guest-import-confirm').click();
    await expect(importModal).toHaveCount(0);
    await expect(pageA.getByTestId('brain-counter')).toContainText('65');

    const profileA = pageA.getByRole('dialog', { name: 'Профиль и настройки' });
    if (await profileA.isVisible().catch(() => false)) {
      await profileA.getByRole('button', { name: 'Закрыть' }).click();
      await expect(profileA).toHaveCount(0);
    }

    // Забираем подарок дня 1 на устройстве A (+5 мозгов -> 70).
    const dailyModal = pageA.getByTestId('daily-bonus-modal');
    if (!(await dailyModal.isVisible().catch(() => false))) {
      await pageA.getByTestId('hud-daily-btn').click();
    }
    await expect(dailyModal).toBeVisible();
    await dailyModal.getByRole('button', { name: 'Забрать награду' }).click();
    await expect(pageA.getByTestId('brain-counter')).toContainText('70');

    // Устройство B: входим в тот же аккаунт и видим те же 70 мозгов.
    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    await pageB.goto('/', { waitUntil: 'networkidle' });
    await hideDevPortal(pageB);
    await pageB.getByRole('button', { name: 'Войти в аккаунт' }).click();
    const signIn = pageB.getByRole('dialog', { name: 'Войти' });
    await signIn.getByLabel('Почта').fill(email);
    await signIn.getByLabel('Пароль').fill(pass);
    await signIn.getByRole('button', { name: 'Войти' }).click();
    await expect(signIn).toBeHidden();
    await expect(pageB.getByTestId('brain-counter')).toContainText('70', { timeout: 10_000 });

    // Выход на устройстве B очищает локальный прогресс до чистого гостя (50 мозгов).
    await pageB.getByRole('button', { name: /^Профиль/ }).click();
    await pageB.getByRole('dialog', { name: 'Профиль и настройки' }).getByRole('button', { name: 'Выйти' }).click();
    await expect(pageB.getByTestId('brain-counter')).toContainText('50', { timeout: 10_000 });

    await ctxA.close();
    await ctxB.close();
  });
});

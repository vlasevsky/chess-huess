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

const SHOTS = Boolean(process.env.E2E_SHOTS);
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `screenshots/progress-${name}.png`, fullPage: false });
}

for (const [label, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`гость (${label}): метка «!», одноразовые подсказки и функции только с аккаунтом (CHE-226)`, async ({ page }) => {
    await page.setViewportSize(viewport);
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
    await shot(page, `guest-home-${label}`);

    // Подсказка в альбоме: показывается один раз и закрывается одним нажатием.
    await page.getByTestId('hud-album-btn').click();
    await expect(page.getByTestId('guest-hint-monster')).toContainText('Сохраните альбом — войдите, чтобы не потерять монстров');
    await shot(page, `guest-hint-album-${label}`);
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

    // Случайный монстр в магазине требует аккаунт и ведёт на вход.
    await page.getByTestId('brain-counter').click();
    await page.getByTestId('shop-monster').getByRole('button').click();
    await expect(page.getByTestId('shop-confirm')).toContainText('Случайного монстра можно купить только с аккаунтом');
    await expect(page.getByTestId('shop-confirm').getByRole('button', { name: 'Войти' })).toBeVisible();
    await page.getByTestId('shop-confirm').getByRole('button', { name: 'Отмена' }).click();
    await page.keyboard.press('Escape');

    // После перезагрузки закрытая подсказка альбома не возвращается.
    await page.reload();
    await hideDevPortal(page);
    await page.getByTestId('hud-album-btn').click();
    await expect(page.getByTestId('guest-hint-monster')).toHaveCount(0);
  });
}

test('аккаунт: ожидание загрузки и ошибка без ложного нуля с повтором (CHE-228)', async ({ page }) => {
  await mockApi(page, { account: true });
  let phase: 'slow' | 'fail' | 'ok' = 'slow';
  let releaseSlow: (() => void) | null = null;
  const slowGate = new Promise<void>((resolve) => {
    releaseSlow = resolve;
  });

  await page.route('**/api/v1/me/progress**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    if (route.request().method() === 'GET' && path === '/me/progress') {
      if (phase === 'slow') {
        await slowGate;
        return route.abort('failed');
      }
      if (phase === 'fail') return route.abort('failed');
      return route.fulfill({ json: serverProgress({ brains: 185 }) });
    }
    return route.fallback();
  });
  await page.route('**/api/v1/me/settings', (route) =>
    route.fulfill({
      json: { settings: { showMoves: true, autoQueen: false, premoves: true, notation: 'ru', showCoords: true, pieceSet: 'master-hall' } },
    }),
  );

  await page.goto('/');
  await hideDevPortal(page);

  // Во время загрузки счётчик показывает «…», а не ложный ноль.
  await expect(page.getByTestId('brain-counter')).toContainText('…');
  await shot(page, 'account-loading');

  // Запрос упал — в магазине видна ошибка и кнопка «Повторить».
  phase = 'fail';
  releaseSlow!();
  await page.getByTestId('brain-counter').click();
  await expect(page.getByTestId('progress-sync-error')).toBeVisible();
  await shot(page, 'account-error');

  // Повтор при восстановленной сети загружает настоящий баланс (185).
  phase = 'ok';
  await page.getByTestId('progress-sync-error').getByRole('button', { name: 'Повторить' }).click();
  await expect(page.getByTestId('progress-sync-error')).toHaveCount(0);
  await expect(page.getByTestId('shop-balance')).toHaveText('185');
});

for (const [label, viewport] of [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
] as const) {
  test(`аккаунт (${label}): загрузка с сервера и окно переноса гостя с повтором после обрыва (CHE-228, CHE-229)`, async ({ page }) => {
    await page.setViewportSize(viewport);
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

    // Открылось окно предпросмотра переноса и помещается без выхода за экран.
    const modal = page.getByTestId('guest-import-modal');
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('guest-import-summary')).toContainText('Перенесём: 1 монстр, 1 скин, 15 мозгов');
    await shot(page, `guest-import-${label}`);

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
}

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

    // Повторный вход новым гостем в тот же аккаунт не даёт лишних мозгов (перенос уже использован).
    await pageB.getByRole('button', { name: 'Войти в аккаунт' }).click();
    const signInAgain = pageB.getByRole('dialog', { name: 'Войти' });
    await signInAgain.getByLabel('Почта').fill(email);
    await signInAgain.getByLabel('Пароль').fill(pass);
    await signInAgain.getByRole('button', { name: 'Войти' }).click();
    await expect(signInAgain).toBeHidden();
    await expect(pageB.getByTestId('brain-counter')).toContainText('70', { timeout: 10_000 });
    await expect(pageB.getByTestId('guest-import-modal')).toHaveCount(0);

    await ctxA.close();
    await ctxB.close();
  });

  test('две вкладки одного аккаунта забирают подарок дня один раз, а правила переноса совпадают с CHE-219', async ({ browser, request }) => {
    const apiBase = process.env.E2E_API_URL!.replace(/\/$/, '');
    const suffix = Date.now().toString(36);
    const registerUser = async (tag: string) => {
      const username = `${tag}_${suffix}`;
      const email = `${username}@example.com`;
      const res = await request.post(`${apiBase}/auth/register`, { data: { email, password: 'secret123', username } });
      expect(res.ok(), await res.text()).toBeTruthy();
      return { email, password: 'secret123', ...(await res.json()) } as {
        email: string;
        password: string;
        accessToken: string;
      };
    };

    // 1. Контрольные случаи переноса на существующем аккаунте (у которого уже был claim_bonus -> баланс 55, не fresh).
    const existing = await registerUser('imp_ex');
    const authHdr = { Authorization: `Bearer ${existing.accessToken}` };
    const claimRes = await request.post(`${apiBase}/me/progress/actions`, {
      headers: authHdr,
      data: { opId: crypto.randomUUID(), action: { type: 'claim_bonus' } },
    });
    expect(claimRes.ok()).toBeTruthy();

    const makeGuest = (brains: Record<string, unknown>, extra: Record<string, unknown> = {}) => ({
      brains,
      monsters: [1, 4],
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
      dailyBonus: { day: 3, lastClaimDate: null },
      quests: { date: null, done: [], claimed: [] },
      dailyPuzzle: { date: null, difficulty: null, hintUsed: false, solved: false },
      ...extra,
    });

    const preview = async (guest: unknown) => {
      const r = await request.post(`${apiBase}/me/progress/import/preview`, { headers: authHdr, data: guest });
      expect(r.ok()).toBeTruthy();
      return (await r.json()) as { status: string; brains: number; balanceAfter: number; monsters: number[]; skins: unknown[] };
    };

    // 50→65 (+15), 100→115 (+15), 100→80 (+0), неизвестный старт (+0), тестовые мозги (исключают платные скины).
    expect(await preview(makeGuest({ balance: 65, startBalance: 50, testGranted: 0, testUnknown: false }))).toMatchObject({
      status: 'ready',
      brains: 15,
      balanceAfter: 70,
      monsters: [4],
      skins: [{ category: 'board', id: 'classic' }],
    });
    expect(await preview(makeGuest({ balance: 115, startBalance: 100, testGranted: 0, testUnknown: false }))).toMatchObject({
      brains: 15,
      balanceAfter: 70,
    });
    expect(await preview(makeGuest({ balance: 80, startBalance: 100, testGranted: 0, testUnknown: false }))).toMatchObject({
      brains: 0,
      balanceAfter: 55,
    });
    expect(await preview(makeGuest({ balance: 90, startBalance: null, testGranted: 0, testUnknown: false }))).toMatchObject({
      brains: 0,
      balanceAfter: 55,
    });
    expect(await preview(makeGuest({ balance: 200, startBalance: 50, testGranted: 100, testUnknown: false }))).toMatchObject({
      brains: 50,
      skins: [], // при тестовых начислениях платные скины не переносятся
    });

    // Подтверждаем перенос 50→65 (+15 -> 70) и убеждаемся, что повтор даёт used / 0.
    const guest65 = makeGuest({ balance: 65, startBalance: 50, testGranted: 0, testUnknown: false });
    const impRes = await request.post(`${apiBase}/me/progress/import`, {
      headers: authHdr,
      data: { opId: crypto.randomUUID(), guest: guest65, expectedBrains: 15 },
    });
    expect(impRes.ok()).toBeTruthy();
    expect(await preview(guest65)).toMatchObject({ status: 'used', brains: 0, balanceAfter: 70 });

    // 2. Две вкладки одного аккаунта одновременно забирают подарок дня -> приходит один раз (+5: 50 -> 55).
    const tabsUser = await registerUser('tabs');
    const ctx = await browser.newContext();
    const tab1 = await ctx.newPage();
    await tab1.goto('/', { waitUntil: 'networkidle' });
    await hideDevPortal(tab1);
    await tab1.getByRole('button', { name: 'Войти в аккаунт' }).click();
    const loginDlg = tab1.getByRole('dialog', { name: 'Войти' });
    await loginDlg.getByLabel('Почта').fill(tabsUser.email);
    await loginDlg.getByLabel('Пароль').fill(tabsUser.password);
    await loginDlg.getByRole('button', { name: 'Войти' }).click();
    await expect(loginDlg).toBeHidden();
    await expect(tab1.getByTestId('brain-counter')).toContainText('50', { timeout: 10_000 });

    const tab2 = await ctx.newPage();
    await tab2.goto('/', { waitUntil: 'networkidle' });
    await hideDevPortal(tab2);
    await expect(tab2.getByTestId('brain-counter')).toContainText('50', { timeout: 10_000 });

    for (const tab of [tab1, tab2]) {
      const daily = tab.getByTestId('daily-bonus-modal');
      if (!(await daily.isVisible().catch(() => false))) {
        await tab.getByTestId('hud-daily-btn').click();
      }
      await expect(daily).toBeVisible();
    }

    // Запросы уходят на сервер вместе: иначе вторая вкладка узнала бы о подарке раньше, чем в ней нажмут кнопку.
    let send!: () => void;
    const both = new Promise<void>((resolve) => (send = resolve));
    const statuses: number[] = [];
    await ctx.route('**/me/progress/actions', async (route) => {
      if (!route.request().postData()?.includes('claim_bonus')) return route.continue();
      await both;
      const response = await route.fetch();
      statuses.push(response.status());
      await route.fulfill({ response });
    });
    for (const tab of [tab1, tab2]) {
      const sent = tab.waitForRequest((r) => r.method() === 'POST' && r.url().endsWith('/me/progress/actions'));
      await tab.getByTestId('daily-bonus-modal').getByRole('button', { name: 'Забрать награду' }).click();
      await sent;
    }
    send();

    await expect.poll(() => [...statuses].sort(), { message: 'сервер принял один запрос из двух' }).toEqual([200, 409]);
    for (const tab of [tab1, tab2]) await expect(tab.getByTestId('brain-counter')).toContainText('55', { timeout: 10_000 });
    await ctx.close();
  });
});

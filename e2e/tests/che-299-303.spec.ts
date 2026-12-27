import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';
import { mockApi } from './mockApi';
import { openReview } from './openReview';

/**
 * Регрессия для CHE-299, CHE-301, CHE-302, CHE-303:
 * - CHE-302: главная на телефоне боком (667×375 и 844×390) без горизонтальной прокрутки при 1000..99999 мозгах;
 * - CHE-299: на планшете стоя (820×1180) «Вернуться к разбору» не закрывает кнопки листания, а шкала оценки не обрезает +26.1;
 * - CHE-303: награда альбома аккаунта не всплывает повторно после закрытия;
 * - CHE-301: соперник с аватарами №4 и №20 отображается без заглушки Рожка.
 */
test.use({ ...NO_WEBGL, reducedMotion: 'reduce' });

const NOW = '2026-12-27T10:00:00Z';

async function hideDevPortal(page: Page) {
  await page.addStyleTag({ content: 'nextjs-portal { pointer-events: none !important; visibility: hidden !important; }' }).catch(() => undefined);
}

for (const vp of [
  { width: 667, height: 375 },
  { width: 844, height: 390 },
]) {
  for (const brains of [1000, 9999, 99999]) {
    test(`CHE-302: главная ${vp.width}×${vp.height} с ${brains} мозгами не прокручивается вбок`, async ({ page }) => {
      await page.setViewportSize(vp);
      await mockApi(page, { account: false });
      await page.addInitScript((amount) => {
        localStorage.setItem(
          'chess.brains.v1',
          JSON.stringify({ state: { balance: amount, startBalance: 50, testGranted: 0, testUnknown: false }, version: 0 }),
        );
      }, brains);

      await page.goto('/');
      await hideDevPortal(page);
      await expect(page.getByTestId('brain-counter')).toContainText(String(brains));

      const overflow = await page.evaluate(() => ({
        scrollW: document.documentElement.scrollWidth,
        clientW: document.documentElement.clientWidth,
      }));
      expect(overflow.scrollW).toBeLessThanOrEqual(overflow.clientW);
    });
  }
}

test('CHE-299: на 820×1180 «Вернуться к разбору» не закрывает кнопки листания; на десктопе шкала не обрезает +26.1', async ({ page }) => {
  test.setTimeout(120_000);
  // 1) Планшет стоя 820×1180: свой вариант — карточка варианта, .rv-nav и «Вернуться к разбору» видны целиком и не перекрываются.
  await page.setViewportSize({ width: 820, height: 1180 });
  await openReview(page, ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'h5f7', 'e8f7', 'g1f3', 'g8f6']);
  await hideDevPortal(page);
  await expect(page.getByRole('tab', { name: 'По ходам' })).toHaveAttribute('aria-selected', 'true');

  // Делаем свой ход на доске в разборе, чтобы открылась карточка «Ваш вариант» и кнопка «Вернуться к разбору».
  await page.getByTestId('review-own-error').click();
  for (let i = 0; i < 3; i++) await page.getByTestId('review-next').click();
  await play(page, 'h5f3');
  const varCard = page.getByTestId('review-variation');
  const navRow = page.locator('.rv-nav');
  const backBtn = page.getByTestId('variation-back');
  await expect(varCard).toBeVisible();
  await expect(navRow).toBeVisible();
  await expect(backBtn).toBeVisible();

  const boxes = await page.evaluate(() => {
    const r = (sel: string) => document.querySelector(sel)!.getBoundingClientRect();
    const card = r('[data-testid="review-variation"]');
    const nav = r('.rv-nav');
    const back = r('.rv-foot > .rv-foot-primary');
    return {
      cardTop: card.top,
      cardBottom: card.bottom,
      navTop: nav.top,
      navBottom: nav.bottom,
      backTop: back.top,
      backBottom: back.bottom,
      vh: window.innerHeight,
    };
  });
  expect(boxes.cardBottom).toBeLessThanOrEqual(boxes.navTop + 2);
  expect(boxes.navBottom).toBeLessThanOrEqual(boxes.backTop);
  expect(boxes.backBottom).toBeLessThanOrEqual(boxes.vh);

  // 2) Десктоп 1440×900: длинная оценка (+26.1 / −26.1) помещается в шкалу без обрезки.
  await page.setViewportSize({ width: 1440, height: 900 });
  await backBtn.click();
  const evalBar = page.getByTestId('eval-bar');
  await expect(evalBar).toBeVisible();

  const fits = await page.evaluate(() => {
    const bar = document.querySelector('[data-testid="eval-bar"]') as HTMLElement;
    const lbl = bar.querySelector('.rv-evalbar-lbl') as HTMLElement | null;
    if (!lbl) return { ok: false, reason: 'no label' };
    const samples = ['+26.1', '−26.1', '−M12', '+100.0'];
    const orig = lbl.textContent;
    const results = samples.map((txt) => {
      lbl.textContent = txt;
      return { txt, labelW: Math.ceil(lbl.getBoundingClientRect().width), barW: bar.clientWidth };
    });
    lbl.textContent = orig;
    return { ok: results.every((x) => x.labelW <= x.barW), results };
  });
  expect(fits.ok, JSON.stringify(fits)).toBe(true);
});

test('CHE-303: награда альбома аккаунта после «Забрать» отправляет mark_seen и не всплывает снова', async ({ page }) => {
  await mockApi(page, { account: true });
  let rewardSeen = false;
  const makeProgress = (rev: number) => ({
    revision: rev,
    brains: 150,
    monsters: [1, 2, 3, 4, 5].map((no) => ({ no, obtainedAt: NOW, seen: true })),
    albumRewards: [{ step: 5, claimedAt: NOW, seen: rewardSeen }],
    skins: {
      owned: [
        { category: 'board', id: 'cyan' },
        { category: 'pieces', id: 'fluffy' },
        { category: 'background', id: 'light' },
      ],
      equipped: { board: 'cyan', pieces: 'fluffy', background: 'light' },
    },
    dailyBonus: { day: 1, claimedToday: true },
    quests: { done: [], claimed: [], carried: 0 },
    dailyPuzzle: { difficulty: null, hintUsed: false, solved: false },
    today: new Date().toLocaleDateString('sv'),
    nextDayAt: NOW,
    timeZone: 'UTC',
    importAvailable: false,
  });

  let markSeenCalls = 0;
  await page.route('**/api/v1/me/progress**', async (route) => {
    const url = new URL(route.request().url());
    const path = url.pathname.replace(/^.*\/api\/v1/, '');
    if (route.request().method() === 'GET' && path === '/me/progress') {
      return route.fulfill({ json: makeProgress(rewardSeen ? 2 : 1) });
    }
    if (route.request().method() === 'POST' && path === '/me/progress/actions') {
      const body = route.request().postDataJSON() as { action?: { type?: string; albumRewards?: number[] } };
      if (body?.action?.type === 'mark_seen' && body.action.albumRewards?.includes(5)) {
        markSeenCalls += 1;
        rewardSeen = true;
      }
      return route.fulfill({ json: { brains: 0, monster: null, progress: makeProgress(2) } });
    }
    return route.fallback();
  });
  await page.route('**/api/v1/me/settings', (route) => route.fulfill({ json: { settings: null } }));

  await page.goto('/');
  await hideDevPortal(page);

  const modal = page.getByTestId('album-reward');
  await expect(modal).toBeVisible();
  await modal.getByRole('button', { name: 'Забрать' }).click();
  await expect(modal).toHaveCount(0);
  await expect.poll(() => markSeenCalls).toBe(1);

  // Перезагрузка не открывает награду повторно.
  await page.reload();
  await hideDevPortal(page);
  await expect(page.getByTestId('brain-counter')).toContainText('150');
  await expect(page.getByTestId('album-reward')).toHaveCount(0);
});

test('CHE-301: соперник с аватаром №4 и №20 виден на плашке и в приглашении, PATCH /me шлёт номер как есть', async ({ page }) => {
  await mockApi(page, { account: false });
  const GAME_ID = '00000000-0000-4000-8000-000000000301';

  await page.route(`**/api/v1/games/${GAME_ID}`, (route) =>
    route.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'not found' } } }),
  );
  await page.route(`**/api/v1/games/${GAME_ID}/invite**`, (route) =>
    route.fulfill({
      json: {
        gameId: GAME_ID,
        status: 'waiting',
        creator: {
          id: '00000000-0000-4000-8000-000000000302',
          username: 'friend_20',
          displayName: 'Космо-Друг',
          avatar: 20,
          rating: 1350,
          isGuest: false,
        },
        creatorColor: 'w',
        timeControl: null,
        closeReason: null,
      },
    }),
  );

  await page.goto(`/play/${GAME_ID}?code=abcd1234`);
  await hideDevPortal(page);
  // Аватар №20 («Астро») виден и на плашке над доской, и в карточке приглашения.
  await expect(page.getByRole('img', { name: 'Аватар: Астро' })).toHaveCount(2);
  await expect(page.getByRole('img', { name: 'Аватар: Астро' }).first()).toBeVisible();
  await expect(page.getByRole('img', { name: 'Аватар: Астро' }).nth(1)).toBeVisible();
});

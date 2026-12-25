import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { game, GAME_ID, mockApi, type TimeControl } from './mockApi';

/**
 * Приглашение по ссылке (CHE-260). Первая часть — тексты и видимость на разных экранах, сервер подменяет mockApi.ts.
 * Вторая — две сессии против настоящего сервера: открытая ссылка партию не начинает, принятие начинает одну.
 */
test.use(NO_WEBGL);

const FIVE: TimeControl = { initialSec: 300, incrementSec: 0 };
const START = 'После принятия партия начнётся сразу. Белые ходят первыми.';
const URL_WITH_CODE = `/play/${GAME_ID}?code=AbCd1234`;
const PHONES = [
  { width: 390, height: 664 },
  { width: 390, height: 844 },
];
const SIZES = [...PHONES, { width: 320, height: 568 }, { width: 1440, height: 900 }];
const countdown = (page: Page) => page.getByTestId('first-move-banner');

for (const size of SIZES) {
  const at = `${size.width}×${size.height}`;
  for (const [control, label] of [[FIVE, '5+0'], [null, 'без лимита']] as const) {
    test(`друг до принятия видит соперника, цвет, часы и момент старта: ${label}, ${at}`, async ({ page }) => {
      await page.setViewportSize(size);
      await mockApi(page, { kind: 'invite', timeControl: control });
      await page.goto(URL_WITH_CODE);
      const panel = page.getByRole('complementary', { name: 'Вас вызывают на партию' });
      const accept = panel.getByRole('button', { name: 'Принять вызов' });
      const terms = [
        panel.getByText('Александра Велик'),
        panel.getByText('Вы играете белыми'),
        panel.getByText(label, { exact: true }),
        panel.getByText(START),
      ];
      for (const l of [...terms, accept, panel.getByRole('link', { name: 'Не сейчас' })]) await expect(l).toBeInViewport({ ratio: 1 });
      // Условия выше кнопки и не спрятаны под закреплённым подвалом.
      const top = (await accept.boundingBox())!.y;
      for (const l of terms) {
        const box = (await l.boundingBox())!;
        expect(box.y + box.height).toBeLessThanOrEqual(top);
      }
      await expect(countdown(page)).toHaveCount(0);
      // Есть ли автор в сети, сервер до входа не говорит.
      await expect(page.getByText('в сети')).toHaveCount(0);
    });
  }
}

for (const size of PHONES) {
  test(`автор: копирование, отправка, срок и отмена выше превью, ${size.width}×${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockApi(page, { kind: 'waiting', timeControl: FIVE });
    await page.goto(`/play/${GAME_ID}`);
    const board = page.locator('.board-box');
    await expect(page.getByRole('status').filter({ hasText: 'Ждём, пока друг примет вызов' })).toContainText(START);
    const boardTop = (await board.boundingBox())!.y;
    for (const l of [
      page.getByRole('button', { name: 'Скопировать' }),
      page.getByRole('link', { name: 'Telegram' }),
      page.getByRole('link', { name: 'WhatsApp' }),
      page.getByText('Приглашение действует 24 часа.'),
      page.getByRole('button', { name: 'Отменить приглашение' }),
    ]) {
      await expect(l).toBeInViewport({ ratio: 1 });
      const box = (await l.boundingBox())!;
      expect(box.y + box.height).toBeLessThanOrEqual(boardTop);
    }
    await expect(countdown(page)).toHaveCount(0);
    const wa = new URL((await page.getByRole('link', { name: 'WhatsApp' }).getAttribute('href'))!);
    expect(wa.searchParams.get('text')).toMatch(/^Сыграем в шахматы на ChessBerry\? http.+\?code=AbCd1234$/);
  });
}

const NEXT = ['Создать приглашение', 'На главную'];
/** Почему ссылка не сработала (CHE-288): у каждой причины свой текст и безопасный следующий шаг. */
const CLOSED = [
  { name: 'expired', mock: { inviteStatus: 'aborted', closeReason: 'expired' }, title: 'Приглашение устарело', next: NEXT },
  { name: 'cancelled', mock: { inviteStatus: 'aborted', closeReason: 'cancelled' }, title: 'Приглашение отменено', next: NEXT },
  { name: 'unknown', mock: { inviteStatus: 'aborted' }, title: 'Приглашение больше не действует', next: NEXT },
  { name: 'taken', mock: { inviteStatus: 'active' }, title: 'Место уже занято', next: NEXT },
] as const;

async function shot(page: Page, name: string) {
  if (!process.env.E2E_SHOTS) return;
  await page.waitForTimeout(600); // карточки проявляются
  const { width, height } = page.viewportSize()!;
  await page.screenshot({ path: `screenshots/invite-${name}-${width}x${height}.png` });
}

/** Причина и оба действия видны без прокрутки; технических кодов на экране нет. */
async function expectClosed(page: Page, title: string, next: readonly string[]) {
  await expect(page.getByRole('heading', { name: title })).toBeInViewport({ ratio: 1 });
  await expect(page.locator('.link-error[role=alert] p')).toBeInViewport({ ratio: 1 });
  for (const name of next) await expect(page.getByRole('link', { name }).or(page.getByRole('button', { name }))).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'Принять вызов' })).toHaveCount(0);
  await expect(page.getByRole('complementary', { name: title })).not.toContainText(/not_found|already_full|aborted|network|\d{3}/);
}

for (const size of SIZES) {
  const at = `${size.width}×${size.height}`;
  for (const { name, mock, title, next } of CLOSED) {
    test(`ссылка не сработала: «${title}», ${at}`, async ({ page }) => {
      await page.setViewportSize(size);
      await mockApi(page, { kind: 'invite', account: false, ...mock });
      await page.goto(URL_WITH_CODE);
      await expectClosed(page, title, next);
      // Чужому не говорим, кто играет и как.
      if (name === 'taken') await expect(page.getByText('Александра Велик')).toHaveCount(0);
      await shot(page, name);
      await page.reload();
      await expectClosed(page, title, next);
    });
  }

  test(`неверная ссылка и чужая партия без кода, ${at}`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockApi(page, { kind: 'invite', account: false });
    await page.route('**/invite?code=*', (r) => r.fulfill({ status: 404, json: { error: { code: 'not_found', message: 'Not found' } } }));
    await page.goto(URL_WITH_CODE);
    await expectClosed(page, 'Приглашение не найдено', NEXT);
    await shot(page, 'not-found');
    await page.goto(`/play/${GAME_ID}`);
    await expectClosed(page, 'Это чужая партия', NEXT);
    await shot(page, 'foreign');
  });

  test(`обрыв сети — отдельно от приглашения: повтор кнопкой и сам, когда связь вернулась, ${at}`, async ({ page, context }) => {
    await page.setViewportSize(size);
    await mockApi(page, { kind: 'invite', timeControl: FIVE });
    let down = true;
    await page.route(`**/games/${GAME_ID}`, (r) => (down ? r.abort() : r.fallback()));
    await page.goto(URL_WITH_CODE);
    await expectClosed(page, 'Нет связи с сервером', ['Попробовать ещё раз', 'На главную']);
    await shot(page, 'network');
    await page.getByRole('button', { name: 'Попробовать ещё раз' }).click();
    await expect(page.getByRole('button', { name: 'Попробовать ещё раз' })).toBeEnabled();
    await context.setOffline(true);
    down = false;
    await context.setOffline(false);
    await expect(page.getByRole('button', { name: 'Принять вызов' })).toBeVisible();
  });

  test(`автор возвращается по своей закрытой ссылке, ${at}`, async ({ page }) => {
    await page.setViewportSize(size);
    let updatedAt = '';
    await mockApi(page, { kind: 'waiting' });
    await page.route(`**/games/${GAME_ID}`, (r) =>
      r.fulfill({ json: { game: { ...game('waiting'), status: 'aborted', createdAt: '2026-01-01T00:00:00Z', updatedAt }, moves: [] } }),
    );
    for (const [name, at, title] of [
      ['own-expired', '2026-01-02T00:00:00Z', 'Приглашение устарело'],
      ['own-cancelled', '2026-01-01T00:05:00Z', 'Приглашение отменено'],
    ] as const) {
      updatedAt = at;
      await page.goto(URL_WITH_CODE);
      await expect(page.getByText(title).last()).toBeInViewport({ ratio: 1 });
      for (const link of NEXT) await expect(page.getByRole('link', { name: link }).last()).toBeInViewport({ ratio: 1 });
      await expect(page.getByText('не в сети')).toHaveCount(0);
      await shot(page, name);
    }
  });

  test(`автор: отмена без сети не проходит молча, ${at}`, async ({ page }) => {
    await page.setViewportSize(size);
    await mockApi(page, { kind: 'waiting', timeControl: FIVE });
    await page.route(`**/games/${GAME_ID}/abort`, (r) => r.abort());
    await page.goto(`/play/${GAME_ID}`);
    await page.getByRole('button', { name: 'Отменить приглашение' }).click();
    await expect(page.locator('.notice[role=alert]')).toContainText('Не удалось отменить приглашение');
    await expect(page.getByRole('button', { name: 'Отменить приглашение' })).toBeEnabled();
    await page.getByRole('button', { name: 'Отменить приглашение' }).scrollIntoViewIfNeeded();
    await shot(page, 'cancel-failed');
  });
}

test.describe('две и три сессии с настоящим сервером', () => {
  const API = process.env.E2E_API_URL;
  test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

  async function twoPages(browser: Browser) {
    const author = await browser.newContext();
    const friend = await browser.newContext();
    return { a: await author.newPage(), f: await friend.newPage(), close: () => Promise.all([author.close(), friend.close()]) };
  }

  async function invite(page: Page, control: string) {
    await page.goto('/play');
    const form = page.getByRole('form', { name: 'Игра с другом' });
    await form.getByText(control, { exact: true }).click();
    await form.getByText('Белые', { exact: true }).click();
    await form.getByRole('button', { name: 'Создать ссылку' }).click();
    const field = page.getByRole('textbox', { name: 'Ссылка-приглашение' });
    await expect(field).toHaveValue(/\/play\/.+\?code=/);
    const link = await field.inputValue();
    return { link, id: new URL(link).pathname.split('/').pop()! };
  }

  /** Партия глазами сервера, запрос от имени игрока на странице. */
  async function onServer(page: Page, request: APIRequestContext, id: string) {
    const token = await page.evaluate(() => (JSON.parse(localStorage.getItem('chess.auth')!) as { accessToken: string }).accessToken);
    const res = await request.get(`${API}/games/${id}`, { headers: { Authorization: `Bearer ${token}` } });
    expect(res.ok()).toBe(true);
    const { game } = (await res.json()) as { game: { status: string; updatedAt: string; blackId: string | null } };
    return { ...game, now: Date.parse(res.headers()['x-server-now']!) };
  }

  for (const control of ['5+0', 'Без лимита']) {
    test(`${control}: открытие и отказ партию не начинают, принятие начинает одну`, async ({ browser, request }) => {
      test.setTimeout(120_000);
      const { a, f, close } = await twoPages(browser);
      try {
        const { link, id } = await invite(a, control);
        let joins = 0;
        f.on('request', (r) => void (r.method() === 'POST' && r.url().endsWith(`/games/${id}/join`) && joins++));

        // Открыл, обновил, отказался: сервер всё ещё ждёт.
        await f.goto(link);
        await expect(f.getByText(START)).toBeVisible();
        await f.reload();
        await f.getByRole('link', { name: 'Не сейчас' }).click();
        await expect(f).toHaveURL(/\/$/);
        expect(await onServer(a, request, id)).toMatchObject({ status: 'waiting', blackId: null });
        await expect(a.getByText('Ждём, пока друг примет вызов')).toBeVisible();
        for (const p of [a, f]) await expect(countdown(p)).toHaveCount(0);
        expect(joins).toBe(0);

        // Вернулся и согласился двойным щелчком.
        await f.goto(link);
        await f.getByRole('button', { name: 'Принять вызов' }).dblclick();
        await expect(a.getByText('Ваш ход', { exact: true })).toBeVisible({ timeout: 30_000 });
        await expect(f.getByText('Ход соперника', { exact: true })).toBeVisible();
        expect(joins).toBe(1);
        for (const p of [a, f]) expect(new URL(p.url()).pathname).toBe(`/play/${id}`);

        if (control === '5+0') {
          // Отсчёт на экране — срок сервера: 30 с от входа друга.
          await expect(countdown(a)).toContainText('Ваш первый ход');
          await expect(countdown(f)).toContainText('Ждём первый ход соперника');
          for (const p of [a, f]) {
            const game = await onServer(p, request, id);
            expect(game.status).toBe('active');
            const left = 30 - (game.now - Date.parse(game.updatedAt)) / 1000;
            const shown = Number(/через\s*(\d+)/.exec((await countdown(p).textContent())!)![1]);
            expect(Math.abs(shown - left)).toBeLessThanOrEqual(3);
          }
        } else {
          expect((await onServer(a, request, id)).status).toBe('active');
          for (const p of [a, f]) await expect(countdown(p)).toHaveCount(0);
        }
        // Повторное открытие ссылки возвращает в ту же партию.
        await f.goto(link);
        await expect(f.getByText('Ход соперника', { exact: true })).toBeVisible();
        expect(joins).toBe(1);
      } finally {
        await close();
      }
    });
  }

  test('превью ссылки на русском, отменённую ссылку принять нельзя', async ({ browser, request }) => {
    const { a, f, close } = await twoPages(browser);
    try {
      const { link } = await invite(a, 'Без лимита');
      const html = await (await request.get(link)).text();
      expect(html).toMatch(/<meta property="og:title" content="[^"]+ приглашает вас сыграть в шахматы"/);
      expect(html).toContain('<meta property="og:description" content="Без лимита · Вы играете чёрными · Принять вызов"');
      await a.getByRole('button', { name: 'Отменить приглашение' }).click();
      await expect(a.getByRole('button', { name: 'Отменить приглашение' })).toHaveCount(0);
      // Автору — та же причина, что и другу.
      await expect(a.getByRole('dialog', { name: 'Итог партии' })).toContainText('Приглашение отменено');
      await f.goto(link);
      await expectClosed(f, 'Приглашение отменено', NEXT);
      await f.reload();
      await expectClosed(f, 'Приглашение отменено', NEXT);
    } finally {
      await close();
    }
  });

  test('третий по занятой ссылке не входит, игроки по ней возвращаются в свою партию', async ({ browser, request }) => {
    test.setTimeout(120_000);
    const { a, f, close } = await twoPages(browser);
    const stranger = await browser.newContext();
    const s = await stranger.newPage();
    try {
      const { link, id } = await invite(a, 'Без лимита');
      // Свою ссылку автор открывает как своё приглашение, а не как вызов самому себе.
      await a.goto(link);
      await expect(a.getByText('Ждём, пока друг примет вызов')).toBeVisible();
      // Третий открыл раньше, но не успел: место заняли, пока он читал.
      await s.goto(link);
      await expect(s.getByRole('button', { name: 'Принять вызов' })).toBeVisible();
      await f.goto(link);
      await f.getByRole('button', { name: 'Принять вызов' }).click();
      await expect(f.getByText('Ход соперника', { exact: true })).toBeVisible();
      await s.getByRole('button', { name: 'Принять вызов' }).click();
      await expectClosed(s, 'Место уже занято', NEXT);
      await s.reload();
      await expectClosed(s, 'Место уже занято', NEXT);
      const before = await onServer(a, request, id);
      for (const [p, turn] of [[a, 'Ваш ход'], [f, 'Ход соперника']] as const) {
        await p.goto(link);
        await expect(p.getByText(turn, { exact: true })).toBeVisible();
        expect(new URL(p.url()).pathname).toBe(`/play/${id}`);
      }
      expect(await onServer(a, request, id)).toMatchObject({ status: 'active', blackId: before.blackId, updatedAt: before.updatedAt });
    } finally {
      await stranger.close();
      await close();
    }
  });

  test('отмена и принятие одновременно: у обоих один и тот же исход', async ({ browser, request }) => {
    test.setTimeout(120_000);
    const { a, f, close } = await twoPages(browser);
    try {
      for (let i = 0; i < 3; i++) {
        const { link, id } = await invite(a, 'Без лимита');
        await f.goto(link);
        const accept = f.getByRole('button', { name: 'Принять вызов' });
        await expect(accept).toBeVisible();
        const cancel = a.getByRole('button', { name: 'Отменить приглашение' });
        await expect(cancel).toBeVisible();
        // Событием, а не мышью: мышь ждёт, пока кнопка замрёт, и гонки не выходит. Друг успел раньше — кнопки уже нет.
        await Promise.all([cancel.dispatchEvent('click', undefined, { timeout: 2000 }).catch(() => {}), accept.dispatchEvent('click')]);
        const closed = f.getByRole('heading', { name: 'Приглашение отменено' });
        await expect(closed.or(f.getByText('Ход соперника', { exact: true }))).toBeVisible();
        for (const reload of [false, true]) {
          if (reload) await Promise.all([a.reload(), f.reload()]);
          if ((await onServer(a, request, id)).status === 'active') {
            await expect(a.getByText('Ваш ход', { exact: true })).toBeVisible();
            await expect(f.getByText('Ход соперника', { exact: true })).toBeVisible();
          } else {
            await expect(a.getByRole('dialog', { name: 'Итог партии' })).toContainText('Приглашение отменено');
            await expectClosed(f, 'Приглашение отменено', NEXT);
          }
        }
      }
    } finally {
      await close();
    }
  });

  test('обрыв в момент принятия: вход один, после связи открывается та же партия', async ({ browser, request }) => {
    const { a, f, close } = await twoPages(browser);
    try {
      const { link, id } = await invite(a, 'Без лимита');
      await f.goto(link);
      // Сервер вход принял, а ответ до друга не дошёл.
      await f.route(`**/games/${id}/join`, async (r) => {
        await r.fetch();
        await r.abort();
      }, { times: 1 });
      await f.getByRole('button', { name: 'Принять вызов' }).click();
      await expect(f.getByRole('alert').filter({ hasText: /Нет связи|Не удалось принять/ })).toBeVisible();
      await expect(a.getByText('Ваш ход', { exact: true })).toBeVisible();
      await f.reload();
      await expect(f.getByText('Ход соперника', { exact: true })).toBeVisible();
      expect((await onServer(f, request, id)).status).toBe('active');
    } finally {
      await close();
    }
  });
});

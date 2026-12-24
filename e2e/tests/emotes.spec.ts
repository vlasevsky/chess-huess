import { expect, test, type Browser, type Page } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';

/**
 * Эмоции в партии (CHE-254) в двух контекстах против настоящего сервера: видны и слышны обоим, исчезают через
 * 3 секунды, звук выключается в шапке, «Скрыть до конца партии» не действует на реванш, на узком экране облачко
 * ничего не закрывает. Нужен `E2E_API_URL`; `E2E_SHOTS=1` — скриншоты `screenshots/emote-*.png`.
 */
test.use(NO_WEBGL);
const API = process.env.E2E_API_URL;
test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

async function post(path: string, method: string, body: unknown, token?: string) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  expect(res.ok, `${method} ${path}`).toBe(true);
  return res.json();
}

interface Player {
  page: Page;
  token: string;
}

/** Партия двух гостей, обе вкладки открыты и на связи. */
async function duel(browser: Browser, reducedMotion?: 'reduce', moves: string[] = ['e2e4', 'e7e5']): Promise<{ id: string; white: Player; black: Player }> {
  const [w, b] = await Promise.all([post('/auth/guest', 'POST', {}), post('/auth/guest', 'POST', {})]);
  const game = await post('/games', 'POST', { mode: 'online', color: 'w', timeControl: { initialSec: 600, incrementSec: 0 } }, w.accessToken);
  await post(`/games/${game.id}/join`, 'POST', { inviteCode: game.inviteCode }, b.accessToken);
  for (const [i, uci] of moves.entries()) await post(`/games/${game.id}/moves`, 'POST', { uci, ply: i + 1 }, (i % 2 ? b : w).accessToken);
  const open = async (auth: { accessToken: string }, displayName: string): Promise<Player> => {
    const context = await browser.newContext({ reducedMotion });
    await context.addInitScript(([value, profile]) => {
      localStorage.setItem('chess.auth', value!);
      localStorage.setItem('chess.profile', profile!);
      // Считаем тоны, которые правда идут в колонки: контекст запущен.
      const start = OscillatorNode.prototype.start;
      Object.assign(window, { tones: 0 });
      OscillatorNode.prototype.start = function (...args) {
        if (this.context.state === 'running') (window as unknown as { tones: number }).tones++;
        return start.apply(this, args);
      };
    }, [JSON.stringify(auth), JSON.stringify({ state: { displayName, avatar: 1 }, version: 1 })]);
    const page = await context.newPage();
    await page.goto(`/play/${game.id}`);
    await wake(page);
    return { page, token: auth.accessToken };
  };
  const [white, black] = await Promise.all([open(w, 'Максимилиан Гро'), open(b, 'Александр Велик')]);
  for (const p of [white.page, black.page]) await expect(p.locator('.plate.top .presence.online')).toBeVisible();
  return { id: game.id, white, black };
}

/** Браузер пускает звук после первого нажатия на странице. Первый звук его ещё только запускает. */
async function wake(page: Page) {
  const button = page.getByRole('button', { name: 'Перевернуть доску' });
  await button.click();
  await button.click();
}

const chip = (page: Page, text: string) => page.getByTestId('reaction-bar').getByRole('button', { name: text });
const bubble = (page: Page, by: 'w' | 'b') => page.getByTestId(`reaction-bubble-${by}`);
const tones = (page: Page) => page.evaluate(() => (window as unknown as { tones: number }).tones);

test('эмоция видна и слышна обоим, исчезает через 3 секунды, звук выключается', async ({ browser }) => {
  const { white, black } = await duel(browser);
  const both = [white.page, black.page];

  await expect(white.page.getByTestId('reaction-bar').getByRole('button')).toHaveText(['Удачи!', 'Вау!', 'Упс!']);
  await chip(white.page, 'Вау!').click();
  await Promise.all(
    both.map(async (p) => {
      await expect(bubble(p, 'w')).toHaveText('Вау!');
      const seen = Date.now();
      await expect(bubble(p, 'w')).toHaveCount(0, { timeout: 5000 });
      const lived = Date.now() - seen;
      expect(lived).toBeGreaterThan(2000);
      expect(lived).toBeLessThan(3600);
    }),
  );

  // Звуковой контекст уже запущен: каждая эмоция слышна у обоих.
  const before = await Promise.all(both.map(tones));
  await chip(black.page, 'Удачи!').click();
  for (const [i, p] of both.entries()) {
    await expect(bubble(p, 'b')).toHaveText('Удачи!');
    await expect.poll(() => tones(p)).toBeGreaterThan(before[i]!);
  }

  // Чёрные выключили звук: облачко есть, звука нет. У белых звук остался.
  await black.page.getByRole('button', { name: 'Выключить звук' }).click();
  const [w1, b1] = await Promise.all(both.map(tones));
  await chip(white.page, 'Упс!').click();
  await expect(bubble(black.page, 'w')).toHaveText('Упс!');
  await expect.poll(() => tones(white.page)).toBeGreaterThan(w1!);
  await expect(bubble(black.page, 'w')).toHaveCount(0, { timeout: 5000 });
  expect(await tones(black.page)).toBe(b1);
  for (const p of both) await p.context().close();
});

test('«Скрыть до конца партии» действует только на эту партию', async ({ browser }) => {
  const { id, white, black } = await duel(browser);

  await chip(white.page, 'Удачи!').click();
  await bubble(black.page, 'w').click();
  await black.page.getByRole('button', { name: 'Скрыть до конца партии' }).click();
  await expect(bubble(black.page, 'w')).toHaveCount(0);

  // Белые ничего не замечают: своё облачко видят как прежде. У чёрных ни облачка, ни звука.
  const hidden = async () => {
    const quiet = await tones(black.page);
    await chip(white.page, 'Вау!').click();
    await expect(bubble(white.page, 'w')).toBeVisible();
    await black.page.waitForTimeout(700);
    await expect(bubble(black.page, 'w')).toHaveCount(0);
    expect(await tones(black.page)).toBe(quiet);
  };
  await hidden();
  await black.page.reload();
  await expect(black.page.locator('.plate.top .presence.online')).toBeVisible();
  await hidden();
  // Свои эмоции у чёрных работают.
  await chip(black.page, 'Упс!').click();
  await expect(bubble(black.page, 'b')).toBeVisible();

  // Реванш — уже другая партия.
  await post(`/games/${id}/resign`, 'POST', {}, black.token);
  await post(`/games/${id}/rematch`, 'POST', { action: 'offer' }, white.token);
  await post(`/games/${id}/rematch`, 'POST', { action: 'accept' }, black.token);
  for (const p of [white.page, black.page]) {
    await expect(p).not.toHaveURL(new RegExp(id));
    await expect(p.locator('.plate.top .presence.online')).toBeVisible();
  }
  await chip(white.page, 'Удачи!').click();
  await expect(bubble(black.page, 'b')).toHaveText('Удачи!');
  for (const p of [white.page, black.page]) await p.context().close();
});

test('частые эмоции: кнопки ждут 3 секунды; после обрыва пропущенная не повторяется, новые приходят', async ({ browser }) => {
  const { white, black } = await duel(browser);
  await chip(white.page, 'Удачи!').click();
  for (const text of ['Удачи!', 'Вау!', 'Упс!']) await expect(chip(white.page, text)).toBeDisabled();
  await expect(bubble(black.page, 'w')).toHaveText('Удачи!');
  // Кнопка ожила — следующая эмоция доходит, старая её не съедает раньше времени.
  await chip(white.page, 'Вау!').click({ timeout: 5000 });
  await expect(bubble(black.page, 'w')).toHaveText('Вау!');
  await black.page.waitForTimeout(1500);
  await expect(bubble(black.page, 'w')).toHaveText('Вау!');

  await black.page.context().setOffline(true);
  await expect(black.page.getByText('Соединение потеряно, переподключаемся…').first()).toBeVisible();
  await expect(bubble(black.page, 'w')).toHaveCount(0, { timeout: 5000 });
  await chip(white.page, 'Упс!').click({ timeout: 5000 });
  await expect(bubble(white.page, 'w')).toHaveText('Упс!');
  await black.page.context().setOffline(false);
  await expect(black.page.getByText('Соединение потеряно, переподключаемся…')).toHaveCount(0, { timeout: 15_000 });
  await black.page.waitForTimeout(700);
  await expect(bubble(black.page, 'w')).toHaveCount(0);
  await chip(white.page, 'Удачи!').click({ timeout: 5000 });
  await expect(bubble(black.page, 'w')).toHaveText('Удачи!');
  for (const p of [white.page, black.page]) await p.context().close();
});

test('320px: облачко не закрывает выбор фигуры при превращении', async ({ browser }) => {
  const { white, black } = await duel(browser, 'reduce', ['a2a4', 'b7b5', 'a4b5', 'a7a6', 'b5a6', 'c8b7', 'a6b7', 'h7h6']);
  const p = white.page;
  await p.setViewportSize({ width: 320, height: 568 });
  await play(p, 'b7a8');
  const menu = p.getByRole('dialog', { name: 'Превращение пешки' });
  await expect(menu).toBeVisible();
  await chip(black.page, 'Вау!').click();
  await expect(bubble(p, 'b')).toBeVisible();
  const [m, e] = [(await menu.boundingBox())!, (await bubble(p, 'b').boundingBox())!];
  const apart = e.x + e.width <= m.x + 0.5 || m.x + m.width <= e.x + 0.5 || e.y + e.height <= m.y + 0.5 || m.y + m.height <= e.y + 0.5;
  if (process.env.E2E_SHOTS) await p.screenshot({ path: 'screenshots/emote-320x568-promotion.png' });
  expect(apart, JSON.stringify({ m, e })).toBe(true);
  await menu.getByRole('button', { name: 'Ферзь' }).click();
  await expect(menu).toHaveCount(0);
  for (const x of [white.page, black.page]) await x.context().close();
});

/** На что облачко (или вопрос о скрытии) налезает, и вылезает ли за экран. Пустой список — всё на месте. */
const covered = (page: Page, css: string) =>
  page.evaluate((selector) => {
    const found: string[] = [];
    const box = document.querySelector(selector)?.getBoundingClientRect();
    if (!box) return ['нет облачка'];
    if (box.left < 0 || box.right > innerWidth || box.top < 0) found.push('за краем');
    for (const el of document.querySelectorAll('.board-box, .clock, .react-bar, .ph-bar, .ph-head, .brain-pill, .plate .ava')) {
      const b = el.getBoundingClientRect();
      if (Math.min(box.right, b.right) - Math.max(box.left, b.left) > 0.5 && Math.min(box.bottom, b.bottom) - Math.max(box.top, b.top) > 0.5) found.push(el.className.toString());
    }
    for (const name of document.querySelectorAll('.plate[data-emote] .nm')) if (name.getBoundingClientRect().width < 40) found.push('имя сжато');
    return found;
  }, css);

test('облачко не закрывает доску, часы и кнопки', async ({ browser }) => {
  test.setTimeout(120_000);
  const { white, black } = await duel(browser, 'reduce');
  const shot = async (name: string) => {
    if (!process.env.E2E_SHOTS) return;
    await black.page.waitForTimeout(100); // при «меньше движения» стили приходят на кадр позже
    await black.page.screenshot({ path: `screenshots/emote-${name}.png` });
  };
  const codes = [['gl', 'Удачи!'], ['wow', 'Вау!'], ['oops', 'Упс!']] as const;
  let n = 0;
  for (const [width, height] of [[320, 568], [390, 664], [768, 1024], [844, 390], [900, 700], [1280, 720], [1440, 900]] as const) {
    await black.page.setViewportSize({ width, height });
    // Самая длинная фраза — у себя, у соперника по очереди: у обеих плашек сразу.
    const [code, text] = codes[n++ % 3]!;
    const reactions = black.page.getByRole('button', { name: 'Реакция' });
    if (width <= 600) await reactions.click();
    await chip(black.page, 'Удачи!').click();
    await chip(white.page, text).click();
    await expect(bubble(black.page, 'b')).toBeVisible();
    await expect(bubble(black.page, 'w')).toBeVisible();
    await expect.soft.poll(() => covered(black.page, '.plate.bottom .emote'), { message: `моё, ${width}×${height}`, timeout: 2000 }).toEqual([]);
    await expect.soft.poll(() => covered(black.page, '.plate.top .emote'), { message: `соперника, ${width}×${height}`, timeout: 2000 }).toEqual([]);
    await shot(`${width}x${height}-${code}`);
    await bubble(black.page, 'w').click();
    await expect.soft.poll(() => covered(black.page, '.emote-hide'), { message: `вопрос, ${width}×${height}`, timeout: 2000 }).toEqual([]);
    await shot(`${width}x${height}-hide`);
    await black.page.keyboard.press('Escape');
    await expect(black.page.locator('.emote-hide')).toHaveCount(0);
    await expect(bubble(black.page, 'b')).toHaveCount(0, { timeout: 5000 });
    await black.page.waitForTimeout(300);
  }
  for (const p of [white.page, black.page]) await p.context().close();
});

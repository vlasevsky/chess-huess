import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL } from './board2d';

/**
 * Онлайн-партия на телефоне и планшете: счётчик мозгов не закрывает плашку соперника, реакции не сжимают мою
 * и не уходят за край. Нужен `E2E_API_URL`, как в online-clock.spec.ts.
 */
test.use(NO_WEBGL);
const API = process.env.E2E_API_URL;
test.skip(!API, 'нужен сервер: задайте E2E_API_URL');

const SIZES = [
  [320, 640],
  [390, 844],
  [768, 1024],
  [844, 390],
  [900, 700],
  [1024, 768],
  [1280, 720],
] as const;

async function post(path: string, method: string, body: unknown, token?: string) {
  const res = await fetch(API + path, {
    method,
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  expect(res.ok, `${method} ${path}`).toBe(true);
  return res.json();
}

/** Что перекрывается, не помещается или сжато до нечитаемого. Пустой список — всё на месте. */
const problems = (page: Page) =>
  page.evaluate(() => {
    const box = (el: Element) => el.getBoundingClientRect();
    const overlap = (a: DOMRect, b: DOMRect) =>
      Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5;
    const parts = [...document.querySelectorAll('.brain-pill, .plate-row > *, .board-box, .panel-body')];
    const found: string[] = [];
    parts.forEach((a, i) => {
      if (box(a).left < -0.5 || box(a).right > innerWidth + 0.5) found.push(`за краем: ${a.className}`);
      for (const b of parts.slice(i + 1)) if (overlap(box(a), box(b))) found.push(`${a.className} × ${b.className}`);
    });
    for (const name of document.querySelectorAll('.plate .nm')) {
      if (box(name).width < 60) found.push(`имя сжато: ${Math.round(box(name).width)}px`);
    }
    if (document.documentElement.scrollWidth > innerWidth) found.push('прокрутка вбок');
    return found;
  });

test('плашки, счётчик мозгов и реакции не мешают друг другу на узких экранах', async ({ page }) => {
  const [me, rival] = await Promise.all([post('/auth/guest', 'POST', {}), post('/auth/guest', 'POST', {})]);
  me.profile = await post('/me', 'PATCH', { displayName: 'Максимилиан Гро' }, me.accessToken);
  await post('/me', 'PATCH', { displayName: 'Александр Велик' }, rival.accessToken);
  const game = await post('/games', 'POST', { mode: 'online', color: 'w', timeControl: { initialSec: 600, incrementSec: 0 } }, me.accessToken);
  await post(`/games/${game.id}/join`, 'POST', { inviteCode: game.inviteCode }, rival.accessToken);

  await page.addInitScript((value) => localStorage.setItem('chess.auth', value), JSON.stringify(me));
  await page.goto(`/play/${game.id}`);
  await expect(page.getByTestId('reaction-bar')).toBeVisible();
  for (const [width, height] of SIZES) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => problems(page), { message: `${width}×${height}` }).toEqual([]);
  }
});

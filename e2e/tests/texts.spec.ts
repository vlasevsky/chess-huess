import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL } from './board2d';
import { FRIEND_ID, GAME_ID, mockApi, type GameKind } from './mockApi';

/**
 * Русский интерфейс (CHE-276, docs/design/texts.md): на экранах, в подсказках и названиях для озвучивания
 * нет английских слов. Бренд, сервисы, клавиши и шахматная нотация — исключения. Сервер не нужен.
 */
test.use(NO_WEBGL);

const ALLOWED = /ChessBerry|chessberry\.app|Stockfish|Google|Telegram|WhatsApp|Esc|Home|End|Ctrl\+Z/g;
/** Ники из mockApi и пример ника в подсказке поля. */
const NICKS = /@?user_[a-z]\d|player_42/g;
/** Ход в записи SAN: `exd5`, `Qxg2+`, `e8=Q`. */
const SAN = /(?<![a-z])[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8](=[QRBN])?[+#]?(?![a-z\d])/g;

/** Видимый текст, `aria-label`, `title`, `alt` и `placeholder` со словами латиницей. */
async function latin(page: Page): Promise<string[]> {
  const all = await page.evaluate(() => {
    const out: string[] = [document.title];
    for (const el of document.body.querySelectorAll('*')) {
      if (el.closest('script, style, nextjs-portal')) continue;
      for (const a of ['aria-label', 'title', 'alt', 'placeholder']) out.push(el.getAttribute(a) ?? '');
      for (const n of el.childNodes) if (n.nodeType === Node.TEXT_NODE) out.push(n.textContent ?? '');
    }
    return out;
  });
  // Ссылки на приглашение и страницу игрока показаны целиком.
  return [...new Set(all.filter((t) => !/^https?:/.test(t) && /[a-z]{3}/i.test(t.replace(ALLOWED, '').replace(NICKS, '').replace(SAN, ''))))];
}

const hud = (id: string) => (page: Page) => page.getByTestId(id).click();
const result = async (page: Page) => {
  const strip = page.locator('.ph-strip');
  await page.locator('.result').or(strip).waitFor();
  if (await strip.isVisible()) await strip.getByRole('button', { name: 'Итоги и разбор' }).click();
};
const review = async (page: Page) => {
  await result(page);
  await page.getByRole('button', { name: /Разобрать|Разбор/ }).first().click();
  await expect(page.locator('.cats')).toBeVisible({ timeout: 45_000 });
  // На компьютере карточка — в шагах разбора, на телефоне — в сводке.
  if (page.viewportSize()!.width > 600) await page.getByTestId('review-start').click();
  await expect(page.getByRole('button', { name: 'Поделиться карточкой' }).first()).toBeEnabled({ timeout: 45_000 });
};

const SCREENS: [name: string, url: string, open?: (page: Page) => Promise<unknown>, kind?: GameKind, account?: boolean][] = [
  ['главная, гость', '/', undefined, 'active', false],
  ['подарок дня', '/', hud('hud-daily-btn')],
  ['задача дня: выбор', '/', hud('hud-tasks-btn')],
  ['инвентарь', '/', hud('hud-inventory-btn')],
  ['альбом', '/', hud('hud-album-btn')],
  ['магазин', '/', hud('brain-counter')],
  ['задача дня', '/tasks'],
  ['против ИИ', '/ai'],
  ['игра с другом', '/play'],
  ['приглашение другу', `/play/${GAME_ID}`, undefined, 'waiting'],
  ['вызов', `/play/${GAME_ID}`, undefined, 'invite'],
  ['партия', `/play/${GAME_ID}`],
  ['итог', `/play/${GAME_ID}`, result, 'finished'],
  ['разбор', `/play/${GAME_ID}`, review, 'finished'],
  ['карточка итогов', `/play/${GAME_ID}`, async (p) => {
    await review(p);
    await p.getByRole('button', { name: 'Поделиться карточкой' }).first().click();
    await p.getByRole('dialog', { name: 'Карточка итогов' }).waitFor();
  }, 'finished'],
  ['история', '/profile'],
  ['аккаунт', '/profile/account'],
  ['друзья', '/friends'],
  ['игрок', `/player/${FRIEND_ID}`],
  ['нет страницы', '/net-takoy-stranitsy'],
];

for (const [width, height] of [[390, 844], [1440, 900]] as const) {
  for (const [name, url, open, kind = 'active', account = true] of SCREENS) {
    test(`${name}, ${width}×${height}: английских слов нет`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await mockApi(page, { kind, account });
      await page.goto(url === '/play/' + GAME_ID && kind === 'invite' ? `${url}?code=ABCDEF` : url);
      await page.waitForLoadState('load');
      if (open) await open(page);
      await expect(page.locator('h1, h2, .plate').first()).toBeAttached();
      await expect.poll(() => latin(page)).toEqual([]);
      if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/texts-${name.replace(/[^а-яё]+/gi, '-')}-${width}.png` });
    });
  }

  test(`экран упал, ${width}×${height}: сообщение русское, «Повторить» открывает страницу`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await mockApi(page);
    await page.addInitScript(() => {
      const real = window.matchMedia;
      window.matchMedia = () => {
        throw new Error('сломано тестом');
      };
      Object.assign(window, { repair: () => (window.matchMedia = real) });
    });
    await page.goto('/');
    await expect(page.getByRole('heading', { name: 'Страница не открылась' })).toBeVisible();
    expect(await latin(page)).toEqual([]);
    await page.evaluate(() => (window as unknown as { repair: () => void }).repair());
    await page.getByRole('button', { name: 'Повторить' }).click();
    await expect(page.getByRole('heading', { name: 'Новая партия' })).toBeVisible();
  });
}

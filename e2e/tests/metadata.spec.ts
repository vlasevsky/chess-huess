import { expect, test, type Page } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';
import { FRIEND_ID, GAME_ID, mockApi } from './mockApi';

/**
 * Заголовки вкладок и превью ссылок на русском (CHE-241). HTML берём запросом, без JavaScript: так его видит
 * мессенджер. Превью с ником соперника и настоящим сервером — в invite.spec.ts. Сервер не нужен.
 */
test.use(NO_WEBGL);

const HOME = {
  title: 'ChessBerry — Шахматы с друзьями',
  description: 'Играйте с друзьями по ссылке или с одним из пяти монстров. После партии разбирайте ходы прямо в браузере. Это бесплатно.',
  ogTitle: 'ChessBerry — Шахматы с милыми монстрами',
};
const PAGES: [path: string, title: string, ogTitle?: string][] = [
  ['/', HOME.title],
  ['/ai', 'Против ИИ · ChessBerry'],
  ['/play', 'Игра с другом · ChessBerry'],
  [`/play/${GAME_ID}`, 'Приглашение в партию · ChessBerry', 'Вас приглашают сыграть в шахматы'],
  ['/friends', 'Друзья · ChessBerry'],
  [`/player/${FRIEND_ID}`, 'Профиль игрока · ChessBerry', 'Добавьте меня в друзья на ChessBerry'],
  ['/profile', 'Профиль · ChessBerry'],
  ['/profile/account', 'Аккаунт и приватность · ChessBerry'],
  ['/tasks', 'Ежедневная задача · ChessBerry'],
  ['/about', 'О проекте · ChessBerry'],
  ['/privacy', 'Политика конфиденциальности · ChessBerry'],
  ['/terms', 'Условия использования · ChessBerry'],
  ['/net-takoy-stranitsy', 'Страница не найдена · ChessBerry'],
];

test('HTML страниц: заголовок, описание и превью на русском', async ({ request }) => {
  for (const [path, title, ogTitle = HOME.ogTitle] of PAGES) {
    const html = await (await request.get(path)).text();
    const meta = (key: string) => new RegExp(`<meta (?:name|property)="${key}" content="([^"]*)"`).exec(html)?.[1] ?? '';
    const found = {
      title: /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? '',
      description: meta('description'),
      'og:title': meta('og:title'),
      'og:description': meta('og:description'),
      'og:image:alt': meta('og:image:alt'),
    };
    if (process.env.E2E_META) console.log(path, JSON.stringify(found, null, 1));
    expect(found.title, path).toBe(title);
    expect(found['og:title'], path).toBe(ogTitle);
    for (const [key, text] of Object.entries(found)) {
      expect(text, `${path} ${key}`).toMatch(/[а-яё]/i);
      expect(text.replace(/ChessBerry|Stockfish/g, ''), `${path} ${key}`).not.toMatch(/[a-z]/i);
    }
    if (path === '/') expect([found.description, found['og:description']]).toEqual([HOME.description, HOME.description]);
  }
});

/** Вкладка «ушла в фон» или вернулась: в headless-браузере настоящего фона нет, подменяем `document.hidden`. */
const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

test('фоновая вкладка: «● Ваш ход» против ИИ, после возврата и хода заголовок обычный', async ({ page }) => {
  await page.addInitScript(() =>
    localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5'] })),
  );
  await page.goto('/ai');
  await expect(page).toHaveTitle('Против Пупсика · ChessBerry');
  await setHidden(page, true);
  await expect(page).toHaveTitle('● Ваш ход · ChessBerry');
  await setHidden(page, false);
  await expect(page).toHaveTitle('Против Пупсика · ChessBerry');

  // Сходили и ушли с вкладки: пока думает соперник — обычный заголовок, ответил — «● Ваш ход».
  await play(page, 'd2d4');
  await setHidden(page, true);
  await expect(page).toHaveTitle('● Ваш ход · ChessBerry', { timeout: 20_000 });
  await setHidden(page, false);
  await expect(page).toHaveTitle('Против Пупсика · ChessBerry');
});

test('фоновая вкладка: онлайн-партия', async ({ page }) => {
  await mockApi(page);
  await page.goto(`/play/${GAME_ID}`);
  await expect(page).toHaveTitle('Против Александра Велик · ChessBerry');
  await setHidden(page, true);
  await expect(page).toHaveTitle('● Ваш ход · ChessBerry');
  await setHidden(page, false);
  await expect(page).toHaveTitle('Против Александра Велик · ChessBerry');
});

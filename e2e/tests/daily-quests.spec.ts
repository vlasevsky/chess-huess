import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';
import { NO_WEBGL, play } from './board2d';
import { mockApi } from './mockApi';

/**
 * «Цели дня» на главной (CHE-217, CHE-263, правила — docs/design/home.md): победа +5, партия с другом +5.
 * Партия с другом — против настоящего сервера, без `E2E_API_URL` эти сценарии пропускаются.
 */

/** Пояс, где сейчас полдень: настоящая полночь не попадает в середину сценария. */
function noonZone(): string {
  const offset = 12 - new Date().getUTCHours();
  return offset < 0 ? `Etc/GMT+${-offset}` : `Etc/GMT-${offset}`; // в Etc/GMT знак обратный
}

test.use({ ...NO_WEBGL, timezoneId: noonZone() });

type Quest = 'win' | 'friend';
type State = 'todo' | 'done' | 'claimed';

const START = 50;
/** За ход до детского мата белых. */
const MATE_IN_ONE = ['e2e4', 'e7e5', 'd1h5', 'b8c6', 'f1c4', 'g8f6'];
const LABEL: Record<Quest, Record<State, string>> = {
  win: { todo: 'Играть', done: 'Забрать', claimed: 'Получено' },
  friend: { todo: 'Пригласить', done: 'Забрать', claimed: 'Получено' },
};

const block = (page: Page) => page.getByTestId('daily-quests');
const card = (page: Page, id: Quest) => page.getByTestId(`quest-${id}`);
const button = (page: Page, id: Quest) => card(page, id).getByRole('button');
/** «Прошлая награда уже у вас: +N мозгов» — незабранное за вчера. */
const carriedNote = (page: Page) => block(page).getByText(/Прошлая награда уже у вас/);
const balance = (page: Page) => page.locator('.brain-val');

/** Раскрывает строку: на широком экране она закрыта и с наградой (CHE-277). */
async function unfold(page: Page) {
  const toggle = block(page).locator('button[aria-expanded]');
  await expect(async () => {
    if ((await toggle.getAttribute('aria-expanded')) === 'false') await toggle.click({ timeout: 1_000 });
    await expect(toggle).toHaveAttribute('aria-expanded', 'true', { timeout: 500 });
  }).toPass({ timeout: 10_000 });
}

/** Что показывает блок и сколько мозгов на счёте. */
async function expectQuests(page: Page, states: Record<Quest, State>, brains: number) {
  await unfold(page);
  for (const id of ['win', 'friend'] as const) await expect(button(page, id)).toHaveText(LABEL[id][states[id]]);
  await expect(balance(page)).toHaveText(String(brains));
  await expect(block(page).getByRole('heading', { name: 'Цели дня', exact: true })).toBeVisible();
}

async function claim(page: Page, id: Quest) {
  await unfold(page);
  await button(page, id).click();
  await expect(button(page, id)).toHaveText('Получено');
}

interface Seed { now?: Date; done?: Quest[]; ai?: string[]; yesterday?: boolean }

/**
 * Записи браузера до первой загрузки: известный баланс и уже полученный подарок дня, чтобы на счёт влияли
 * только награды блока. `done` — выполненные цели, `yesterday` — выполнены вчера,
 * `ai` — незаконченная партия с ИИ.
 */
async function seed(context: BrowserContext, { now, done, ai, yesterday }: Seed = {}) {
  await context.addInitScript(
    ({ now, done, ai, yesterday, brains }) => {
      if (localStorage.getItem('e2e.seeded')) return;
      localStorage.setItem('e2e.seeded', '1');
      const d = now === undefined ? new Date() : new Date(now);
      const date = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
      const put = (key: string, state: object, version: number) => localStorage.setItem(key, JSON.stringify({ state, version }));
      put('chess.brains.v1', { balance: brains }, 0);
      put('chess.dailyBonus', { streakDay: 2, lastClaimDate: date }, 1);
      if (done) put('chess.dailyQuests', { date: yesterday ? '2020-01-01' : date, done, claimed: [] }, 1);
      if (ai) localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ai }));
    },
    { now: now?.getTime(), done, ai, yesterday, brains: START },
  );
}

/** Событие `storage` до соседней вкладки не дошло (спит или опоздало): остаётся только запись в браузере. */
const muteStorageEvent = (context: BrowserContext) =>
  context.addInitScript(() => addEventListener('storage', (e) => e.stopImmediatePropagation(), true));

async function winVsAi(page: Page) {
  await page.goto('/ai');
  await play(page, 'h5f7');
  await expect(page.getByRole('dialog', { name: 'Итог партии' })).toContainText('Победа!');
}

test('победа над ИИ: «Забрать» даёт +5 один раз, перезагрузка и вторая победа не повторяют', async ({ page, context }) => {
  await seed(context, { ai: MATE_IN_ONE });
  await winVsAi(page);
  await page.goto('/');
  await expectQuests(page, { win: 'done', friend: 'todo' }, START);
  await claim(page, 'win');
  await expectQuests(page, { win: 'claimed', friend: 'todo' }, START + 5);
  await page.reload();
  await expectQuests(page, { win: 'claimed', friend: 'todo' }, START + 5);
  await button(page, 'win').click({ force: true }); // «Получено» — aria-disabled
  await expectQuests(page, { win: 'claimed', friend: 'todo' }, START + 5);

  await page.evaluate(
    (moves) => localStorage.setItem('chess.ai', JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves })),
    MATE_IN_ONE,
  );
  await winVsAi(page);
  await page.goto('/');
  await expectQuests(page, { win: 'claimed', friend: 'todo' }, START + 5);
});

test('вторая вкладка видит полученное и не выдаёт его ещё раз', async ({ page, context }) => {
  await seed(context, { done: ['win', 'friend'] });
  await page.goto('/');
  const second = await context.newPage();
  await second.goto('/');
  await expectQuests(second, { win: 'done', friend: 'done' }, START);
  await claim(page, 'win');
  await expectQuests(second, { win: 'claimed', friend: 'done' }, START + 5);
  await claim(second, 'friend');
  for (const p of [page, second]) {
    await expectQuests(p, { win: 'claimed', friend: 'claimed' }, START + 10);
    await p.reload();
    await expectQuests(p, { win: 'claimed', friend: 'claimed' }, START + 10);
  }
});

test('отставшая вкладка: «Забрать» на уже полученной награде не меняет счёт', async ({ page, context }) => {
  await seed(context, { done: ['win', 'friend'] });
  await muteStorageEvent(context);
  await page.goto('/');
  const stale = await context.newPage();
  await stale.goto('/');
  await claim(page, 'win');
  await claim(page, 'friend');
  await expectQuests(stale, { win: 'done', friend: 'done' }, START); // о чужих нажатиях не знает
  // Со старым балансом вкладка записала бы 55 вместо 60, поэтому забраны обе награды, а не одна.
  await claim(stale, 'win');
  for (const p of [page, stale]) {
    await expectQuests(p, { win: 'claimed', friend: 'claimed' }, START + 10);
    await p.reload();
    await expectQuests(p, { win: 'claimed', friend: 'claimed' }, START + 10);
  }
});

test.describe('полночь на открытой главной', () => {
  test.use({ timezoneId: 'UTC' });
  const LATE = new Date('2026-06-15T23:59:00Z');

  for (const [title, claimed, carried] of [
    ['ничего не забрали — на счёт уходит +10', [], 10],
    ['забрали одну — на счёт уходит только вторая', ['win'], 5],
    ['забрали обе — ничего не доначисляется', ['win', 'friend'], 0],
  ] as [string, Quest[], number][]) {
    test(title, async ({ page, context }) => {
      await context.clock.install({ time: LATE });
      await seed(context, { now: LATE, done: ['win', 'friend'] });
      await page.goto('/');
      await expectQuests(page, { win: 'done', friend: 'done' }, START);
      for (const id of claimed) await claim(page, id);

      await context.clock.fastForward('02:00');
      await expectQuests(page, { win: 'todo', friend: 'todo' }, START + 10);
      await expect(carriedNote(page)).toHaveText(carried ? [new RegExp(`\\+${carried}\\D`)] : []);
      await page.reload();
      await expectQuests(page, { win: 'todo', friend: 'todo' }, START + 10);
    });
  }

  test('две вкладки в полночь: незабранное приходит на счёт один раз', async ({ page, context }) => {
    await context.clock.install({ time: LATE });
    await seed(context, { now: LATE, done: ['win', 'friend'] });
    await page.goto('/');
    const second = await context.newPage();
    await second.goto('/');
    await claim(page, 'win');
    await expectQuests(second, { win: 'claimed', friend: 'done' }, START + 5);

    await context.clock.fastForward('02:00');
    for (const p of [page, second]) await expectQuests(p, { win: 'todo', friend: 'todo' }, START + 10);
    for (const p of [page, second]) {
      await p.reload();
      await expectQuests(p, { win: 'todo', friend: 'todo' }, START + 10);
    }
  });

  test('спавшая вкладка не возвращает награду, которую соседняя уже получила и потратила', async ({ page, context }) => {
    await context.clock.install({ time: LATE });
    await seed(context, { now: LATE, done: ['win', 'friend'] });
    await muteStorageEvent(context);
    await page.goto('/');
    const sleeping = await context.newPage();
    await sleeping.goto('/');
    await expectQuests(sleeping, { win: 'done', friend: 'done' }, START);

    // Часы ушли за полночь, а таймеры не сработали: вкладку будит возврат на неё.
    await context.clock.setSystemTime(new Date('2026-06-16T00:01:00Z'));
    const wake = (p: Page) => p.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
    await wake(page);
    await expectQuests(page, { win: 'todo', friend: 'todo' }, START + 10);
    await page.getByTestId('hud-inventory-btn').click();
    await page.getByTestId('inv-board-classic').getByRole('button', { name: /Купить за/ }).click(); // доска за 50
    await page.getByTestId('inventory-buy-confirm').getByRole('button', { name: 'ДА' }).click();
    await expect(balance(page)).toHaveText('10');

    await wake(sleeping);
    await expectQuests(sleeping, { win: 'todo', friend: 'todo' }, 10);
    await expect(carriedNote(sleeping)).toHaveCount(0);
    await page.reload();
    await expectQuests(page, { win: 'todo', friend: 'todo' }, 10);
  });
});

test.describe('партия с другом по ссылке', () => {
  test.skip(!process.env.E2E_API_URL, 'нужен сервер: задайте E2E_API_URL');

  test('проигравший получает +5, победитель +10; перезагрузка, вторая вкладка и полночь не дублируют', async ({ page, context, browser }) => {
    test.setTimeout(150_000);
    const rival = await browser.newContext();
    try {
      await seed(context);
      await seed(rival);
      const loser = page;
      const winner = await rival.newPage();

      await loser.goto('/play');
      const form = loser.getByRole('form', { name: 'Игра с другом' });
      await form.getByText('5+0', { exact: true }).click();
      await form.getByText('Белые', { exact: true }).click();
      await form.getByRole('button', { name: 'Создать ссылку' }).click();
      const link = loser.getByRole('textbox', { name: 'Ссылка-приглашение' });
      await expect(link).toHaveValue(/\/play\/.+\?code=/);
      await winner.goto(await link.inputValue());
      await winner.getByRole('button', { name: 'Принять вызов' }).click();
      await expect(loser.getByText('Ваш ход')).toBeVisible({ timeout: 30_000 });

      // Дурацкий мат: белые проигрывают на втором ходу чёрных.
      const moves = ['f2f3', 'e7e5', 'g2g4', 'd8h4'];
      for (const [i, uci] of moves.entries()) {
        const mover = i % 2 ? winner : loser;
        await expect(mover.getByText('Ваш ход')).toBeVisible({ timeout: 30_000 });
        await play(mover, uci);
      }
      for (const p of [loser, winner]) {
        await expect(p.getByRole('dialog', { name: 'Итог партии' })).toContainText('Мат', { timeout: 30_000 });
      }
      const gameUrl = loser.url();

      // Проигравший: только награда за участие. Открытая заново партия её не возвращает.
      await loser.goto('/');
      await expectQuests(loser, { win: 'todo', friend: 'done' }, START);
      await claim(loser, 'friend');
      await expectQuests(loser, { win: 'todo', friend: 'claimed' }, START + 5);
      await loser.goto(gameUrl);
      await expect(loser.getByRole('dialog', { name: 'Итог партии' })).toBeVisible({ timeout: 30_000 });
      await loser.goto('/');
      await expectQuests(loser, { win: 'todo', friend: 'claimed' }, START + 5);

      // Победитель: две независимые награды, вторую забирает после перезагрузки в другой вкладке.
      await winner.goto('/');
      await expectQuests(winner, { win: 'done', friend: 'done' }, START);
      await claim(winner, 'friend');
      await winner.reload();
      await expectQuests(winner, { win: 'done', friend: 'claimed' }, START + 5);
      const second = await rival.newPage();
      await second.goto('/');
      await claim(second, 'win');
      for (const p of [winner, second]) await expectQuests(p, { win: 'claimed', friend: 'claimed' }, START + 10);
      await second.close();

      // Полночь после настоящей партии: у обоих всё забрано, доначислять нечего.
      for (const [p, brains] of [[loser, START + 5], [winner, START + 10]] as const) {
        const midnight = await p.evaluate(() => new Date().setHours(24, 0, 0, 0));
        await p.clock.install({ time: midnight - 30_000 });
        await p.goto('/');
        await unfold(p);
        await expect(button(p, 'friend')).toHaveText('Получено');
        await p.clock.fastForward('02:00');
        await expectQuests(p, { win: 'todo', friend: 'todo' }, brains);
      }
    } finally {
      await rival.close();
    }
  });
});

interface Box { x: number; y: number; width: number; height: number }

const overlap = (a: Box, b: Box) =>
  Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x) > 0.6 && Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y) > 0.6;

async function boxOf(page: Page, css: string): Promise<Box> {
  const box = await page.locator(css).first().boundingBox();
  expect(box, `${css} на экране`).not.toBeNull();
  return box!;
}

const shot = async (page: Page, name: string) => {
  if (process.env.E2E_SHOTS) await page.screenshot({ path: `screenshots/daily-quests-${name}.png`, animations: 'disabled' });
};

/** Нетронутый блок, обе награды ждут, строка о вчерашней награде (блок выше всего), есть незаконченная партия (карточка «Продолжить партию»). */
const LAYOUTS = [
  ['цели не выполнены', 'todo', {}],
  ['две награды', 'done', { done: ['win', 'friend'] }],
  ['вчерашняя награда начислена', 'carried', { done: ['win', 'friend'], yesterday: true }],
  ['две награды и «Продолжить партию»', 'resume', { done: ['win', 'friend'], ai: MATE_IN_ONE }],
] as [string, string, Seed][];

const isReady = (o: Seed) => !!o.done && !o.yesterday;

for (const [width, height] of [[1440, 900], [1280, 800], [1280, 720]] as const) {
  for (const [title, name, options] of LAYOUTS) {
    test(`вёрстка ${width}×${height}: строка под запуском, ${title}`, async ({ page, context }) => {
      await page.setViewportSize({ width, height });
      await mockApi(page);
      await seed(context, options);
      await page.goto('/');
      const toggle = block(page).locator('button[aria-expanded]');
      const start = page.getByRole('button', { name: 'Начать партию' });
      await expect(toggle).toBeVisible(); // место под кнопкой занимает после гидрации
      await expect(toggle).toHaveAttribute('aria-expanded', 'false'); // и с наградой: запуск не сдвигается (CHE-277)
      if (isReady(options)) await expect(page.getByTestId('quests-sum')).toHaveText('Забрать +10');
      await expect(carriedNote(page)).toHaveCount(options.yesterday ? 1 : 0);
      await expect(page.getByTestId('resume-card')).toHaveCount(options.ai ? 1 : 0);
      await expect(start).toBeInViewport({ ratio: 1 });
      expect((await boxOf(page, '[data-testid=daily-quests]')).y, 'цели ниже запуска').toBeGreaterThanOrEqual((await boxOf(page, '.panel-foot .btn.primary')).y + 48);

      await toggle.click();
      await expect(button(page, 'win')).toHaveText(LABEL.win[isReady(options) ? 'done' : 'todo']);
      await shot(page, `${name}-${width}x${height}`);
      const quests = await boxOf(page, '[data-testid=daily-quests]');
      for (const css of ['.cb', '.panel-body', '.panel-foot']) expect(overlap(quests, await boxOf(page, css)), `блок не закрывает ${css}`).toBe(false);
      expect(quests.y + quests.height).toBeLessThanOrEqual(height);
      for (const id of ['win', 'friend'] as const) await expectOnTop(button(page, id));
      await expectOnTop(start);
    });
  }
}

test.describe('телефон 390×844', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  for (const [title, name, options] of LAYOUTS) {
    test(`вёрстка: раскрытый блок не закрывает панель, ${title}`, async ({ page, context }) => {
      await mockApi(page);
      await seed(context, options);
      await page.goto('/');
      const toggle = block(page).locator('button[aria-expanded]');
      await expect(toggle).toHaveAttribute('aria-expanded', String(isReady(options))); // с наградой открыт сразу
      if (!isReady(options)) await toggle.tap();
      await expect(button(page, 'win')).toHaveText(LABEL.win[isReady(options) ? 'done' : 'todo']);
      await expect(page.locator('.cb')).toBeHidden(); // доски на телефоне на главной нет
      await shot(page, `${name}-390x844`);

      const start = page.getByRole('button', { name: 'Начать партию' });
      await expect(start).toBeInViewport({ ratio: 1 });
      const quests = await boxOf(page, '[data-testid=daily-quests]');
      expect(quests.x).toBeGreaterThanOrEqual(0);
      expect(quests.x + quests.width).toBeLessThanOrEqual(390);
      for (const css of ['.modes', '.level-card', ...(options.ai ? ['.resume-card'] : [])]) {
        expect(overlap(quests, await boxOf(page, css)), `блок не закрывает ${css}`).toBe(false);
      }

      // «Начать партию» закреплена внизу: блок докручивается целиком, и кнопки наград нажимаются.
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await expect(start).toBeInViewport({ ratio: 1 });
      expect(overlap(await boxOf(page, '[data-testid=daily-quests]'), await boxOf(page, '.panel-foot')), 'блок не под подвалом').toBe(false);
      await shot(page, `${name}-390x844-bottom`);
      if (isReady(options)) {
        for (const id of ['win', 'friend'] as const) {
          await button(page, id).tap();
          await expect(button(page, id)).toHaveText('Получено');
        }
        await expect(balance(page)).toHaveText(String(START + 10));
      }
    });
  }
});

/** Кнопка целиком на экране, и под пальцем именно она. */
async function expectOnTop(button: Locator) {
  await expect(button).toBeInViewport({ ratio: 1 });
  expect(
    await button.evaluate((el) => {
      const { left, right, top, bottom } = el.getBoundingClientRect();
      return [top + 5, bottom - 5].every((y) => el.contains(document.elementFromPoint((left + right) / 2, y)));
    }),
    'кнопку ничего не накрывает',
  ).toBe(true);
}

/** Строка «Цели дня» там, где блок сворачивается (CHE-263). */
for (const [width, height] of [[320, 568], [390, 844], [768, 1024], [1024, 768]] as const) {
  test.describe(`строка целей ${width}×${height}`, () => {
    test.use({ viewport: { width, height }, hasTouch: true, isMobile: true });

    for (const ai of [undefined, MATE_IN_ONE]) {
      const variant = ai ? 'с «Продолжить»' : 'без «Продолжить»';
      const open = async (page: Page, context: BrowserContext, done?: Quest[]) => {
        await mockApi(page);
        await seed(context, { ai, done });
        await page.goto('/');
        await expect(page.getByTestId('resume-card')).toHaveCount(ai ? 1 : 0);
        const row = block(page).getByRole('button', { name: /^Цели дня/ });
        const toggle = async (expanded: boolean) => {
          await row.tap();
          await expect(row).toHaveAttribute('aria-expanded', String(expanded));
        };
        return { row, toggle, count: block(page).locator('.quests-count'), sum: page.getByTestId('quests-sum'), start: page.getByRole('button', { name: 'Начать партию' }) };
      };
      const snap = (page: Page, name: string) => shot(page, `row-${name}${ai ? '-resume' : ''}-${width}x${height}`);

      test(`прогресс 0/2 и сумма +5 за одну цель, ${variant}`, async ({ page, context }) => {
        const { row, toggle, count, sum, start } = await open(page, context);
        await expect(row).toHaveAccessibleName('Цели дня');
        await expect(row).toHaveAttribute('aria-expanded', 'false');
        await expect(count).toHaveText(/0\/2$/);
        await expect(count).toBeVisible();
        await expect(sum).toHaveCount(0);
        await toggle(true);
        await expectOnTop(start);
        await snap(page, 'todo');

        const other = await context.newPage(); // победа в соседней вкладке
        await other.goto('/');
        await other.evaluate(() => {
          const saved = JSON.parse(localStorage.getItem('chess.dailyQuests')!);
          saved.state.done = ['win'];
          localStorage.setItem('chess.dailyQuests', JSON.stringify(saved));
        });
        await other.close();
        await expect(row).toHaveAccessibleName('Цели дня, можно забрать 5 мозгов');
        await toggle(false);
        await expect(count).toHaveText(/1\/2$/);
        await expect(count).toBeVisible();
        await expect(sum).toHaveText('+5');
        await expect(sum).toBeVisible();
        await snap(page, 'one');
      });

      test(`«Забрать +10», потом остаток +5, без повтора после перезагрузки, ${variant}`, async ({ page, context }) => {
        const { row, toggle, count, sum, start } = await open(page, context, ['win', 'friend']);
        await expectOnTop(start); // с наградой строка открыта сразу
        await toggle(false);
        await expect(sum).toHaveText('Забрать +10');
        await expect(sum).toBeVisible();
        await expect(count).toBeHidden();
        expect((await boxOf(page, '.quests-head p')).height, 'таймер в одну строку').toBeLessThanOrEqual(20);
        const [head, pill] = [await boxOf(page, '.quests-head'), await boxOf(page, '.quests-sum')];
        expect(pill.height, 'подпись в одну строку').toBeLessThanOrEqual(30);
        expect(pill.x + pill.width).toBeLessThanOrEqual(head.x + head.width);
        expect(overlap(pill, await boxOf(page, '.quests-head h2'))).toBe(false);
        await snap(page, 'both');

        await toggle(true);
        await expect(sum).toHaveText('+10');
        await claim(page, 'win');
        await expect(balance(page)).toHaveText(String(START + 5));
        await expect(sum).toHaveText('+5');
        await page.reload();
        await expect(row).toHaveAttribute('aria-expanded', 'true');
        await toggle(false);
        await expect(sum).toHaveText('Забрать +5');
        await toggle(true);
        await claim(page, 'friend');
        await expect(sum).toHaveCount(0);
        await page.reload();
        await expect(row).toHaveAttribute('aria-expanded', 'false');
        await expect(count).toHaveText(/2\/2$/);
        await expect(balance(page)).toHaveText(String(START + 10));

        await toggle(true);
        await expectOnTop(start);
        await start.tap();
        if (ai) await expect(page.getByRole('alertdialog', { name: 'Начать новую партию?' })).toBeVisible();
        else await expect(page).toHaveURL(/\/ai$/);
      });
    }
  });
}

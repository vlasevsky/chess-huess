import { expect, test, type Locator, type Page } from '@playwright/test';
import { moveList, NO_WEBGL, play, resign, square } from './board2d';

/**
 * «Против ИИ» (/ai, CHE-32) — полная партия до итога. Ходы кликами по 2D-доске (Chromium без WebGL).
 * Движок настоящий (Stockfish в воркере), поэтому его ответы не угадываем:
 *  - мат: позиция до мата в 1 подкладывается в сохранение `chess.ai` (так экран переживает перезагрузку),
 *    последний ход и мат — через UI;
 *  - сдача: новая партия с экрана настройки, ходы с ответами ИИ, затем «Сдаться».
 */
test.use(NO_WEBGL);

const SHOTS = !!process.env.E2E_SHOTS;
const status = (page: Page) => page.locator('.play-status .s1');
const result = (page: Page) => page.getByRole('dialog', { name: 'Итог партии' });

test('ИИ: мат в один ход из сохранённой партии', async ({ page }) => {
  // 1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6?? — белые ставят мат Qxf7#.
  await page.addInitScript(() => {
    if (sessionStorage.getItem('seeded')) return;
    sessionStorage.setItem('seeded', '1');
    localStorage.setItem(
      'chess.ai',
      JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ['e2e4', 'e7e5', 'f1c4', 'b8c6', 'd1h5', 'g8f6'] }),
    );
  });
  await page.goto('/ai');
  await expect(page.getByTestId('plate-ai')).toContainText('Ученик');
  await expect(status(page)).toHaveText('Ваш ход');
  await expect(moveList(page)).toContainText('♘f6');
  await expect(square(page, 'h5')).toHaveAccessibleName('h5, белый ферзь');

  await play(page, 'h5f7');
  await expect(result(page)).toContainText('Победа!');
  await expect(result(page)).toContainText('Мат');
  await expect(status(page)).toHaveText('Партия окончена');
  await expect(moveList(page)).toContainText('♕xf7#');
  await expect(square(page, 'e8')).toHaveClass(/check/);
  // Доска больше не принимает ходы, сохранение стёрто.
  await expect(square(page, 'a2')).toBeDisabled();
  expect(await page.evaluate(() => localStorage.getItem('chess.ai'))).toBeNull();
  if (SHOTS) await page.screenshot({ path: 'screenshots/ai-mate.png' });

  // «Реванш» — новая партия с противоположным цветом (CHE-76).
  await result(page).getByRole('button', { name: 'Реванш' }).click();
  await expect(result(page)).toHaveCount(0);
  await expect(square(page, 'e7')).toHaveAccessibleName('e7, чёрная пешка');
  await expect(status(page)).toHaveText('Ваш ход', { timeout: 20_000 });
});

test('ИИ: партия белыми с ответами движка, перезагрузка и сдача', async ({ page }) => {
  await page.goto('/ai');
  const form = page.getByRole('form', { name: 'Против ИИ' });
  await pickLevel(form, 'Ученик');
  await form.getByText('Белые', { exact: true }).click();
  await form.getByRole('button', { name: 'Начать партию' }).click();

  await expect(status(page)).toHaveText('Ваш ход');
  await play(page, 'e2e4');
  // ИИ думает не меньше 500 мс, затем отвечает.
  await expect(moveList(page).locator('li')).toHaveCount(1);
  await expect(moveList(page).locator('li').first().locator('.m').nth(1)).not.toBeEmpty({ timeout: 20_000 });
  await expect(status(page)).toHaveText('Ваш ход');

  // После любого первого хода чёрных d2-d4 легален.
  await play(page, 'd2d4');
  await expect(moveList(page).locator('li').nth(1).locator('.m').nth(1)).not.toBeEmpty({ timeout: 20_000 });
  await expect(status(page)).toHaveText('Ваш ход');
  const moves = await moveList(page).locator('li').allTextContents();

  // Перезагрузка: партия восстанавливается из localStorage.
  await page.reload();
  await expect(moveList(page).locator('li')).toHaveText(moves);
  await expect(status(page)).toHaveText('Ваш ход');

  await resign(page);
  await expect(result(page)).toContainText('Поражение');
  await expect(result(page)).toContainText('Вы сдались');
  await expect(status(page)).toHaveText('Партия окончена');

  // «Изменить» — назад к настройке (CHE-85).
  await result(page).getByRole('button', { name: 'Изменить' }).click();
  await expect(form).toBeVisible();
});

test('ИИ: за чёрных движок ходит первым, доска развёрнута', async ({ page }) => {
  await page.goto('/ai');
  const form = page.getByRole('form', { name: 'Против ИИ' });
  await pickLevel(form, 'Ученик');
  await form.getByText('Чёрные', { exact: true }).click();
  await form.getByRole('button', { name: 'Начать партию' }).click();

  // Чёрные внизу: первая клетка в верхнем левом углу — h1.
  await expect(page.locator('[data-square]').first()).toHaveAttribute('data-square', 'h1');
  await expect(moveList(page).locator('li').first().locator('.m').first()).not.toBeEmpty({ timeout: 20_000 });
  await expect(status(page)).toHaveText('Ваш ход');
  // e7-e6 легален после любого первого хода белых.
  await play(page, 'e7e6');
  await expect(moveList(page).locator('li').first().locator('.m').nth(1)).toHaveText('e6');
  await expect(moveList(page).locator('li').nth(1).locator('.m').first()).not.toBeEmpty({ timeout: 20_000 });

  await resign(page);
  await expect(result(page)).toContainText('Поражение');
});

/**
 * Предходы (CHE-62) против «Архимага». Включаются через `chess.settings` (persist zustand, версия 2).
 * Окно «ИИ думает…» не короче MIN_THINK_MS = 500 мс, но на быстрой машине этого мало для
 * перетаскивания и проверок. Поэтому ответ движка (`bestmove` из воркера Stockfish) придерживается
 * на ENGINE_DELAY_MS — сам ход по-прежнему выбирает настоящий движок.
 */
const ENGINE_DELAY_MS = 1500;

async function withPremovesAndSlowEngine(page: Page) {
  await page.addInitScript((delayMs) => {
    localStorage.setItem(
      'chess.settings',
      JSON.stringify({ state: { showMoves: true, autoQueen: false, premoves: true }, version: 2 }),
    );
    const Native = window.Worker;
    class SlowWorker extends Native {
      set onmessage(fn: ((ev: MessageEvent) => void) | null) {
        super.onmessage = fn
          ? (ev: MessageEvent) => {
              if (typeof ev.data === 'string' && /^bestmove/m.test(ev.data)) setTimeout(() => fn(ev), delayMs);
              else fn(ev);
            }
          : null;
      }
      get onmessage() {
        return super.onmessage;
      }
    }
    window.Worker = SlowWorker;
  }, ENGINE_DELAY_MS);
}

/** Уровень ИИ в карусели (CHE-86, #120): радио скрыты визуально, точки уровней подписаны именами. */
async function pickLevel(form: Locator, name: string) {
  const radio = form.getByRole('radio', { name, exact: true });
  await radio.check({ force: true });
  await expect(form.locator('.level-title')).toHaveText(name);
}

async function startArchmage(page: Page) {
  await page.goto('/ai');
  const form = page.getByRole('form', { name: 'Против ИИ' });
  await pickLevel(form, 'Архимаг');
  await form.getByText('Белые', { exact: true }).click();
  await form.getByRole('button', { name: 'Начать партию' }).click();
  await expect(page.getByTestId('plate-ai')).toContainText('Архимаг');
  await expect(status(page)).toHaveText('Ваш ход');
}

/** Перетаскивание мышью с клетки на клетку. */
async function drag(page: Page, from: string, to: string) {
  const a = (await square(page, from).boundingBox())!;
  const b = (await square(page, to).boundingBox())!;
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 8 });
  await expect(page.locator('.cb-piece.dragging')).toHaveCount(1);
  await page.mouse.up();
}

const premoveSquares = (page: Page) => page.locator('[data-square].premove');
const whiteMove = (page: Page, n: number) => moveList(page).locator('li').nth(n).locator('.m').first();
const blackMove = (page: Page, n: number) => moveList(page).locator('li').nth(n).locator('.m').nth(1);

/** Предход g1→f3 стоит: клетки подсвечены, конь ещё на g1. */
async function expectKnightPremove(page: Page) {
  await expect(premoveSquares(page)).toHaveCount(2);
  await expect(square(page, 'g1')).toHaveAttribute('data-premove', 'from');
  await expect(square(page, 'f3')).toHaveAttribute('data-premove', 'to');
  await expect(square(page, 'g1')).toHaveAccessibleName('g1, белый конь');
  await expect(status(page)).toHaveText('ИИ думает…');
}

/** После ответа ИИ предход Nf3 сыгран сразу, без «Ваш ход» в промежутке; ИИ снова думает. */
async function expectNf3Played(page: Page) {
  await expect(blackMove(page, 0)).not.toBeEmpty({ timeout: 20_000 });
  // Следующий ответ ИИ не раньше чем через MIN_THINK_MS + ENGINE_DELAY_MS, Nf3 должен успеть сильно раньше.
  await expect(whiteMove(page, 1)).toHaveText('♘f3', { timeout: 1_000 });
  await expect(square(page, 'f3')).toHaveAccessibleName('f3, белый конь');
  await expect(premoveSquares(page)).toHaveCount(0);
  await expect(status(page)).toHaveText('ИИ думает…');
}

function collectErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return errors;
}

test('ИИ: предход кликами исполняется сразу, нелегальный сбрасывается', async ({ page }) => {
  const errors = collectErrors(page);
  await withPremovesAndSlowEngine(page);
  await startArchmage(page);

  await play(page, 'e2e4');
  await expect(status(page)).toHaveText('ИИ думает…');
  await square(page, 'g1').click();
  await expect(square(page, 'g1')).toHaveAttribute('aria-pressed', 'true');
  await square(page, 'f3').click();
  await expectKnightPremove(page);
  await expectNf3Played(page);

  // Пешка «бьёт» на пустую b3: по геометрии цель есть, но после любого ответа чёрных ход нелегален.
  await square(page, 'a2').click();
  await square(page, 'b3').click();
  await expect(square(page, 'a2')).toHaveAttribute('data-premove', 'from');
  await expect(square(page, 'b3')).toHaveAttribute('data-premove', 'to');
  await expect(blackMove(page, 1)).not.toBeEmpty({ timeout: 20_000 });
  await expect(status(page)).toHaveText('Ваш ход');
  await expect(premoveSquares(page)).toHaveCount(0);
  await expect(moveList(page).locator('li')).toHaveCount(2);
  await expect(square(page, 'a2')).toHaveAccessibleName('a2, белая пешка');
  await expect(page.locator('.notice[role="alert"]')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('ИИ: предход перетаскиванием, ПКМ снимает предход', async ({ page }) => {
  const errors = collectErrors(page);
  await withPremovesAndSlowEngine(page);
  await startArchmage(page);

  await play(page, 'e2e4');
  await expect(status(page)).toHaveText('ИИ думает…');
  await drag(page, 'g1', 'f3');
  // Брошенный конь не садится на f3, а остаётся на g1 до исполнения.
  await expectKnightPremove(page);
  await expectNf3Played(page);

  // Предход b1→c3 кликами, затем ПКМ по доске — предход снят и не исполняется.
  await square(page, 'b1').click();
  await square(page, 'c3').click();
  await expect(premoveSquares(page)).toHaveCount(2);
  await square(page, 'd4').click({ button: 'right' });
  await expect(premoveSquares(page)).toHaveCount(0);
  await expect(status(page)).toHaveText('ИИ думает…');
  await expect(blackMove(page, 1)).not.toBeEmpty({ timeout: 20_000 });
  await expect(status(page)).toHaveText('Ваш ход');
  await expect(moveList(page).locator('li')).toHaveCount(2);
  await expect(square(page, 'b1')).toHaveAccessibleName('b1, белый конь');
  expect(errors).toEqual([]);
});

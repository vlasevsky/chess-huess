import { expect, test, type Browser, type Page } from '@playwright/test';
import { GAME_ID, mockApi, type GameKind } from './mockApi';

/**
 * Маленькие экраны (CHE-268): крестик и нижние кнопки доступны, последний элемент докручивается, прокрутка одна.
 * Раскладка описана в docs/design/responsive.md. `inset` — вырез и полоска iPhone: в Chromium их задаём сами.
 */
const SIZES = [
  { width: 320, height: 460 },
  { width: 320, height: 568 },
  { width: 360, height: 560 },
  { width: 375, height: 553 },
];
const INSETS = [{ top: 0, bottom: 0 }, { top: 47, bottom: 34 }];

interface Options {
  kind?: GameKind;
  streakDay?: number;
  ai?: string[];
}

async function open(browser: Browser, baseURL: string | undefined, viewport: { width: number; height: number }, url: string, { kind, streakDay, ai }: Options = {}, inset = INSETS[0]!) {
  const context = await browser.newContext({ baseURL, viewport, hasTouch: true, isMobile: true, reducedMotion: 'reduce' });
  const page = await context.newPage();
  await mockApi(page, { kind, account: false });
  await page.addInitScript(({ top, bottom }) => {
    const css = `nextjs-portal{display:none} :root{--safe-t:${top}px!important;--safe-b:${bottom}px!important}`;
    addEventListener('DOMContentLoaded', () => document.head.append(Object.assign(document.createElement('style'), { textContent: css })));
  }, inset);
  if (streakDay) {
    const save = JSON.stringify({ state: { streakDay, lastClaimDate: null }, version: 1 });
    await page.addInitScript((value) => localStorage.setItem('chess.dailyBonus', value), save);
  }
  if (ai) {
    const save = JSON.stringify({ v: 1, level: 1, colorChoice: 'w', me: 'w', moves: ai });
    await page.addInitScript((value) => localStorage.setItem('chess.ai', value), save);
  }
  await page.goto(url);
  return page;
}

/** Элементы целиком между вырезом и полоской, и по ним попадает палец: в центре ничего не лежит сверху. */
async function expectReachable(page: Page, height: number, inset: { top: number; bottom: number }, selectors: string[]) {
  for (const css of selectors) {
    await expect
      .poll(
        () =>
          page.locator(css).first().evaluate(
            (el, [top, bottom]) => {
              const b = el.getBoundingClientRect();
              const hit = document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2);
              if (b.top < top! - 0.6 || b.bottom > bottom! + 0.6 || b.left < -0.6 || b.right > innerWidth + 0.6) return `за краем: ${b.top}…${b.bottom}`;
              return hit && (el === hit || el.contains(hit)) ? 'ok' : `закрыт: ${hit?.className}`;
            },
            [inset.top, height - inset.bottom],
          ),
        { message: css },
      )
      .toBe('ok');
  }
}

/** Прокручивается не больше одного блока, и это `scroller`; страница под окном стоит. */
async function expectOneScroll(page: Page, scroller: string) {
  const scrollers = await page.evaluate(() =>
    [...document.querySelectorAll('.scrim, .scrim *')]
      .filter((el) => /auto|scroll/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight + 1)
      .map((el) => el.className),
  );
  expect(scrollers.filter((name) => !name.includes(scroller))).toEqual([]);
  expect(await page.evaluate(() => getComputedStyle(document.body).overflowY), 'страница под окном не прокручивается').toBe('hidden');
}

/** Последний элемент докручивается целиком и не заходит под нижнюю панель. */
async function expectLastAbove(page: Page, scroller: string, last: string, foot?: string) {
  await page.locator(scroller).evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const box = (css: string) => page.locator(css).last().evaluate((el) => el.getBoundingClientRect().toJSON() as DOMRect);
  const edge = foot ? (await box(foot)).top : (await box(scroller)).bottom;
  expect((await box(last)).bottom).toBeLessThanOrEqual(edge + 0.6);
}

for (const size of SIZES) {
  for (const inset of INSETS) {
    const { width, height } = size;
    const name = `${width}×${height}${inset.top ? ', вырез iPhone' : ''}`;

    test(`бонус (${name})`, async ({ browser, baseURL }) => {
      for (const streakDay of [1, 7]) {
        const page = await open(browser, baseURL, size, '/', { streakDay }, inset);
        await page.getByTestId('hud-daily-btn').tap();
        const controls = ['.daily-modal .meta-close', '.daily-cta', '.daily-modal .meta-timer'];
        await expectReachable(page, height, inset, controls);
        await expectOneScroll(page, 'daily-grid');
        await expect(page.locator('.daily-card.today'), 'сегодняшний день виден сразу').toBeInViewport({ ratio: 0.9 });
        // «СЕГОДНЯ!» не закрывает награду.
        if (streakDay === 1) {
          const [badge, value] = await Promise.all(['.daily-badge-today', '.today .daily-card-val'].map((css) => page.locator(css).boundingBox()));
          expect(badge!.y + badge!.height).toBeLessThanOrEqual(value!.y + 1.5);
        }
        await expectLastAbove(page, '.daily-grid', '.daily-card', '.daily-cta');
        await expectReachable(page, height, inset, controls);
        if (streakDay === 7) {
          // После награды окно остаётся и показывает монстра: места ещё меньше.
          await page.locator('.daily-cta').tap();
          await expect(page.locator('.daily-modal .album-new')).toBeVisible();
          await expectReachable(page, height, inset, [...controls, '.daily-modal .album-new']);
          await expectOneScroll(page, 'daily-grid');
          await expectLastAbove(page, '.daily-grid', '.daily-card', '.daily-cta');
        }
        await page.locator('.daily-modal .meta-close').tap();
        await expect(page.getByRole('dialog')).toHaveCount(0);
        await page.context().close();
      }
    });

    test(`уровень ИИ (${name})`, async ({ browser, baseURL }) => {
      for (const url of ['/', '/ai']) {
        const page = await open(browser, baseURL, size, url, {}, inset);
        await page.locator('.level-card').evaluate((el) => el.scrollIntoView({ block: 'center' }));
        const heights = new Set<number>();
        for (let level = 1; level <= 5; level++) {
          const card = await page.locator('.level-card').evaluate((el) => {
            const out = el.getBoundingClientRect();
            const spill = [...el.querySelectorAll('.level-title, .level-desc, .level-dots, .level-step')].filter((part) => {
              const b = part.getBoundingClientRect();
              return b.top < out.top + 1 || b.bottom > out.bottom - 1 || b.left < out.left || b.right > out.right || part.scrollWidth > part.clientWidth + 1;
            });
            return { height: out.height, spill: spill.map((part) => part.className) };
          });
          expect(card.spill, `уровень ${level}`).toEqual([]);
          heights.add(card.height);
          await expectReachable(page, height, inset, ['.level-title', '.level-desc', '.panel-foot .btn.primary']);
          if (level < 5) await page.getByRole('button', { name: 'Следующий уровень' }).tap();
        }
        expect(heights.size, 'карточка не прыгает').toBe(1);
        // Конец страницы — выше закреплённой кнопки.
        await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
        const last = url === '/' ? '.panel-notes' : '.panel-body';
        const [end, foot] = await Promise.all([last, '.panel-foot'].map((css) => page.locator(css).first().boundingBox()));
        expect(end!.y + end!.height).toBeLessThanOrEqual(foot!.y + 0.6);
        await page.context().close();
      }
    });

    test(`магазин и настройки (${name})`, async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, size, '/', {}, inset);
      await page.getByTestId('brain-counter').tap();
      await expectReachable(page, height, inset, ['.shop-modal .x']);
      await expectOneScroll(page, 'modal-body');
      await expectLastAbove(page, '.shop-modal .modal-body', '.shop-buy');
      // Кнопка не выезжает за карточку монстра.
      const [card, buy] = await Promise.all(['.shop-pack.monster', '.shop-pack.monster .shop-buy'].map((css) => page.locator(css).boundingBox()));
      expect(buy!.x + buy!.width).toBeLessThanOrEqual(card!.x + card!.width - 6);
      // Подтверждение покупки: крестик и обе кнопки на месте, крестик возвращает в магазин.
      await page.locator('.shop-buy').tap();
      await expectReachable(page, height, inset, ['.shop-modal.confirming .x']);
      await expectLastAbove(page, '.shop-modal.confirming .modal-body', '.shop-confirm-acts');
      await page.locator('.shop-modal.confirming .x').tap();
      await page.locator('.shop-modal .x').tap();

      await page.locator('.guest').tap();
      const controls = ['.profile-modal .x', '.profile-modal .modal-foot .btn', '.profile-modal .modal-foot .btn.primary'];
      await expectReachable(page, height, inset, controls);
      await expectOneScroll(page, 'modal-body');
      await expectLastAbove(page, '.profile-modal .modal-body', '.toggle', '.profile-modal .modal-foot');
      await expectReachable(page, height, inset, controls);
      await page.context().close();
    });

    test(`итог (${name})`, async ({ browser, baseURL }) => {
      const page = await open(browser, baseURL, size, `/play/${GAME_ID}`, { kind: 'finished' }, inset);
      await page.getByRole('button', { name: 'Итоги и разбор' }).tap();
      await expectReachable(page, height, inset, ['.ph-end .ph-head-btn', '.ph-end .btn.primary']);
      // Без выреза видны все кнопки; с вырезом последнюю можно докрутить.
      if (!inset.top) expect(await page.locator('.ph-end').evaluate((el) => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(0);
      await page.locator('.ph-end').evaluate((el) => el.scrollTo(0, el.scrollHeight));
      for (const button of await page.locator('.ph-end .acts .btn').all()) {
        const b = (await button.boundingBox())!;
        expect(b.y + b.height).toBeLessThanOrEqual(height - inset.bottom + 0.6);
      }
      await page.context().close();
    });
  }
}

test('обычные телефоны: доска во всю ширину', async ({ browser, baseURL }) => {
  for (const height of [664, 844]) {
    for (const [url, options] of [['/ai', { ai: ['e2e4', 'e7e5'] }], [`/play/${GAME_ID}`, { kind: 'active' }]] as [string, Options][]) {
      const page = await open(browser, baseURL, { width: 390, height }, url, options);
      await expect(page.locator('.ph-bar')).toBeVisible();
      const board = (await page.locator('.cb').boundingBox())!;
      expect([board.width, board.height]).toEqual([390, 390]);
      await page.context().close();
    }
  }
});

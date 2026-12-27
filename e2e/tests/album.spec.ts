import { expect, test, type Page } from '@playwright/test';
import { mockApi } from './mockApi';

/** Альбом (CHE-296): ближайшая награда на каждом числе монстров, текст внутри карточки на четырёх размерах. Сервер не нужен. */
const SIZES = [[320, 568], [390, 844], [768, 1024], [1440, 900]] as const;
/** Сначала монстры с условием, потом секретные: на малых числах видны все виды карточек. */
const ORDER = [1, 4, 2, 5, 10, 6, 3, 7, 9, 18, 8, 11, 12, 13, 14, 15, 16, 17, 19, 20];
const NEXT: Record<number, string> = {
  4: 'До награды 1 монстр: +50 мозгов',
  5: 'До награды 5 монстров: доска «Наклейки»',
  9: 'До награды 1 монстр: доска «Наклейки»',
  10: 'До награды 5 монстров: фон «Альбом»',
  14: 'До награды 1 монстр: фон «Альбом»',
  15: 'До награды 5 монстров: фигуры «Монстры альбома» и значок «Полный альбом»',
  19: 'До награды 1 монстр: фигуры «Монстры альбома» и значок «Полный альбом»',
  20: 'Все награды альбома получены',
};

/** Подписи, которые шире своей карточки или окна. */
const overflowing = (page: Page) =>
  page.evaluate(() => {
    const text = (el: Element) => {
      const range = document.createRange();
      range.selectNodeContents(el);
      return range.getBoundingClientRect();
    };
    const out = (selector: string, box: string) =>
      [...document.querySelectorAll(selector)].filter((el) => {
        const inner = text(el);
        const outer = el.closest(box)!.getBoundingClientRect();
        return inner.left < outer.left - 0.5 || inner.right > outer.right + 0.5;
      });
    return [...out('.album-card :is(b, em, .album-how, .album-state)', '.album-card'), ...out('.album-next, .album-hint, .album-mark :is(b, em)', '.album-modal')].map((el) => el.textContent);
  });

for (const [width, height] of SIZES) {
  test(`альбом ${width}×${height}: ближайшая награда и подписи карточек`, async ({ browser, baseURL }) => {
    test.setTimeout(180_000); // 16 загрузок главной: на раннере CI при 1440 px это ровно минута
    for (const [count, text] of Object.entries(NEXT)) {
      const context = await browser.newContext({ baseURL, viewport: { width, height }, hasTouch: width < 1000, isMobile: width < 1000, reducedMotion: 'reduce' });
      const page = await context.newPage();
      await mockApi(page, { account: false });
      await page.addInitScript(
        ([owned]) => {
          if (localStorage.getItem('chess.album')) return;
          const save = (key: string, state: unknown, version: number) => localStorage.setItem(key, JSON.stringify({ state, version }));
          save('chess.album', { owned, unseen: false }, 1);
          save('chess.brains.v1', { balance: 100 }, 0);
          save('chess.profile', { displayName: 'Игрок #296', avatar: 4 }, 1);
        },
        [ORDER.slice(0, Number(count))] as const,
      );
      await page.goto('/');
      // Награды выданы при входе: закрываем их окна, после перезагрузки новых нет, мозги начислены один раз.
      const reward = page.getByTestId('album-reward');
      for (let i = 0; i < Math.floor(Number(count) / 5); i++) {
        if (i > 0) await page.waitForTimeout(600); // та же кнопка: сразу второе нажатие — двойной щелчок (CHE-265)
        await reward.getByRole('button', { name: 'Забрать' }).click();
      }
      await expect(reward).toHaveCount(0);
      await page.reload();
      await page.getByTestId('hud-album-btn').click();
      await expect(page.getByTestId('album-next')).toHaveText(text);
      await expect(reward).toHaveCount(0);
      const balance = await page.evaluate(() => JSON.parse(localStorage.getItem('chess.brains.v1')!).state.balance);
      expect(balance).toBe(Number(count) >= 5 ? 150 : 100);
      await expect(page.getByTestId('album-4')).toContainText('Ваш аватар');
      await expect(page.getByTestId('album-1')).toContainText('Открыт');
      if (count !== '20') await expect(page.getByTestId('album-20')).toContainText('???Секретный');
      expect(await overflowing(page), `${count} открытых`).toEqual([]);
      await context.close();
    }
  });
}

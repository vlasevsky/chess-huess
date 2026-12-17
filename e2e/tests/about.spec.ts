import { expect, test } from '@playwright/test';

// CHE-53: страница «О проекте» и лицензия Stockfish (GPLv3, см. CHE-47).
test('ссылка «О проекте» ведёт на /about с исходниками и лицензией Stockfish', async ({ page, request }) => {
  await page.goto('/');
  // Ищем по доступному имени, а не по разметке шапки — она может меняться.
  await page.getByRole('link', { name: 'О проекте', exact: true }).click();
  await expect(page).toHaveURL(/\/about$/);
  await expect(page.getByRole('heading', { name: 'О проекте' })).toBeVisible();

  const engine = page.getByRole('region', { name: /Stockfish/ });
  await expect(engine.getByRole('link', { name: /^Исходники Stockfish/ })).toHaveAttribute(
    'href',
    /^https:\/\/github\.com\/official-stockfish\/Stockfish\//,
  );
  await expect(engine.getByRole('link', { name: /^Исходники сборки для браузера/ })).toHaveAttribute(
    'href',
    /^https:\/\/github\.com\/nmrugg\/stockfish\.js\//,
  );

  const copying = engine.getByRole('link', { name: /Текст лицензии/ });
  await expect(copying).toHaveAttribute('href', '/engine/COPYING.txt');

  // Сам текст лицензии раздаётся рядом с движком.
  const res = await request.get('/engine/COPYING.txt');
  expect(res.status()).toBe(200);
  expect(await res.text()).toContain('GNU GENERAL PUBLIC LICENSE');
});

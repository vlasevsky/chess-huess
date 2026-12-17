// Скриншоты экранов для PR: «глаза» агента.
// Использование: BASE_URL=http://localhost:3000 pnpm shots -- / /play
// Результат: e2e/screenshots/<route>.png (1440×900, deviceScaleFactor 2).
// VIEWPORT=1280x720 — другой размер окна, к имени файла добавляется «-1280x720».
import { chromium } from '@playwright/test';
import { mkdir } from 'node:fs/promises';

const base = process.env.BASE_URL ?? 'http://localhost:3000';
const routes = process.argv.slice(2).filter((a) => a !== '--');
if (routes.length === 0) routes.push('/');
const wait = Number(process.env.SHOT_WAIT_MS ?? 3000);
const [width, height] = (process.env.VIEWPORT ?? '1440x900').split('x').map(Number);
const suffix = process.env.VIEWPORT ? `-${width}x${height}` : '';

await mkdir('screenshots', { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM_PATH || undefined });
const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
for (const route of routes) {
  await page.goto(new URL(route, base).toString(), { waitUntil: 'networkidle' });
  await page.waitForTimeout(wait); // дать доске и шрифтам отрисоваться
  const name = (route === '/' ? 'home' : route.replace(/^\/|\/$/g, '').replace(/[^\w-]+/g, '_')) + suffix;
  await page.screenshot({ path: `screenshots/${name}.png` });
  console.log(`screenshots/${name}.png`);
}
await browser.close();

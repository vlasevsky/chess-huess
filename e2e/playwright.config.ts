import { defineConfig, devices } from '@playwright/test';

const baseURL = process.env.BASE_URL ?? 'http://localhost:3000';

export default defineConfig({
  testDir: './tests',
  timeout: 60_000,
  // В CI: без .only, один ретрай против флаков SwiftShader, отчёт GitHub + HTML-артефакт.
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['list'], ['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL,
    viewport: { width: 1440, height: 900 },
    launchOptions: {
      // WebGL в headless без видеокарты. Без --use-angle=swiftshader: с ним через SwiftShader рисуется вся страница,
      // а не только WebGL, и время кадра растёт с размером окна (таймаут album.spec.ts на 768×1024 и 1440×900, CHE-269).
      args: ['--enable-unsafe-swiftshader'],
      executablePath: process.env.PW_CHROMIUM_PATH || undefined,
    },
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } } }],
  webServer: process.env.BASE_URL
    ? undefined
    : {
        // В CI гоняем прод-сборку (`pnpm build` перед e2e): быстрее и ближе к Vercel, чем dev.
        command: process.env.CI ? 'pnpm --filter @chess/web start' : 'pnpm --filter @chess/web dev',
        url: baseURL,
        reuseExistingServer: true,
        timeout: 120_000,
      },
});

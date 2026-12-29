import { join } from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // Только для Docker-образа (apps/web/Dockerfile): Vercel и `next start` собираются как раньше.
  ...(process.env.NEXT_OUTPUT === 'standalone' && {
    output: 'standalone' as const,
    outputFileTracingRoot: join(import.meta.dirname, '../..'),
  }),
  // Превью ссылок (CHE-241): Next отдаёт мета-теги в <head> только роботам из своего списка, остальным — позже, в <body>,
  // где их не ищут. Отдаём в <head> всем.
  htmlLimitedBots: /.*/,
  transpilePackages: ['@chess/contract', '@chess/chess-core'],
  // Правила агентов живут в корневом AGENTS.md, не даём next dev генерировать свои.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async redirects() {
    return [
      { source: '/history', destination: '/profile', permanent: false },
      // Режима «вдвоём на одном экране» больше нет (CHE-222).
      { source: '/local', destination: '/', permanent: false },
    ];
  },
  async headers() {
    return [
      {
        source: '/assets/:path*',
        headers: [{ key: 'Cache-Control', value: 'public, max-age=31536000, immutable' }],
      },
    ];
  },
};

export default nextConfig;

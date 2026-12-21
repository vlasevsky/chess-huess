import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@chess/contract', '@chess/chess-core'],
  // Правила агентов живут в корневом AGENTS.md, не даём next dev генерировать свои.
  agentRules: false,
  experimental: { agentUpgrade: false },
  async redirects() {
    return [{ source: '/history', destination: '/profile', permanent: false }];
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

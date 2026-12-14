import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  transpilePackages: ['@chess/contract', '@chess/chess-core'],
  // Правила агентов живут в корневом AGENTS.md, не даём next dev генерировать свои.
  agentRules: false,
  experimental: { agentUpgrade: false },
};

export default nextConfig;

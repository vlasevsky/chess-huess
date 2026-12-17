import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const config = [
  ...nextVitals,
  ...nextTs,
  {
    // Арт темы — уже сжатые WebP и SVG фигур фиксированного размера: next/image им ничего не даёт,
    // а у фигур, которые двигаются transform-ом, лишняя обёртка только мешает.
    rules: { '@next/next/no-img-element': 'off' },
  },
  { ignores: ['.next/**', 'next-env.d.ts', 'node_modules/**', 'public/engine/**'] },
];

export default config;

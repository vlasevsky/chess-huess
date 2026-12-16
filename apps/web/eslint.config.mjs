import nextVitals from 'eslint-config-next/core-web-vitals';
import nextTs from 'eslint-config-next/typescript';

const config = [
  ...nextVitals,
  ...nextTs,
  {
    // 3D-сцена: three.js-объекты (материалы, буферы частиц) по задумке R3F
    // мутируются покадрово в useFrame, а не через React-состояние.
    files: ['src/components/scene/**/*.tsx'],
    rules: { 'react-hooks/immutability': 'off', 'react-hooks/purity': 'off' },
  },
  { ignores: ['.next/**', 'next-env.d.ts', 'node_modules/**', 'public/engine/**'] },
];

export default config;

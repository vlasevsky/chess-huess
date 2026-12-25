import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/font/google', () => ({ Rubik: () => ({ variable: '' }), Nunito: () => ({ variable: '' }) }));

import nextConfig from '../../next.config';
import { metadata as aboutMeta } from './about/page';
import { metadata as aiMeta } from './ai/page';
import { metadata as friendsMeta } from './friends/page';
import { metadata as rootMeta } from './layout';
import { metadata as notFoundMeta } from './not-found';
import { metadata as playMeta } from './play/page';
import { metadata as playerMeta } from './player/[id]/page';
import { metadata as privacyMeta } from './privacy/page';
import { metadata as accountMeta } from './profile/account/page';
import { metadata as profileMeta } from './profile/page';
import { metadata as tasksMeta } from './tasks/page';
import { metadata as termsMeta } from './terms/page';

const pub = (path: string) => join(import.meta.dirname, '../../public', path);
/** Размер PNG из заголовка IHDR. */
const pngSize = (file: string) => {
  const b = readFileSync(file);
  return [b.readUInt32BE(16), b.readUInt32BE(20)];
};

describe('Метаданные и иконки (CHE-114, CHE-241)', () => {
  it('главная и формат «страница · ChessBerry»', () => {
    expect(rootMeta.title).toEqual({ default: 'ChessBerry — Шахматы с друзьями', template: '%s · ChessBerry' });
    expect(aboutMeta.title).toBe('О проекте');
    expect(profileMeta.title).toBe('Профиль');
    expect(aiMeta.title).toBe('Против ИИ');
    expect(playMeta.title).toBe('Игра с другом');
  });

  it('все тексты страниц на русском: латиницей только названия', () => {
    const pages = {
      rootMeta, aboutMeta, aiMeta, friendsMeta, notFoundMeta, playMeta, playerMeta, privacyMeta, accountMeta, profileMeta, tasksMeta, termsMeta,
    };
    const manifest = JSON.parse(readFileSync(join(import.meta.dirname, 'manifest.json'), 'utf8')) as { description: string };
    const texts = Object.entries(pages).flatMap(([page, m]) => {
      const title = m.title && typeof m.title === 'object' && 'default' in m.title ? m.title.default : m.title;
      const images = [m.openGraph?.images ?? []].flat() as { alt?: string }[];
      return [title, m.description, m.openGraph?.title, m.openGraph?.description, m.twitter?.title, m.twitter?.description, ...images.map((i) => i.alt)]
        .filter((t) => t != null)
        .map((t) => [page, String(t)] as const);
    });
    for (const [page, text] of [...texts, ['manifest', manifest.description] as const]) {
      expect(text, page).toMatch(/[а-яё]/i);
      expect(text.replace(/ChessBerry|Stockfish/g, ''), page).not.toMatch(/[a-z]/i);
    }
    expect(rootMeta.openGraph).toMatchObject({ locale: 'ru_RU' });
  });

  it('старая ссылка /local ведёт на главную (CHE-222)', async () => {
    expect(await nextConfig.redirects?.()).toContainEqual({ source: '/local', destination: '/', permanent: false });
  });

  it('мета-теги отдаются в <head> любому роботу, а не только из списка Next', () => {
    for (const agent of ['TelegramBot (like TwitterBot)', 'WhatsApp/2.24', 'Mozilla/5.0 Chrome/140', 'curl/8'])
      expect(nextConfig.htmlLimitedBots?.test(agent), agent).toBe(true);
  });

  it('превью главной: заголовок, описание, картинка 1200×630', () => {
    const description =
      'Играйте с друзьями по ссылке или с одним из пяти монстров. После партии разбирайте ходы прямо в браузере. Это бесплатно.';
    expect(rootMeta.description).toBe(description);
    expect(rootMeta.openGraph).toMatchObject({
      title: 'ChessBerry — Шахматы с милыми монстрами',
      description,
      images: [{ url: '/assets/brand/og-v2.jpg', width: 1200, height: 630 }],
    });
    expect(existsSync(pub('assets/brand/og-v2.jpg'))).toBe(true);
    // Свой openGraph страницы заменяет общий целиком: картинку терять нельзя.
    expect(playerMeta.openGraph).toMatchObject({ images: [{ url: '/assets/brand/og-v2.jpg' }] });
  });

  it('manifest: название и иконки, у файлов заявленные размеры', () => {
    const manifest = JSON.parse(readFileSync(join(import.meta.dirname, 'manifest.json'), 'utf8')) as {
      name: string;
      description: string;
      icons: { src: string; sizes: string }[];
    };
    expect(manifest.name).toBe('ChessBerry');
    expect(manifest.description).toBe(rootMeta.description);
    expect(manifest.icons.map((i) => i.sizes)).toEqual(['192x192', '512x512', '512x512']);
    for (const i of manifest.icons) expect(pngSize(pub(i.src)).join('x')).toBe(i.sizes);
    expect(pngSize(join(import.meta.dirname, 'apple-icon.png'))).toEqual([180, 180]);
  });

  it('favicon.ico: 16, 32 и 48 px', () => {
    const b = readFileSync(join(import.meta.dirname, 'favicon.ico'));
    const sizes = Array.from({ length: b.readUInt16LE(4) }, (_, i) => b[6 + i * 16]);
    expect(sizes).toEqual([16, 32, 48]);
  });
});

import type { Metadata } from 'next';

/** Название и тексты бренда (CHE-241): шапка, <title>, превью ссылок, карточка итогов. */
export const SITE_NAME = 'ChessBerry';
export const SITE_SLOGAN = 'Шахматы с другом по ссылке и против ИИ — прямо в браузере, без регистрации.';
/** Адрес в тексте к карточке итогов. */
export const SITE_DOMAIN = 'chessberry.app';
/** Контакт для вопросов о данных и условиях (/privacy, /terms). Выбран Борисом для публикации. */
export const CONTACT_EMAIL = 'vlasevskyboris@gmail.com';

/** Простая ягода с конём — в шапке; детальная, с короной, — на экране загрузки и в превью ссылок. */
export const BRAND_MARK = '/assets/brand/mark-v1.webp';
export const BRAND_LOGO = '/assets/brand/logo-v1.webp';

/** Заголовок вкладки: «страница · ChessBerry». */
export const pageTitle = (page: string): string => `${page} · ${SITE_NAME}`;
export const HOME_TITLE = `${SITE_NAME} — Шахматы с друзьями`;
/** Превью главной и описание сайта: мета-теги, manifest.json. */
export const SITE_DESCRIPTION =
  'Играйте с друзьями по ссылке или с одним из пяти монстров. После партии разбирайте ходы прямо в браузере. Это бесплатно.';

const OG_IMAGE = {
  url: '/assets/brand/og-v2.jpg',
  width: 1200,
  height: 630,
  alt: `${SITE_NAME} — шахматы с милыми монстрами`,
};

/** Превью ссылки в мессенджерах. `openGraph` страницы заменяет общий целиком, поэтому собираем его здесь. */
export function linkPreview(title: string, description: string): Pick<Metadata, 'openGraph' | 'twitter'> {
  const images = [OG_IMAGE];
  return {
    openGraph: { siteName: SITE_NAME, title, description, type: 'website', locale: 'ru_RU', images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

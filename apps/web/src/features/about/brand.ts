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
export const HOME_TITLE = `${SITE_NAME} — Cute Chess with Friends`;

const OG_IMAGE = {
  url: '/assets/brand/og-v1.jpg',
  width: 1200,
  height: 630,
  alt: `${SITE_NAME} — chess with cute monsters`,
};

/** Превью ссылки в мессенджерах. `openGraph` страницы заменяет общий целиком, поэтому собираем его здесь. */
export function linkPreview(title: string, description: string, lang: 'en' | 'ru' = 'en'): Pick<Metadata, 'openGraph' | 'twitter'> {
  const ru = lang === 'ru';
  const images = [ru ? { ...OG_IMAGE, alt: `${SITE_NAME} — шахматы с милыми монстрами` } : OG_IMAGE];
  return {
    openGraph: { siteName: SITE_NAME, title, description, type: 'website', locale: ru ? 'ru_RU' : 'en_US', images },
    twitter: { card: 'summary_large_image', title, description, images },
  };
}

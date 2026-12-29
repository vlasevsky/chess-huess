import type { Metadata, Viewport } from 'next';
import { Nunito, Rubik } from 'next/font/google';
import type { ReactNode } from 'react';
import { FriendsHost } from '@/components/friends/FriendsHost';
import { HOME_TITLE, linkPreview, pageTitle, SITE_DESCRIPTION, SITE_NAME } from '@/features/about/brand';
import './globals.css';
import '../styles/responsive.css';
import '../styles/phone.css';
import '../styles/home.css';

// Округлые живые шрифты с кириллицей (как на референсе).
const display = Rubik({
  subsets: ['latin', 'cyrillic'],
  weight: ['600', '700', '800'],
  variable: '--font-alegreya-sc',
  display: 'swap',
});
const ui = Nunito({
  subsets: ['latin', 'cyrillic'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-alegreya-sans',
  display: 'swap',
});

/** Адрес сайта для картинок в превью ссылок. На Vercel не задан: там его подставляет сам Next. */
const SITE_URL = process.env.NEXT_PUBLIC_SITE_URL;

export const metadata: Metadata = {
  ...(SITE_URL && { metadataBase: new URL(SITE_URL) }),
  title: { default: HOME_TITLE, template: pageTitle('%s') },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  ...linkPreview(`${SITE_NAME} — Шахматы с милыми монстрами`, SITE_DESCRIPTION),
};

/** Рисуем и под вырезом телефона: отступы от него — `--safe-*` в responsive.css. */
export const viewport: Viewport = { viewportFit: 'cover', themeColor: '#eef6fb' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className={`${display.variable} ${ui.variable}`}>
      <body>
        {children}
        <FriendsHost />
      </body>
    </html>
  );
}

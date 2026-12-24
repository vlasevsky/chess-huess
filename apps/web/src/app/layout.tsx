import type { Metadata, Viewport } from 'next';
import { Nunito, Rubik } from 'next/font/google';
import type { ReactNode } from 'react';
import { FriendsHost } from '@/components/friends/FriendsHost';
import { HOME_TITLE, linkPreview, pageTitle, SITE_NAME } from '@/features/about/brand';
import './globals.css';
import '../styles/responsive.css';
import '../styles/phone.css';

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

const DESCRIPTION =
  'Play chess with friends by link, battle five monster bots, and see a game review that shows your best moves. Free, right in your browser.';

export const metadata: Metadata = {
  title: { default: HOME_TITLE, template: pageTitle('%s') },
  description: DESCRIPTION,
  applicationName: SITE_NAME,
  ...linkPreview(`${SITE_NAME} — Chess with Cute Monsters`, DESCRIPTION),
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

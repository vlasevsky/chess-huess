import type { Metadata } from 'next';
import { Nunito, Rubik } from 'next/font/google';
import type { ReactNode } from 'react';
import { FriendsHost } from '@/components/friends/FriendsHost';
import './globals.css';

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

export const metadata: Metadata = {
  title: {
    default: 'Chess-Huess — Зал Мастера',
    template: '%s — Chess-Huess',
  },
  description: 'Шахматы в стиле Зала Мастера: против ИИ, с другом по ссылке и вдвоём на одном экране.',
  openGraph: {
    siteName: 'Chess-Huess',
    title: 'Chess-Huess — Зал Мастера',
    description: 'Шахматы без лишнего шума: играйте с друзьями по ссылке, против ИИ или вдвоём на одном экране.',
    type: 'website',
    locale: 'ru_RU',
  },
  twitter: {
    card: 'summary',
    title: 'Chess-Huess — Зал Мастера',
    description: 'Шахматы без лишнего шума: с другом по ссылке, против ИИ или вдвоём.',
  },
};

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

import type { Metadata } from 'next';
import { Alegreya_SC, Alegreya_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import './globals.css';

// Шрифты темы (SIL OFL, с кириллицей): Alegreya SC — заголовки и знак, Alegreya Sans — интерфейс.
const display = Alegreya_SC({
  subsets: ['latin', 'cyrillic'],
  weight: ['500', '700'],
  variable: '--font-alegreya-sc',
  display: 'swap',
});
const ui = Alegreya_Sans({
  subsets: ['latin', 'cyrillic'],
  weight: ['400', '500', '700'],
  variable: '--font-alegreya-sans',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'Chess-Huess',
  description: 'Шахматы в стиле зала мастера: против ИИ, с другом по ссылке и вдвоём',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ru" className={`${display.variable} ${ui.variable}`}>
      <body>{children}</body>
    </html>
  );
}

import { SITE_NAME } from '@/features/about/brand';

/** Текст и ссылки для быстрой отправки приглашения в мессенджеры (CHE-128, CHE-241). */
export const INVITE_SHARE_TEXT = `Let's play chess on ${SITE_NAME}! ♟🍓`;

export function telegramShareUrl(link: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
}

export function whatsappShareUrl(link: string, text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(`${text} ${link}`)}`;
}

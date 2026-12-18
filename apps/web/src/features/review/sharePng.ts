import { toBlob } from 'html-to-image';

/** Размер карточки итогов: 4:5, без обрезки в ленте соцсетей и мессенджерах. */
export const CARD_W = 1080;
export const CARD_H = 1350;

/** DOM-узел карточки 1080×1350 → PNG (docs/design/review.md, «Карточка итогов»). */
export async function renderCardPng(node: HTMLElement): Promise<Blob> {
  // Шрифты темы должны успеть загрузиться, иначе на картинке будет запасной шрифт.
  await document.fonts?.ready;
  const blob = await toBlob(node, { width: CARD_W, height: CARD_H, pixelRatio: 1, backgroundColor: '#0c0805' });
  if (!blob) throw new Error('Карточка не отрисовалась');
  return blob;
}

/** Браузер умеет класть картинку в буфер (`ClipboardItem`). Нет — кнопка «Скопировать» скрыта. */
export function canCopyImage(): boolean {
  return typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.clipboard?.write === 'function';
}

/**
 * PNG в буфер обмена. Промис картинки передаётся в `ClipboardItem` сразу, в том же клике:
 * Safari иначе считает запись не связанной с действием пользователя.
 */
export async function copyImage(png: Promise<Blob>): Promise<void> {
  await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
}

/** Скачать PNG под именем `name`. */
export function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  // Ссылку отпускаем после того, как браузер начал загрузку.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

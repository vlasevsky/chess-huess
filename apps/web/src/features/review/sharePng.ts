import { toBlob } from 'html-to-image';

/** Размер карточки итогов: 4:5, без обрезки в ленте соцсетей и мессенджерах. */
export const CARD_W = 1080;
export const CARD_H = 1350;

/** DOM-узел карточки 1080×1350 → PNG (docs/design/review.md, «Карточка итогов»). */
export async function renderCardPng(node: HTMLElement): Promise<Blob> {
  // Шрифты темы должны успеть загрузиться, иначе на картинке будет запасной шрифт.
  await document.fonts?.ready;
  const blob = await toBlob(node, { width: CARD_W, height: CARD_H, pixelRatio: 1 });
  if (!blob) throw new Error('Карточка не отрисовалась');
  return blob;
}

/** Браузер умеет класть картинку в буфер (`ClipboardItem`). Замена системному «Поделиться», где его нет. */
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

const pngFile = (parts: BlobPart[], name: string) => new File(parts, name, { type: 'image/png' });

/** Системное «Поделиться» принимает картинки (телефоны, часть десктопов). */
export function canShareImage(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  return navigator.canShare({ files: [pngFile([], 'card.png')] });
}

/** Системное «Поделиться» с картинкой и текстом. Закрытое меню и второй клик, пока оно открыто, — не ошибка. */
export async function shareImage(png: Promise<Blob>, name: string, text: string | null): Promise<void> {
  try {
    await navigator.share({ files: [pngFile([await png], name)], ...(text && { text }) });
  } catch (e) {
    if (!['AbortError', 'InvalidStateError'].includes((e as DOMException | null)?.name ?? '')) throw e;
  }
}

/** Сохраняет PNG файлом. */
export function downloadImage(png: Blob, name: string): void {
  const url = URL.createObjectURL(png);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  // Safari читает файл уже после клика.
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

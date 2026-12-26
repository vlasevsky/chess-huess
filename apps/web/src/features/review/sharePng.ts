import { toBlob } from 'html-to-image';

/** Размер карточки итогов: 4:5, без обрезки в ленте соцсетей и мессенджерах. */
export const CARD_W = 1080;
export const CARD_H = 1350;

const IMAGE_WAIT_MS = 2500;

/** WebKit (Safari на macOS и все браузеры на iOS), где `<foreignObject>` кэширует картинки со второго прохода. */
export function isWebKit(ua: string = typeof navigator !== 'undefined' ? navigator.userAgent : ''): boolean {
  return /AppleWebKit/i.test(ua) && /Safari|iPhone|iPad|iPod/i.test(ua) && !/Chrome|Chromium|Edg|OPR|Firefox|FxiOS|jsdom/i.test(ua);
}

/** Ждёт загрузки и декодирования всех `<img>` внутри карточки, чтобы аватары не пропадали на PNG (CHE-232). */
async function waitImages(node: HTMLElement): Promise<void> {
  if (typeof HTMLImageElement === 'undefined' || typeof HTMLImageElement.prototype.decode !== 'function') return;
  const imgs = [...node.querySelectorAll('img')];
  if (imgs.length === 0) return;
  await Promise.all(
    imgs.map((img) => {
      if (img.complete) return img.decode().catch(() => {});
      const done = new Promise<void>((resolve) => {
        const decode = () => void img.decode().then(resolve, resolve);
        img.addEventListener('load', decode, { once: true });
        img.addEventListener('error', () => resolve(), { once: true });
      });
      return Promise.race([done, new Promise<void>((resolve) => window.setTimeout(resolve, IMAGE_WAIT_MS))]);
    }),
  );
}

/** DOM-узел карточки 1080×1350 → PNG (docs/design/review.md, «Карточка итогов»). */
export async function renderCardPng(node: HTMLElement): Promise<Blob> {
  // Шрифты темы и все аватары должны успеть загрузиться, иначе на картинке будут пропуски.
  await document.fonts?.ready;
  await waitImages(node);
  const opts = { width: CARD_W, height: CARD_H, pixelRatio: 1, skipAutoScale: true };
  // В Safari/iOS WebKit первый проход html-to-image прогревает кэш картинок в SVG foreignObject (CHE-232).
  if (isWebKit()) {
    await toBlob(node, opts).catch(() => null);
  }
  const blob = await toBlob(node, opts);
  if (!blob) throw new Error('Карточка не отрисовалась');
  return blob;
}

/** Браузер умеет класть картинку в буфер (`ClipboardItem`). Замена системному «Поделиться», где его нет. */
export function canCopyImage(): boolean {
  return typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.clipboard?.write === 'function';
}

/**
 * PNG в буфер обмена. Промис картинки передаётся в `ClipboardItem` сразу, в том же клике
 * (иначе Safari теряет user activation); если браузер (старый Firefox) не принимает Promise,
 * повторяем запись с готовым Blob (CHE-232).
 */
export async function copyImage(png: Promise<Blob>): Promise<void> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
  } catch (e) {
    if (!(e instanceof TypeError)) throw e;
    const blob = await png;
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
  }
}

const pngFile = (parts: BlobPart[], name: string) => new File(parts, name, { type: 'image/png' });

/** Системное «Поделиться» принимает картинки (телефоны, часть десктопов). */
export function canShareImage(): boolean {
  if (typeof navigator === 'undefined' || typeof navigator.share !== 'function' || typeof navigator.canShare !== 'function') return false;
  try {
    return navigator.canShare({ files: [pngFile([], 'card.png')] });
  } catch {
    return false;
  }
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

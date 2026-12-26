import { trapFocus } from './focusTrap';

/**
 * Открытые окна по порядку (CHE-275). Esc и Tab получает только верхнее, где бы ни стоял фокус: кнопка, на которую нажали,
 * могла пропасть или стать неактивной. Правила закрытия — docs/design/windows.md.
 */
interface OpenModal {
  root: HTMLElement;
  close: () => void;
  /** Кто открыл окно: сюда вернётся фокус. */
  opener: HTMLElement | null;
}

const stack: OpenModal[] = [];
/** Safari не ставит фокус на нажатую мышью кнопку: запоминаем её сами. Дольше секунды нажатие ни при чём. */
let pressed: HTMLElement | null = null;
let pressedAt = 0;
const PRESS_MS = 1000;

const onPress = (e: Event) => {
  pressed = e.target instanceof Element ? e.target.closest<HTMLElement>('button, a[href], [role="button"]') : null;
  pressedAt = Date.now();
};

// На `document`, а не раньше: меню или список внутри окна может забрать Esc себе через stopPropagation.
const onKey = (e: KeyboardEvent) => {
  const top = stack.at(-1);
  if (!top || e.defaultPrevented) return;
  if (e.key === 'Tab') trapFocus(e, top.root);
  if (e.key !== 'Escape' || e.isComposing) return;
  e.stopPropagation();
  // Удержанный Esc закрывает одно окно, а не все подряд.
  if (!e.repeat) top.close();
};

if (typeof document !== 'undefined') {
  document.addEventListener('click', onPress, true);
  document.addEventListener('keydown', onKey);
}

const canFocus = (el: HTMLElement | null): el is HTMLElement => !!el?.isConnected && !el.matches(':disabled');

/** Безопасная кнопка: помеченная `data-autofocus`, без неё — крестик. */
export function focusSafe(root: HTMLElement) {
  const safe = [...root.querySelectorAll<HTMLElement>('[data-autofocus], [data-modal-close]')].filter(canFocus);
  (safe.find((el) => el.hasAttribute('data-autofocus')) ?? safe[0] ?? root).focus({ preventScroll: true });
}

/** Нижние окна видны, но ни мышь, ни Tab, ни скринридер их не достают. */
function hideCovered() {
  for (const { root } of stack) {
    const covered = root !== stack.at(-1)?.root;
    const scrim = root.parentElement;
    scrim?.toggleAttribute('inert', covered);
    if (covered) scrim?.setAttribute('aria-hidden', 'true');
    else scrim?.removeAttribute('aria-hidden');
  }
}

/** Окно открылось. Возвращает функцию для закрытия: она отдаёт фокус тому, кто открыл. */
export function pushModal(root: HTMLElement, close: () => void): () => void {
  const active = document.activeElement;
  const opener = canFocus(pressed) && Date.now() - pressedAt < PRESS_MS ? pressed : active;
  const entry: OpenModal = { root, close, opener: opener instanceof HTMLElement && opener !== document.body ? opener : null };
  stack.push(entry);
  focusSafe(root);
  hideCovered();
  return () => {
    const at = stack.indexOf(entry);
    stack.splice(at, 1);
    hideCovered();
    const above = stack[at];
    if (above) {
      // Нижнее окно ушло раньше верхнего: верхнему возвращать фокус уже некуда, кроме как нашему открывшему.
      if (above.opener && root.contains(above.opener)) above.opener = entry.opener;
      return;
    }
    if (canFocus(entry.opener)) entry.opener.focus({ preventScroll: true });
    const below = stack.at(-1);
    if (below && !below.root.contains(document.activeElement)) focusSafe(below.root);
  };
}

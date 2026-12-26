const FOCUSABLE = 'a[href], button, input, select, textarea, iframe, [tabindex]';

/** Что внутри `root` достаётся клавишей Tab, по порядку. */
export function tabStops(root: HTMLElement): HTMLElement[] {
  return [...root.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => {
    if (el.tabIndex < 0 || el.matches(':disabled') || el.checkVisibility?.({ visibilityProperty: true }) === false) return false;
    // Радио-группа даёт в Tab-порядок только выбранную кнопку.
    return !(el instanceof HTMLInputElement && el.type === 'radio' && !el.checked);
  });
}

/** Tab и Shift+Tab ходят по кругу внутри `root`; фокус оказался снаружи — возвращают его внутрь. */
export function trapFocus(e: Pick<KeyboardEvent, 'shiftKey' | 'preventDefault'>, root: HTMLElement | null) {
  if (!root) return;
  const items = tabStops(root);
  const first = items[0];
  const last = items.at(-1);
  const active = document.activeElement;
  if (!first || !last) {
    e.preventDefault();
    root.focus();
    return;
  }
  const outside = !root.contains(active);
  if (e.shiftKey && (active === first || active === root || outside)) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && (active === last || outside)) {
    e.preventDefault();
    first.focus();
  }
}

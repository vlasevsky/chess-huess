/**
 * Экранная клавиатура (CHE-271). iOS и Android не меняют под неё ни `100dvh`, ни `position: fixed`: уменьшается только
 * видимая область (`visualViewport`). Пока игрок пишет в поле, отдаём её размеры в CSS (styles/responsive.css):
 * `data-kb` на `<html>`, `--vv-top` и `--vv-h` — где видимая область, `--kb` — сколько закрыто снизу.
 */
const TEXT = 'input:not([type="checkbox"], [type="radio"], [type="button"], [type="submit"], [type="range"], [readonly]), textarea';
/** Меньше — это панели браузера, а не клавиатура. */
const MIN_KEYBOARD = 120;

const activeField = () => {
  const el = document.activeElement;
  return el instanceof HTMLElement && el.matches(TEXT) ? el : null;
};

export const keyboardOpen = () => document.documentElement.dataset.kb !== undefined;

/** Поле вместе с подписью и ошибкой — в видимую часть окна. */
export function revealField(field: Element | null) {
  (field?.closest('.group') ?? field)?.scrollIntoView?.({ block: 'nearest' });
}

/** Следит за клавиатурой, пока открыт сайт. Возвращает отписку. */
export function watchKeyboard(): () => void {
  const view = window.visualViewport;
  if (!view) return () => {};
  const root = document.documentElement;
  let frame = 0;
  let reveal = 0;
  let shown: { field: HTMLElement; height: number } | null = null;

  const update = () => {
    frame = 0;
    const field = activeField();
    // Страницу увеличили щипком: видимую область двигает сам игрок.
    const zoomed = Math.abs(view.scale - 1) > 0.01;
    if (!field || zoomed || window.innerHeight - view.height < MIN_KEYBOARD) {
      shown = null;
      delete root.dataset.kb;
      for (const name of ['--vv-top', '--vv-h', '--kb']) root.style.removeProperty(name);
      return;
    }
    root.dataset.kb = '';
    root.style.setProperty('--vv-top', `${view.offsetTop}px`);
    root.style.setProperty('--vv-h', `${view.height}px`);
    root.style.setProperty('--kb', `${Math.max(0, window.innerHeight - view.height - view.offsetTop)}px`);
    // Не на каждый сдвиг: иначе прокрутка пальцем возвращалась бы к полю.
    if (shown?.field !== field || shown.height !== view.height) {
      cancelAnimationFrame(reveal);
      // Кадром позже: с «уменьшить движение» новые отступы встают переходом в 0,01 мс, а не сразу.
      reveal = requestAnimationFrame(() => revealField(field));
    }
    shown = { field, height: view.height };
  };
  // Несколько событий подряд — одна перекладка; к кадру React уже дорисовал ошибку.
  const plan = () => {
    frame ||= requestAnimationFrame(update);
  };

  view.addEventListener('resize', plan);
  view.addEventListener('scroll', plan);
  document.addEventListener('focusin', plan);
  document.addEventListener('focusout', plan);
  return () => {
    cancelAnimationFrame(frame);
    cancelAnimationFrame(reveal);
    view.removeEventListener('resize', plan);
    view.removeEventListener('scroll', plan);
    document.removeEventListener('focusin', plan);
    document.removeEventListener('focusout', plan);
  };
}

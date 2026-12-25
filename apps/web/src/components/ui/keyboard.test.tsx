import { act, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keyboardOpen, watchKeyboard } from './keyboard';
import { TextField } from './TextField';

/** `visualViewport`, которого нет в jsdom: клавиатура уменьшает его, а `innerHeight` остаётся прежним. */
class View extends EventTarget {
  height = 800;
  offsetTop = 0;
  scale = 1;
}
let view: View;
let stop: () => void;
const reveal = vi.fn();
const frame = () => act(() => vi.advanceTimersByTime(40));
const resize = (height: number, offsetTop = 0) => {
  Object.assign(view, { height, offsetTop });
  view.dispatchEvent(new Event('resize'));
  frame();
};
const css = (name: string) => document.documentElement.style.getPropertyValue(name);

describe('экранная клавиатура', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    view = new View();
    vi.stubGlobal('visualViewport', view);
    vi.stubGlobal('innerHeight', 800);
    Element.prototype.scrollIntoView = reveal;
    reveal.mockClear();
    stop = watchKeyboard();
  });
  afterEach(() => {
    stop();
    resize(800);
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it('отдаёт видимую область в CSS и убирает её вместе с клавиатурой, текст цел', () => {
    render(<TextField label="Почта" defaultValue="owl@example.com" />);
    screen.getByLabelText('Почта').focus();
    resize(460, 20);
    expect(keyboardOpen()).toBe(true);
    expect([css('--vv-top'), css('--vv-h'), css('--kb')]).toEqual(['20px', '460px', '320px']);
    expect(reveal).toHaveBeenCalled();

    resize(800);
    expect(keyboardOpen()).toBe(false);
    expect(css('--vv-h')).toBe('');
    expect(screen.getByLabelText('Почта')).toHaveValue('owl@example.com');
  });

  it('прокрутка пальцем не возвращает к полю, новая ошибка — возвращает', () => {
    const { rerender } = render(<TextField label="Почта" />);
    screen.getByLabelText('Почта').focus();
    resize(460);
    reveal.mockClear();
    Object.assign(view, { offsetTop: 60 });
    view.dispatchEvent(new Event('scroll'));
    frame();
    expect(css('--vv-top')).toBe('60px');
    expect(reveal).not.toHaveBeenCalled();
    rerender(<TextField label="Почта" error="Проверьте адрес почты" />);
    expect(reveal).toHaveBeenCalledTimes(1);
  });

  it('не путает с клавиатурой панели браузера, щипок и переключатели', () => {
    render(
      <>
        <TextField label="Почта" />
        <input type="checkbox" aria-label="Предходы" />
        <input readOnly aria-label="Ссылка" />
      </>,
    );
    screen.getByLabelText('Почта').focus();
    resize(710);
    expect(keyboardOpen()).toBe(false);
    view.scale = 2;
    resize(400);
    expect(keyboardOpen()).toBe(false);
    view.scale = 1;
    for (const name of ['Предходы', 'Ссылка']) {
      screen.getByLabelText(name).focus();
      resize(460);
      expect(keyboardOpen()).toBe(false);
    }
  });
});

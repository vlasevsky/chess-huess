import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Modal, ModalClose, ModalHead, ModalTitle } from './Modal';

afterEach(cleanup);

/** Окно, второе окно поверх и поле, по которому видно, что первое не пересоздалось. */
function Windows({ onSecondClosed = () => {} }: { onSecondClosed?: () => void }) {
  const [first, setFirst] = useState(false);
  const [second, setSecond] = useState(false);
  const [bought, setBought] = useState(false);
  return (
    <>
      <button onClick={() => setFirst(true)}>Открыть</button>
      {first && (
        <Modal className="modal" onClose={() => setFirst(false)}>
          <ModalHead>
            <ModalTitle>Первое</ModalTitle>
          </ModalHead>
          <input aria-label="Ник" />
          <button disabled={bought} onClick={() => setSecond(true)}>
            Купить
          </button>
          <button
            onClick={() => {
              setFirst(false);
              setSecond(false);
            }}
          >
            Последняя
          </button>
        </Modal>
      )}
      {second && (
        <Modal
          className="modal"
          onClose={() => {
            setSecond(false);
            onSecondClosed();
          }}
        >
          <ModalTitle>Второе</ModalTitle>
          <ModalClose />
          <button data-autofocus onClick={() => setSecond(false)}>
            Отмена
          </button>
          <button
            onClick={() => {
              setBought(true);
              setSecond(false);
            }}
          >
            Да
          </button>
          <button
            onClick={() => {
              setFirst(false);
              setSecond(false);
            }}
          >
            Закрыть всё
          </button>
        </Modal>
      )}
    </>
  );
}

const button = (name: string) => screen.getByRole('button', { name });
const press = (name: string) => {
  button(name).focus();
  fireEvent.click(button(name));
};
const key = (name: string, init = {}) => fireEvent.keyDown(document.activeElement ?? document.body, { key: name, ...init });

describe('общий каркас окон (CHE-275)', () => {
  it('фокус: сначала крестик или безопасная кнопка, потом тот, кто открыл', () => {
    render(<Windows />);
    press('Открыть');
    expect(button('Закрыть')).toHaveFocus();
    press('Купить');
    expect(button('Отмена')).toHaveFocus();
    press('Отмена');
    expect(button('Купить')).toHaveFocus();
    key('Escape');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(button('Открыть')).toHaveFocus();
  });

  it('Safari не ставит фокус на нажатую кнопку: он всё равно вернётся к ней', () => {
    render(<Windows />);
    fireEvent.click(button('Открыть'));
    key('Escape');
    expect(button('Открыть')).toHaveFocus();
  });

  it('Tab и Shift+Tab ходят по кругу и возвращают потерянный фокус в верхнее окно', () => {
    render(<Windows />);
    press('Открыть');
    key('Tab', { shiftKey: true });
    expect(button('Последняя')).toHaveFocus();
    key('Tab');
    expect(button('Закрыть')).toHaveFocus();
    act(() => (document.activeElement as HTMLElement).blur());
    key('Tab');
    expect(button('Закрыть')).toHaveFocus();
  });

  it('Esc закрывает одно верхнее окно, где бы ни был фокус; удержанный — не больше одного', () => {
    const closed = vi.fn();
    render(<Windows onSecondClosed={closed} />);
    press('Открыть');
    fireEvent.change(screen.getByLabelText('Ник'), { target: { value: 'Плут' } });
    press('Купить');
    expect(screen.getAllByRole('dialog')).toHaveLength(1); // нижнее скрыто от скринридера
    act(() => (document.activeElement as HTMLElement).blur());
    fireEvent.keyDown(document.body, { key: 'Escape' });
    fireEvent.keyDown(document.body, { key: 'Escape', repeat: true });
    expect(closed).toHaveBeenCalledTimes(1);
    expect(within(screen.getByRole('dialog', { name: 'Первое' })).getByLabelText('Ник')).toHaveValue('Плут');
  });

  it('открывшая кнопка погасла — фокус на крестике нижнего окна; закрылись оба — у самой первой кнопки', () => {
    render(<Windows />);
    press('Открыть');
    press('Купить');
    press('Да');
    expect(button('Купить')).toBeDisabled();
    expect(button('Закрыть')).toHaveFocus();
    cleanup();
    render(<Windows />);
    press('Открыть');
    press('Купить');
    press('Закрыть всё');
    expect(button('Открыть')).toHaveFocus();
  });
});

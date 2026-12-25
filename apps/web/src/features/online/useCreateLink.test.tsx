import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const push = vi.fn();
const create = vi.hoisted(() => vi.fn());
const abort = vi.hoisted(() => vi.fn());
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('./createGame', () => ({ createOnlineGame: create }));
vi.mock('./api', () => ({ api: { abort } }));

import { useCreateLink } from './useCreateLink';

function Form() {
  const { busy, error, create } = useCreateLink();
  return (
    <button type="button" aria-busy={busy} onClick={() => void create('w', null)}>
      {error ?? 'Создать'}
    </button>
  );
}
type Answer = { ok: true; id: string } | { ok: false; error: string };
let answer!: (a: Answer) => void;
const click = () => fireEvent.click(screen.getByRole('button'));

beforeEach(() => {
  push.mockReset();
  abort.mockReset().mockResolvedValue({});
  create.mockReset().mockImplementation(() => new Promise<Answer>((r) => (answer = r)));
});

describe('создание ссылки (CHE-266)', () => {
  it('повторное нажатие второй партии не создаёт, кнопка занята до перехода', async () => {
    render(<Form />);
    click();
    click();
    expect(create).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true');
    await act(async () => answer({ ok: true, id: 'g1' }));
    expect(push).toHaveBeenCalledExactlyOnceWith('/play/g1');
    expect(screen.getByRole('button')).toHaveAttribute('aria-busy', 'true');
    click();
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('ошибка: кнопка снова работает, повтор — одна новая попытка', async () => {
    render(<Form />);
    click();
    await act(async () => answer({ ok: false, error: 'Сервер недоступен.' }));
    expect(screen.getByRole('button')).toHaveTextContent('Сервер недоступен.');
    click();
    expect(create).toHaveBeenCalledTimes(2);
    expect(push).not.toHaveBeenCalled();
  });

  it('ушли, не дождавшись: никуда не переводим, приглашение отменяем', async () => {
    const { unmount } = render(<Form />);
    click();
    unmount();
    await act(async () => answer({ ok: true, id: 'g1' }));
    expect(push).not.toHaveBeenCalled();
    expect(abort).toHaveBeenCalledExactlyOnceWith('g1');
  });
});

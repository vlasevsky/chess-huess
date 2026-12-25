import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { useOnlineStore } from './onlineStore';
import { PhoneRematch } from './PhoneRematch';

const rematch = vi.fn();
const game = { status: 'finished', rematchDeclined: false, rematchOfferBy: null, whiteId: 'me', blackId: 'opp', white: { id: 'me' }, black: { id: 'opp' } };
const set = (over: object, state: object = {}) => act(() => useOnlineStore.setState({ game: { ...game, ...over }, me: { id: 'me' }, rematch, rematchBusy: false, ...state } as never));

beforeEach(() => rematch.mockReset());

describe('реванш на полосе под доской (CHE-287)', () => {
  it.each([
    [{}, 'Реванш', 'offer'],
    [{ rematchOfferBy: 'b' }, 'Принять реванш', 'accept'],
    [{ rematchOfferBy: 'w' }, 'Отменить реванш', 'cancel'],
  ])('%o → «%s»', (over, label, action) => {
    render(<PhoneRematch />);
    set(over);
    fireEvent.click(screen.getByRole('button', { name: label }));
    expect(rematch).toHaveBeenCalledExactlyOnceWith(action);
  });

  it('запрос в пути — кнопка неактивна; после отказа и у зрителя её нет', () => {
    const { container } = render(<PhoneRematch />);
    set({}, { rematchBusy: true });
    expect(screen.getByRole('button', { name: 'Реванш' })).toBeDisabled();
    set({ rematchDeclined: true });
    expect(container).toBeEmptyDOMElement();
    set({}, { me: { id: 'viewer' } });
    expect(container).toBeEmptyDOMElement();
  });
});

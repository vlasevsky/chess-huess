import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useTabTitle } from './useTabTitle';

let hidden = false;
function setHidden(v: boolean) {
  hidden = v;
  act(() => void document.dispatchEvent(new Event('visibilitychange')));
}

beforeEach(() => {
  hidden = false;
  vi.spyOn(document, 'hidden', 'get').mockImplementation(() => hidden);
  document.title = 'Против ИИ · ChessBerry';
});
afterEach(() => vi.restoreAllMocks());

const setup = (page: string | null, myTurn = false) =>
  renderHook((p: { page: string | null; myTurn: boolean }) => useTabTitle(p.page, p.myTurn), { initialProps: { page, myTurn } });

describe('useTabTitle (CHE-241)', () => {
  it('ставит заголовок экрана и возвращает прежний при уходе', () => {
    const { rerender, unmount } = setup('Против Boris');
    expect(document.title).toBe('Против Boris · ChessBerry');
    rerender({ page: null, myTurn: false });
    expect(document.title).toBe('Против ИИ · ChessBerry');
    rerender({ page: 'Разбор партии', myTurn: false });
    expect(document.title).toBe('Разбор партии · ChessBerry');
    unmount();
    expect(document.title).toBe('Против ИИ · ChessBerry');
  });

  it('«● Ваш ход» — только в фоне и в мой ход', () => {
    const { rerender } = setup('Против Boris', true);
    expect(document.title).toBe('Против Boris · ChessBerry');
    setHidden(true);
    expect(document.title).toBe('● Ваш ход · ChessBerry');
    rerender({ page: 'Против Boris', myTurn: false });
    expect(document.title).toBe('Против Boris · ChessBerry');
    rerender({ page: 'Против Boris', myTurn: true }); // соперник ответил, вкладка всё ещё в фоне
    expect(document.title).toBe('● Ваш ход · ChessBerry');
    setHidden(false);
    expect(document.title).toBe('Против Boris · ChessBerry');
  });

  it('заголовок из metadata, пришедший позже, не затирает наш', async () => {
    const { unmount } = setup('Против Boris');
    document.title = 'Приглашение в партию · ChessBerry';
    await act(async () => {});
    expect(document.title).toBe('Против Boris · ChessBerry');
    unmount();
    expect(document.title).toBe('Приглашение в партию · ChessBerry');
  });
});

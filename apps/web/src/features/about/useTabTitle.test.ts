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
  document.title = 'Play vs AI · ChessBerry';
});
afterEach(() => vi.restoreAllMocks());

const setup = (page: string | null, myTurn = false) =>
  renderHook((p: { page: string | null; myTurn: boolean }) => useTabTitle(p.page, p.myTurn), { initialProps: { page, myTurn } });

describe('useTabTitle (CHE-241)', () => {
  it('ставит заголовок экрана и возвращает прежний при уходе', () => {
    const { rerender, unmount } = setup('vs Boris');
    expect(document.title).toBe('vs Boris · ChessBerry');
    rerender({ page: null, myTurn: false });
    expect(document.title).toBe('Play vs AI · ChessBerry');
    rerender({ page: 'Game Review', myTurn: false });
    expect(document.title).toBe('Game Review · ChessBerry');
    unmount();
    expect(document.title).toBe('Play vs AI · ChessBerry');
  });

  it('«● Your move» — только в фоне и в мой ход', () => {
    const { rerender } = setup('vs Boris', true);
    expect(document.title).toBe('vs Boris · ChessBerry');
    setHidden(true);
    expect(document.title).toBe('● Your move · ChessBerry');
    rerender({ page: 'vs Boris', myTurn: false });
    expect(document.title).toBe('vs Boris · ChessBerry');
    rerender({ page: 'vs Boris', myTurn: true }); // соперник ответил, вкладка всё ещё в фоне
    expect(document.title).toBe('● Your move · ChessBerry');
    setHidden(false);
    expect(document.title).toBe('vs Boris · ChessBerry');
  });

  it('заголовок из metadata, пришедший позже, не затирает наш', async () => {
    const { unmount } = setup('vs Boris');
    document.title = 'Game Invite · ChessBerry';
    await act(async () => {});
    expect(document.title).toBe('vs Boris · ChessBerry');
    unmount();
    expect(document.title).toBe('Game Invite · ChessBerry');
  });
});

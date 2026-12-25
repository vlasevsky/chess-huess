import type { Game, GameEvent, Profile } from '@chess/contract';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/features/sound/sounds', () => ({ playEmoteSound: vi.fn() }));
vi.mock('./api', () => ({ ApiRequestError: class extends Error {}, api: { me: vi.fn(() => new Promise(() => {})) } }));

import { playEmoteSound } from '@/features/sound/sounds';
import { EmoteBubble } from './Emote';
import { useOnlineStore } from './onlineStore';

const game = { id: 'g1', whiteId: 'me', blackId: 'opp' } as Game;
const emote = (by: 'w' | 'b', code: string) =>
  act(() => useOnlineStore.getState().handleEvent({ type: 'reaction', by, code, serverNow: new Date().toISOString() } as GameEvent));
const theirs = () => screen.queryByTestId('reaction-bubble-b');
const mine = () => screen.queryByTestId('reaction-bubble-w');

beforeEach(() => {
  vi.useFakeTimers();
  vi.mocked(playEmoteSound).mockClear();
  localStorage.clear();
  useOnlineStore.setState({ gameId: 'g1', game, me: { id: 'me' } as Profile, emotesHidden: false, reactions: { w: null, b: null } });
  render(
    <>
      <EmoteBubble color="b" mine={false} />
      <EmoteBubble color="w" mine />
    </>,
  );
});
afterEach(() => vi.useRealTimers());

describe('эмоции в партии (CHE-254)', () => {
  it('облачко видно 3 секунды у обоих и звучит', () => {
    emote('w', 'gl');
    emote('b', 'wow');
    expect(mine()).toHaveTextContent('Удачи!');
    expect(theirs()).toHaveTextContent('Вау!');
    expect(vi.mocked(playEmoteSound).mock.calls).toEqual([['gl'], ['wow']]);
    act(() => vi.advanceTimersByTime(2900));
    expect(theirs()).toBeInTheDocument();
    act(() => vi.advanceTimersByTime(100));
    expect(theirs()).toBeNull();
    expect(mine()).toBeNull();
  });

  it.each(['nice', 'sorry', 'noob', 'gg', 'toString'])('незнакомый код %s молча пропускается', (code) => {
    emote('b', code);
    expect(theirs()).toBeNull();
    expect(playEmoteSound).not.toHaveBeenCalled();
  });

  it('«Скрыть до конца партии»: соперник не виден и не слышен, свои эмоции остаются', () => {
    emote('b', 'oops');
    fireEvent.click(theirs()!);
    fireEvent.click(screen.getByRole('button', { name: 'Скрыть до конца партии' }));
    expect(theirs()).toBeNull();
    vi.mocked(playEmoteSound).mockClear();
    emote('b', 'gl');
    expect(theirs()).toBeNull();
    expect(playEmoteSound).not.toHaveBeenCalled();
    emote('w', 'gl');
    expect(mine()).toBeInTheDocument();
  });

  it('скрытие переживает обновление вкладки, но не действует на следующую партию', () => {
    useOnlineStore.getState().hideEmotes();
    void useOnlineStore.getState().open('g1', null);
    expect(useOnlineStore.getState().emotesHidden).toBe(true);
    void useOnlineStore.getState().open('g2', null);
    expect(useOnlineStore.getState().emotesHidden).toBe(false);
  });

  it('вопрос о скрытии закрывают Esc, касание мимо и 5 секунд', () => {
    const ask = () => screen.queryByRole('button', { name: 'Скрыть до конца партии' });
    const open = () => {
      emote('b', 'gl');
      fireEvent.click(theirs()!);
      expect(ask()).toHaveFocus();
    };
    open();
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(ask()).toBeNull();
    open();
    fireEvent.pointerDown(document.body);
    expect(ask()).toBeNull();
    open();
    act(() => vi.advanceTimersByTime(5000));
    expect(ask()).toBeNull();
    expect(useOnlineStore.getState().emotesHidden).toBe(false);
  });
});

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeftHud } from '@/components/layout/LeftHud';
import { PlayerCard } from '@/components/profile/PlayerCard';
import { BG_SKINS, BOARD_SKINS, PIECE_SKINS, useInventoryStore } from '@/features/inventory/inventoryStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { ALBUM_REWARDS, ALBUM_REWARDS_KEY, nextReward, useAlbumRewards } from './albumRewards';
import { useAlbumStore } from './albumStore';

const upTo = (n: number) => Array.from({ length: n }, (_, i) => i + 1);
const unlock = (no: number) => act(() => void useAlbumStore.getState().unlock(no));
const dialog = () => screen.queryByTestId('album-reward');
const press = (name: string) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  localStorage.clear();
  useAlbumStore.setState({ owned: [1], unseen: false, open: false });
  useAlbumRewards.setState({ claimed: [], queue: [] });
  useInventoryStore.setState(useInventoryStore.getInitialState());
  useBrainStore.setState({ balance: 100, shopOpen: false });
});
afterEach(cleanup);

describe('Награды альбома (CHE-206)', () => {
  it('скины наград есть в каталоге с тем же числом монстров, картинки на месте', () => {
    const lists = { board: BOARD_SKINS, pieces: PIECE_SKINS, background: BG_SKINS };
    for (const r of ALBUM_REWARDS) {
      for (const src of [r.image, r.icon]) expect(existsSync(join(process.cwd(), 'public', src)), src).toBe(true);
      if (r.skin) expect(lists[r.skin.category].find((s) => s.id === r.skin!.id)?.albumMonsters).toBe(r.count);
    }
  });

  it('каждая ступень выдаёт свою награду один раз, сразу и до нажатия кнопок', () => {
    render(<LeftHud />);
    const inv = () => useInventoryStore.getState();
    const got = () => [useBrainStore.getState().balance, inv().ownedBoards.includes('stickers'), inv().ownedBackgrounds.includes('album'), inv().ownedPieces.includes('album')];
    const steps: Record<number, unknown[]> = {
      5: [150, false, false, false],
      10: [150, true, false, false],
      15: [150, true, true, false],
      20: [150, true, true, true],
    };
    for (let no = 2; no <= 20; no++) {
      unlock(no);
      if (!steps[no]) {
        expect(dialog(), `${no}`).toBeNull();
        continue;
      }
      expect(got()).toEqual(steps[no]);
      expect(dialog()!.textContent).toContain(ALBUM_REWARDS.find((r) => r.count === no)!.title);
      press('Забрать');
      expect(dialog()).toBeNull();
    }
    expect(inv()).toMatchObject({ board: 'cyan', background: 'light', pieces: 'fluffy' });
  });

  it('после перезагрузки награда на месте и повторно не выдаётся', async () => {
    const { unmount } = render(<LeftHud />);
    act(() => useAlbumStore.setState({ owned: upTo(5) }));
    press('Забрать');
    unmount();
    expect(JSON.parse(localStorage.getItem(ALBUM_REWARDS_KEY)!).state).toEqual({ claimed: [5], queue: [] });
    useAlbumRewards.setState({ claimed: [], queue: [] }, false);
    localStorage.setItem(ALBUM_REWARDS_KEY, JSON.stringify({ state: { claimed: [5], queue: [] }, version: 1 }));
    render(<LeftHud />);
    expect(dialog()).toBeNull();
    expect(useBrainStore.getState().balance).toBe(150);
  });

  it('пропущенные награды догоняют при первом запуске: окна по очереди, фокус возвращается', () => {
    useAlbumStore.setState({ owned: upTo(16) });
    const back = document.body.appendChild(document.createElement('button'));
    back.focus();
    render(<LeftHud />);
    expect(useAlbumRewards.getState().claimed).toEqual([5, 10, 15]);
    expect(dialog()!.textContent).toContain('+50 мозгов');
    expect(screen.queryByRole('button', { name: 'Надеть сейчас' })).toBeNull();
    fireEvent.keyDown(dialog()!, { key: 'Escape' });
    expect(dialog()!.textContent).toContain('Доска «Наклейки»');
    expect(document.activeElement?.textContent).toBe('Забрать');
    press('Надеть сейчас');
    expect(useInventoryStore.getState().board).toBe('stickers');
    expect(dialog()!.textContent).toContain('Фон «Альбом»');
    fireEvent.keyDown(dialog()!, { key: 'Escape' });
    expect(dialog()).toBeNull();
    expect(useInventoryStore.getState()).toMatchObject({ background: 'light', ownedBackgrounds: ['light', 'album'] });
    expect(document.activeElement).toBe(back);
    back.remove();
  });

  it('двойное нажатие закрывает одну награду, следующая остаётся на экране (CHE-265)', () => {
    useAlbumStore.setState({ owned: upTo(16) });
    render(<LeftHud />);
    press('Забрать');
    press('Забрать');
    // Окно стало другого размера, и второе касание попало на подложку.
    const button = screen.getByRole('button', { name: 'Забрать' });
    fireEvent.click(button, { clientX: 200, clientY: 600 });
    const backdrop = button.closest('.scrim')!;
    fireEvent.pointerDown(backdrop, { clientX: 205, clientY: 600 });
    fireEvent.click(backdrop, { clientX: 205, clientY: 600 });
    expect(dialog()!.textContent).toContain('Доска «Наклейки»');
    expect(useAlbumRewards.getState().queue).toEqual([10, 15]);
    expect(useBrainStore.getState().balance).toBe(150);
  });

  it('частые нажатия закрывают награды по одной, а не блокируют окно (CHE-265)', () => {
    let now = 1_000_000;
    const clock = vi.spyOn(Date, 'now').mockImplementation(() => now);
    useAlbumStore.setState({ owned: upTo(16) });
    render(<LeftHud />);
    const left = [0, 300, 300, 300, 300].map((gap) => {
      now += gap;
      press('Забрать');
      return useAlbumRewards.getState().queue.length;
    });
    clock.mockRestore();
    expect(left).toEqual([2, 2, 1, 1, 0]);
  });

  it('отметки на полосе: полученная с галочкой, у каждой подсказка', () => {
    useAlbumStore.setState({ owned: upTo(6), open: true });
    useAlbumRewards.setState({ claimed: [5] });
    render(<LeftHud />);
    expect(screen.getByRole('button', { name: '5 монстров — +50 мозгов, получено' }).className).toContain('got');
    expect(screen.getByRole('button', { name: '10 монстров — доска «Наклейки»' }).className).not.toContain('got');
    expect(screen.getAllByTestId(/^album-reward-/).map((el) => el.style.left)).toEqual(['25%', '50%', '75%', '100%']);
  });

  it('без наведения видно, что за награда, её порог и получена ли она (CHE-211)', () => {
    useAlbumStore.setState({ owned: upTo(6), open: true });
    useAlbumRewards.setState({ claimed: [5] });
    render(<LeftHud />);
    const marks = screen.getAllByTestId(/^album-reward-/);
    expect(marks.map((el) => el.querySelector('b')!.textContent)).toEqual(['50 мозгов', 'Доска', 'Фон', 'Фигуры']);
    expect(marks.map((el) => el.querySelector('em')!.textContent)).toEqual(['✓5', '10', '15', '20']);
    expect(marks.map((el) => el.querySelector('img')!.getAttribute('src'))).toEqual(ALBUM_REWARDS.map((r) => r.icon));
  });

  // Сколько найдено → что написано про ближайшую награду, какая отметка следующая, какие получены (CHE-296).
  it.each([
    [0, 'До награды 5 монстров: +50 мозгов', 5, []],
    [4, 'До награды 1 монстр: +50 мозгов', 5, []],
    [5, 'До награды 5 монстров: доска «Наклейки»', 10, [5]],
    [9, 'До награды 1 монстр: доска «Наклейки»', 10, [5]],
    [10, 'До награды 5 монстров: фон «Альбом»', 15, [5, 10]],
    [14, 'До награды 1 монстр: фон «Альбом»', 15, [5, 10]],
    [15, 'До награды 5 монстров: фигуры «Монстры альбома» и значок «Полный альбом»', 20, [5, 10, 15]],
    [19, 'До награды 1 монстр: фигуры «Монстры альбома» и значок «Полный альбом»', 20, [5, 10, 15]],
    [20, 'Все награды альбома получены', undefined, [5, 10, 15, 20]],
  ])('%i открытых: ближайшая награда и полученные ступени, повторно ничего не начисляется', (count, text, next, got) => {
    useAlbumStore.setState({ owned: upTo(count), open: true });
    const { unmount } = render(<LeftHud />);
    const check = () => {
      expect(screen.getByTestId('album-next').textContent!.replace(/\u00a0/g, ' ')).toBe(text);
      const marks = (state: string) => screen.getAllByTestId(/^album-reward-/).filter((el) => el.classList.contains(state));
      expect(marks('next').map((el) => el.dataset.testid)).toEqual(next ? [`album-reward-${next}`] : []);
      expect(marks('got').map((el) => el.dataset.testid)).toEqual(got.map((n) => `album-reward-${n}`));
      for (const el of marks('got')) expect(el.getAttribute('aria-label')).toMatch(/, получено$/);
      expect(useAlbumRewards.getState().claimed).toEqual(got);
      expect(useBrainStore.getState().balance).toBe(count >= 5 ? 150 : 100);
    };
    check();
    unmount();
    // Повторный вход, повтор уже найденного монстра и чужой номер в сохранении.
    act(() => useAlbumStore.setState({ owned: [...upTo(count), ...upTo(count), 99] }));
    render(<LeftHud />);
    act(() => useAlbumRewards.getState().claimDue());
    check();
  });

  it('число монстров до награды склоняется, после последней награды следующей нет', () => {
    expect([15, 16, 17, 18, 19].map((n) => nextReward(n)?.left)).toEqual(['5\u00a0монстров', '4\u00a0монстра', '3\u00a0монстра', '2\u00a0монстра', '1\u00a0монстр']);
    expect(nextReward(20)).toBeNull();
  });

  it('значок «Полный альбом» в профиле только после 20 монстров', () => {
    render(<PlayerCard />);
    expect(screen.queryByText('Полный альбом')).toBeNull();
    act(() => useAlbumRewards.setState({ claimed: [5, 10, 15, 20] }));
    expect(screen.getByText('Полный альбом')).toBeTruthy();
  });
});

import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeftHud } from '@/components/layout/LeftHud';
import { useAlbumRewards } from '@/features/album/albumRewards';
import { ALBUM, monsterByNo, SECRET_MONSTERS, useAlbumStore } from '@/features/album/albumStore';
import { BRAIN_PACKS, useBrainStore } from './brainStore';
import { buyMonster } from './buyMonster';

const secret = SECRET_MONSTERS.map((m) => m.no);
const balance = () => useBrainStore.getState().balance;
const owned = () => useAlbumStore.getState().owned;
const card = () => screen.getByTestId('shop-monster');
const buyButton = () => card().querySelector('button')!;
const setup = (brains: number, monsters: number[] = [1], claimed: number[] = []) => {
  useBrainStore.setState({ balance: brains, shopOpen: true });
  useAlbumStore.setState({ owned: monsters, unseen: false, open: false });
  useAlbumRewards.setState({ claimed, queue: [] });
  render(<LeftHud />);
};

beforeEach(() => {
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

describe('Магазин мозгов (CHE-212)', () => {
  it('картинки наборов на месте, набор начисляет мозги, плашка гаснет', () => {
    vi.useFakeTimers();
    setup(100);
    for (const img of screen.getByRole('dialog').querySelectorAll('img'))
      expect(existsSync(join(process.cwd(), 'public', img.getAttribute('src')!)), img.src).toBe(true);
    for (const p of BRAIN_PACKS) fireEvent.click(screen.getByRole('button', { name: `${p.title}: ${p.priceLabel}` }));
    expect(balance()).toBe(100 + 200 + 600 + 1200);
    expect(screen.getByRole('status').textContent).toBe('+1200 мозгов начислено!');
    act(() => void vi.advanceTimersByTime(2200));
    expect(screen.getByRole('status').textContent).toBe('');
  });

  it('монстр: списывает 100, показывает нового и ведёт в альбом', () => {
    const missing = secret[5]!;
    setup(150, [1, ...secret.filter((no) => no !== missing)], [5, 10]);
    fireEvent.click(screen.getByRole('button', { name: 'Случайный монстр: 100\u00a0мозгов' }));
    expect(balance()).toBe(50);
    expect(owned()).toContain(missing);
    expect(useAlbumStore.getState().unseen).toBe(true);
    expect(screen.getByTestId('album-new').textContent).toContain(monsterByNo(missing)!.name);
    // Это был последний секретный: кнопка погасла, фокус остался в окне.
    expect(buyButton().disabled).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    fireEvent.click(screen.getByTestId('album-new'));
    expect(useBrainStore.getState().shopOpen).toBe(false);
    expect(screen.getByTestId('album-modal')).toBeTruthy();
  });

  it('мозгов не хватает: кнопка неактивна и видно, сколько ещё нужно', () => {
    setup(98);
    expect(buyButton().disabled).toBe(true);
    expect(card().textContent).toContain('Нужно ещё 2\u00a0мозга');
    expect(buyMonster()).toBeNull();
    expect([balance(), owned()]).toEqual([98, [1]]);
    fireEvent.click(screen.getByRole('button', { name: 'Горсть мозгов: $1.99' }));
    expect(buyButton().disabled).toBe(false);
    expect(card().textContent).toContain('Загадочный друг');
  });

  it('все секретные собраны: не продаёт и не списывает, хотя монстры с условием ещё закрыты', () => {
    setup(500, [1, ...secret], [5, 10]);
    expect(owned().length).toBeLessThan(ALBUM.length);
    expect(buyButton().disabled).toBe(true);
    expect(buyButton().textContent).toBe('Все собраны');
    expect(buyMonster()).toBeNull();
    expect(balance()).toBe(500);
  });

  it('дубликатов и монстров с условием не бывает', () => {
    useBrainStore.setState({ balance: 5000 });
    useAlbumStore.setState({ owned: [1] });
    const got = secret.map(() => buyMonster()?.no);
    expect(got.sort((a, b) => a! - b!)).toEqual(secret);
    expect(balance()).toBe(5000 - 100 * secret.length);
  });

  it('пятый монстр сразу даёт награду альбома', () => {
    setup(100, [1, 4, 5, 6]);
    fireEvent.click(buyButton());
    expect(screen.getByTestId('album-reward').textContent).toContain('+50 Мозгов');
    expect(balance()).toBe(50);
  });
});

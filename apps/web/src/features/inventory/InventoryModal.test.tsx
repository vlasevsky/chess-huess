import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useBrainStore } from '@/features/shop/brainStore';
import { InventoryModal, SkinCard } from './InventoryModal';
import { BG_SKINS, BOARD_SKINS, INVENTORY_KEY, PIECE_SKINS, useInventoryStore } from './inventoryStore';

beforeEach(() => {
  localStorage.clear();
  useBrainStore.setState({ balance: 200, shopOpen: false });
  useInventoryStore.setState({ ...useInventoryStore.getInitialState(), open: true });
});
afterEach(cleanup);

const tab = (name: string) => screen.getByRole('tab', { name });
const cards = () => screen.getAllByRole('group').map((el) => el.getAttribute('aria-label'));

describe('Инвентарь с вкладками (CHE-205)', () => {
  it('открывается на досках, на каждой вкладке все её скины', () => {
    render(<InventoryModal />);
    expect(tab('ДОСКИ').getAttribute('aria-selected')).toBe('true');
    expect(cards()).toEqual(BOARD_SKINS.map((x) => x.name));
    fireEvent.click(tab('ФИГУРЫ'));
    expect(cards()).toEqual(PIECE_SKINS.map((x) => x.name));
    fireEvent.click(tab('ФОНЫ'));
    expect(cards()).toEqual(BG_SKINS.map((x) => x.name));
    act(() => useInventoryStore.getState().setOpen(false));
    act(() => useInventoryStore.getState().setOpen(true));
    expect(tab('ДОСКИ').getAttribute('aria-selected')).toBe('true');
  });

  it('стрелки, Home и End листают вкладки по кругу и ведут за собой фокус', () => {
    render(<InventoryModal />);
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    tab('ДОСКИ').focus();
    for (const [key, name] of [['ArrowRight', 'ФИГУРЫ'], ['End', 'ФОНЫ'], ['ArrowRight', 'ДОСКИ'], ['ArrowLeft', 'ФОНЫ'], ['Home', 'ДОСКИ']] as const) {
      press(key);
      expect(document.activeElement).toBe(tab(name));
      expect(tab(name).getAttribute('aria-selected')).toBe('true');
    }
    expect(screen.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([0, -1, -1]);
  });

  it('покупка фона через «Вы уверены?» применяет его и возвращает на ту же вкладку', () => {
    render(<InventoryModal />);
    fireEvent.click(tab('ФОНЫ'));
    fireEvent.click(screen.getByRole('button', { name: '75' }));
    fireEvent.click(screen.getByRole('button', { name: '✓ ДА' }));
    expect(useBrainStore.getState().balance).toBe(125);
    expect(useInventoryStore.getState().background).toBe('lab');
    expect(tab('ФОНЫ').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'ВЫБРАТЬ' }));
    expect(useInventoryStore.getState().background).toBe('light');
  });

  it('цены скинов: в карточке и при списании (CHE-242)', () => {
    const paid = [...BOARD_SKINS, ...PIECE_SKINS, ...BG_SKINS].filter((x) => x.price > 0);
    expect(Object.fromEntries(paid.map((x) => [x.id, x.price]))).toEqual({
      classic: 50, magic: 100, factory: 200, workers: 100, aliens: 200, dragons: 300, lab: 75, space: 150, castle: 350,
    });
    const total = paid.reduce((sum, x) => sum + x.price, 0);
    expect(total).toBe(1525);
    useBrainStore.setState({ balance: total });
    for (const [category, list] of [['board', BOARD_SKINS], ['pieces', PIECE_SKINS], ['background', BG_SKINS]] as const)
      for (const x of list) if (x.price > 0) expect(useInventoryStore.getState().buyAndEquip(category, x.id)).toBe('ok');
    expect(useBrainStore.getState().balance).toBe(0);
  });

  it('награды альбома закрыты замком, не покупаются, а выданные надеваются и сохраняются (CHE-207)', () => {
    render(<InventoryModal />);
    const store = () => useInventoryStore.getState();
    for (const [name, category, id, count] of [['ДОСКИ', 'board', 'stickers', 10], ['ФИГУРЫ', 'pieces', 'album', 20], ['ФОНЫ', 'background', 'album', 15]] as const) {
      fireEvent.click(tab(name));
      expect((screen.getByRole('button', { name: `АЛЬБОМ: ${count} МОНСТРОВ` }) as HTMLButtonElement).disabled).toBe(true);
      const before = store()[category];
      expect(store().buyAndEquip(category, id)).toBe('locked');
      expect(store()[category]).toBe(before);
      act(() => {
        store().grant(category, id);
        store().grant(category, id);
      });
      expect(store()[category]).toBe(before);
      fireEvent.click(screen.getByTestId(`inv-${category}-${id}`).querySelector('button')!);
      expect(store()[category]).toBe(id);
    }
    const saved = JSON.parse(localStorage.getItem(INVENTORY_KEY)!).state;
    expect(saved).toMatchObject({ board: 'stickers', pieces: 'album', background: 'album', ownedBoards: ['cyan', 'stickers'] });
    expect(useBrainStore.getState().balance).toBe(200);
  });

  it.each([
    ['выбран', { active: true, owned: true }, {}, '✓ ВЫБРАНО', false],
    ['куплен', { active: false, owned: true }, {}, 'ВЫБРАТЬ', true],
    ['не куплен', { active: false, owned: false }, {}, '300', true],
    ['награда альбома', { active: false, owned: false }, { price: 0, albumMonsters: 10 }, 'АЛЬБОМ: 10 МОНСТРОВ', false],
    ['полученная награда альбома', { active: false, owned: true }, { price: 0, albumMonsters: 10 }, 'ВЫБРАТЬ', true],
  ])('карточка: %s', (_, state, extra, label, clickable) => {
    const onPick = vi.fn();
    const item = { id: 'x', name: 'Скин', price: 300, previewImg: '/x.png', ...extra };
    render(<SkinCard item={item} category="board" {...state} onPick={onPick} />);
    const btn = screen.getByRole('button', { name: label }) as HTMLButtonElement;
    expect(btn.disabled).toBe(!clickable);
    fireEvent.click(btn);
    expect(onPick).toHaveBeenCalledTimes(clickable ? 1 : 0);
    expect(!!document.querySelector('.inv-lock')).toBe(label.startsWith('АЛЬБОМ'));
  });
});

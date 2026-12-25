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
    expect(tab('Доски').getAttribute('aria-selected')).toBe('true');
    expect(cards()).toEqual(BOARD_SKINS.map((x) => x.name));
    fireEvent.click(tab('Фигуры'));
    expect(cards()).toEqual(PIECE_SKINS.map((x) => x.name));
    fireEvent.click(tab('Фоны'));
    expect(cards()).toEqual(BG_SKINS.map((x) => x.name));
    act(() => useInventoryStore.getState().setOpen(false));
    act(() => useInventoryStore.getState().setOpen(true));
    expect(tab('Доски').getAttribute('aria-selected')).toBe('true');
  });

  it('стрелки, Home и End листают вкладки по кругу и ведут за собой фокус', () => {
    render(<InventoryModal />);
    const press = (key: string) => fireEvent.keyDown(document.activeElement!, { key });
    tab('Доски').focus();
    for (const [key, name] of [['ArrowRight', 'Фигуры'], ['End', 'Фоны'], ['ArrowRight', 'Доски'], ['ArrowLeft', 'Фоны'], ['Home', 'Доски']] as const) {
      press(key);
      expect(document.activeElement).toBe(tab(name));
      expect(tab(name).getAttribute('aria-selected')).toBe('true');
    }
    expect(screen.getAllByRole('tab').map((t) => t.tabIndex)).toEqual([0, -1, -1]);
  });

  it('покупка фона через «Вы уверены?» применяет его и возвращает на ту же вкладку', () => {
    render(<InventoryModal />);
    fireEvent.click(tab('Фоны'));
    fireEvent.click(screen.getByRole('button', { name: '75' }));
    fireEvent.click(screen.getByRole('button', { name: '✓ Да' }));
    expect(useBrainStore.getState().balance).toBe(125);
    expect(useInventoryStore.getState().background).toBe('lab');
    expect(tab('Фоны').getAttribute('aria-selected')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: 'Выбрать' }));
    expect(useInventoryStore.getState().background).toBe('light');
  });

  it('двойное нажатие: одно списание, второе касание ничего не выбирает и не подтверждает (CHE-265)', () => {
    render(<InventoryModal />);
    const at = { clientX: 300, clientY: 400 };
    fireEvent.click(screen.getByRole('button', { name: '50' }), at);
    fireEvent.click(screen.getByRole('button', { name: '✓ Да' }), at);
    expect(useBrainStore.getState().balance).toBe(200);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: '✓ Да' }), at);
    fireEvent.click(screen.getByRole('button', { name: '100' }), at);
    vi.restoreAllMocks();
    expect(screen.queryByTestId('inventory-buy-confirm')).toBeNull();
    expect(useBrainStore.getState().balance).toBe(150);
    expect(useInventoryStore.getState().ownedBoards).toEqual(['cyan', 'classic']);
  });

  it('скин уже купили в другой вкладке, событие не дошло: второй раз не списывает (CHE-265)', () => {
    render(<InventoryModal />);
    fireEvent.click(screen.getByRole('button', { name: '50' }));
    const s = useInventoryStore.getState();
    const state = { board: 'classic', pieces: s.pieces, background: s.background, ownedBoards: ['cyan', 'classic'], ownedPieces: ['fluffy'], ownedBackgrounds: ['light'] };
    localStorage.setItem(INVENTORY_KEY, JSON.stringify({ state, version: 3 }));
    localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance: 150, testGranted: 0, testUnknown: false }, version: 0 }));
    fireEvent.click(screen.getByRole('button', { name: '✓ Да' }));
    expect(screen.getByRole('status').textContent).toBe('Скин «Классическая» уже куплен, мозги не списаны.');
    expect(useInventoryStore.getState().ownedBoards).toEqual(['cyan', 'classic']);
    useBrainStore.getState().addBrains(0);
    expect(useBrainStore.getState().balance).toBe(150);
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
    for (const [name, category, id, count] of [['Доски', 'board', 'stickers', 10], ['Фигуры', 'pieces', 'album', 20], ['Фоны', 'background', 'album', 15]] as const) {
      fireEvent.click(tab(name));
      expect((screen.getByRole('button', { name: `Альбом: ${count} монстров` }) as HTMLButtonElement).disabled).toBe(true);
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
    ['выбран', { active: true, owned: true }, {}, '✓ Выбрано', false],
    ['куплен', { active: false, owned: true }, {}, 'Выбрать', true],
    ['не куплен', { active: false, owned: false }, {}, '300', true],
    ['награда альбома', { active: false, owned: false }, { price: 0, albumMonsters: 10 }, 'Альбом: 10 монстров', false],
    ['полученная награда альбома', { active: false, owned: true }, { price: 0, albumMonsters: 10 }, 'Выбрать', true],
  ])('карточка: %s', (_, state, extra, label, clickable) => {
    const onPick = vi.fn();
    const item = { id: 'x', name: 'Скин', price: 300, previewImg: '/x.png', ...extra };
    render(<SkinCard item={item} category="board" {...state} onPick={onPick} />);
    const btn = screen.getByRole('button', { name: label }) as HTMLButtonElement;
    expect(btn.disabled).toBe(!clickable);
    fireEvent.click(btn);
    expect(onPick).toHaveBeenCalledTimes(clickable ? 1 : 0);
    expect(!!document.querySelector('.inv-lock')).toBe(label.startsWith('Альбом'));
  });
});

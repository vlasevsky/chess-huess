import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { useAlbumStore } from '@/features/album/albumStore';
import { useBrainStore } from '@/features/shop/brainStore';
import { InventoryModal, SkinCard } from './InventoryModal';
import { BG_SKINS, BOARD_SKINS, INVENTORY_KEY, PIECE_SKINS, useInventoryStore } from './inventoryStore';

beforeEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute('data-board-skin');
  document.documentElement.removeAttribute('data-piece-skin');
  document.documentElement.removeAttribute('data-bg-skin');
  useBrainStore.setState({ balance: 200, shopOpen: false });
  useAlbumStore.setState({ open: false });
  useInventoryStore.setState({ ...useInventoryStore.getInitialState(), open: true });
});
afterEach(cleanup);

const tab = (name: string) => screen.getByRole('tab', { name });
const cards = () => screen.getAllByRole('group').map((el) => el.getAttribute('aria-label'));

describe('Инвентарь с вкладками и примеркой (CHE-205, CHE-295)', () => {
  it('открывается на досках, на каждой вкладке все её скины и показан текущий выбор', () => {
    render(<InventoryModal />);
    expect(tab('Доски').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('inv-summary')).toHaveTextContent('Выбрано: Базовая');
    expect(cards()).toEqual(BOARD_SKINS.map((x) => x.name));
    fireEvent.click(tab('Фигуры'));
    expect(screen.getByTestId('inv-summary')).toHaveTextContent('Выбрано: Пушистики');
    expect(cards()).toEqual(PIECE_SKINS.map((x) => x.name));
    fireEvent.click(tab('Фоны'));
    expect(screen.getByTestId('inv-summary')).toHaveTextContent('Выбрано: Светлый');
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

  it('примерка временная: выход без подтверждения снимает её, сохраняя баланс и применённый вид', () => {
    render(<InventoryModal />);
    const card = screen.getByTestId('inv-board-magic');
    fireEvent.click(within(card).getByRole('button', { name: 'Примерить' }));

    expect(useInventoryStore.getState().preview.board).toBe('magic');
    expect(useInventoryStore.getState().board).toBe('cyan');
    expect(document.documentElement.dataset.boardSkin).toBe('magic');
    expect(useBrainStore.getState().balance).toBe(200);
    expect(screen.getByTestId('inv-summary')).toHaveTextContent('Примерка: Магическая');

    // Выход по Escape снимает примерку и возвращает применённую доску.
    fireEvent.keyDown(screen.getByTestId('inventory-modal'), { key: 'Escape' });
    expect(useInventoryStore.getState().open).toBe(false);
    expect(useInventoryStore.getState().preview).toEqual({});
    expect(useInventoryStore.getState().board).toBe('cyan');
    expect(document.documentElement.dataset.boardSkin).toBe('cyan');
    expect(useBrainStore.getState().balance).toBe(200);
  });

  it('покупка фона показывает стоимость и остаток, применяет скин и не списывает повторно', () => {
    render(<InventoryModal />);
    fireEvent.click(tab('Фоны'));
    fireEvent.click(screen.getByRole('button', { name: 'Купить за 75' }));
    expect(screen.getByTestId('buy-confirm-balance')).toHaveTextContent('Стоимость: 75 · Останется: 125 мозгов');

    fireEvent.click(screen.getByRole('button', { name: '✓ Да' }));
    expect(useBrainStore.getState().balance).toBe(125);
    expect(useInventoryStore.getState().background).toBe('lab');
    expect(tab('Фоны').getAttribute('aria-selected')).toBe('true');

    // Повторный вызов buyAndEquip на купленный предмет не списывает баланс.
    expect(useInventoryStore.getState().buyAndEquip('background', 'lab')).toBe('owned');
    expect(useBrainStore.getState().balance).toBe(125);

    // Переключение на другой купленный скин через «Применить».
    const lightCard = screen.getByTestId('inv-background-light');
    fireEvent.click(within(lightCard).getByRole('button', { name: 'Применить' }));
    expect(useInventoryStore.getState().background).toBe('light');
  });

  it('двойное нажатие: одно списание, второе касание ничего не выбирает и не подтверждает (CHE-265)', () => {
    render(<InventoryModal />);
    const at = { clientX: 300, clientY: 400 };
    fireEvent.click(screen.getByRole('button', { name: 'Купить за 50' }), at);
    fireEvent.click(screen.getByRole('button', { name: '✓ Да' }), at);
    expect(useBrainStore.getState().balance).toBe(200);
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
    fireEvent.click(screen.getByRole('button', { name: '✓ Да' }), at);
    fireEvent.click(screen.getByRole('button', { name: 'Купить за 100' }), at);
    vi.restoreAllMocks();
    expect(screen.queryByTestId('inventory-buy-confirm')).toBeNull();
    expect(useBrainStore.getState().balance).toBe(150);
    expect(useInventoryStore.getState().ownedBoards).toEqual(['cyan', 'classic']);
  });

  it('скин уже купили в другой вкладке, событие не дошло: второй раз не списывает (CHE-265)', () => {
    render(<InventoryModal />);
    fireEvent.click(screen.getByRole('button', { name: 'Купить за 50' }));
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

  it('при нехватке мозгов показывает дефицит и открывает магазин поверх, без списания', () => {
    useBrainStore.setState({ balance: 40, shopOpen: false });
    render(<InventoryModal />);
    fireEvent.click(tab('Фоны'));
    fireEvent.click(screen.getByRole('button', { name: 'Купить за 350' }));
    expect(screen.getByTestId('buy-confirm-balance')).toHaveTextContent('Стоимость: 350 · Не хватает: 310 мозгов (баланс: 40)');

    fireEvent.click(screen.getByRole('button', { name: 'Пополнить мозги' }));
    expect(useBrainStore.getState().balance).toBe(40);
    expect(useBrainStore.getState().shopOpen).toBe(true);
    expect(useInventoryStore.getState().background).toBe('light');
    // Инвентарь и вопрос ждут под магазином: после пополнения купить можно сразу (CHE-275).
    act(() => useBrainStore.setState({ balance: 400, shopOpen: false }));
    expect(screen.getByRole('tab', { name: 'Фоны', hidden: true }).getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('buy-confirm-balance')).toHaveTextContent('Стоимость: 350 · Останется: 50 мозгов');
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

  it('награды альбома ведут к альбому, не покупаются, а выданные надеваются и сохраняются (CHE-207, CHE-295)', () => {
    render(<InventoryModal />);
    const store = () => useInventoryStore.getState();

    // Нажатие на закрытую награду открывает Альбом поверх Инвентаря.
    fireEvent.click(screen.getByRole('button', { name: 'Альбом: 10 монстров' }));
    expect(useAlbumStore.getState().open).toBe(true);
    expect(store().open).toBe(true);

    // Возвращаемся в инвентарь и проверяем выдачу всех 3 наград.
    act(() => useAlbumStore.setState({ open: false }));
    for (const [name, category, id] of [['Доски', 'board', 'stickers'], ['Фигуры', 'pieces', 'album'], ['Фоны', 'background', 'album']] as const) {
      fireEvent.click(tab(name));
      const before = store()[category];
      act(() => { expect(store().buyAndEquip(category, id)).toBe('locked'); });
      expect(store()[category]).toBe(before);
      act(() => {
        store().grant(category, id);
        store().grant(category, id);
      });
      expect(store()[category]).toBe(before);
      fireEvent.click(within(screen.getByTestId(`inv-${category}-${id}`)).getByRole('button', { name: 'Применить' }));
      expect(store()[category]).toBe(id);
    }
    const saved = JSON.parse(localStorage.getItem(INVENTORY_KEY)!).state;
    expect(saved).toMatchObject({ board: 'stickers', pieces: 'album', background: 'album', ownedBoards: ['cyan', 'stickers'] });
    expect(useBrainStore.getState().balance).toBe(200);
  });

  it.each([
    ['выбран', { active: true, owned: true }, {}, '✓ Выбрано', false],
    ['куплен', { active: false, owned: true }, {}, 'Применить', true],
    ['не куплен', { active: false, owned: false }, {}, 'Купить за 300', true],
    ['награда альбома', { active: false, owned: false }, { price: 0, albumMonsters: 10 }, 'Альбом: 10 монстров', true],
    ['полученная награда альбома', { active: false, owned: true }, { price: 0, albumMonsters: 10 }, 'Применить', true],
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

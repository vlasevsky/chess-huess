import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { LeftHud } from '@/components/layout/LeftHud';
import { PhoneHead } from '@/components/layout/PhoneHead';
import { useAccountDialog } from '@/features/account/accountDialog';
import { useAlbumRewards } from '@/features/album/albumRewards';
import { ALBUM, monsterByNo, SECRET_MONSTERS, useAlbumStore } from '@/features/album/albumStore';
import { __resetAuth } from '@/features/online/api';
import { BRAIN_PACKS, useBrainStore } from './brainStore';
import { buyMonster } from './buyMonster';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }) }));

const secret = SECRET_MONSTERS.map((m) => m.no);
const balance = () => useBrainStore.getState().balance;
const owned = () => useAlbumStore.getState().owned;
const card = () => screen.getByTestId('shop-monster');
const cardButton = () => card().querySelector('button')!;
const buyButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Купить за 100 мозгов' });
/** Пауза длиннее двойного нажатия: дальше — новое решение игрока. */
const wait = () => void vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 1000);
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

function signIn(isGuest = false) {
  const profile = {
    id: '00000000-0000-4000-8000-0000000000a1', username: 'masha', isGuest, displayName: 'Маша', avatar: 1, avatarUrl: null,
    rating: 1200, ratingProvisional: true, createdAt: '2026-01-01T00:00:00Z', email: null, hasPassword: !isGuest, hasGoogle: false,
  };
  localStorage.setItem('chess.auth', JSON.stringify({ accessToken: 'a', refreshToken: 'r', profile }));
  window.dispatchEvent(new StorageEvent('storage', { key: 'chess.auth' }));
}

const setup = (brains: number, monsters: number[] = [1], claimed: number[] = []) => {
  useBrainStore.setState({ balance: brains, startBalance: 50, testGranted: 0, testUnknown: false, shopOpen: true });
  useAlbumStore.setState({ owned: monsters, unseen: false, open: false });
  useAlbumRewards.setState({ claimed, queue: [] });
  render(<LeftHud />);
};

beforeEach(() => {
  localStorage.clear();
  __resetAuth();
  useAccountDialog.getState().close();
  signIn();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe('пополнение (CHE-261)', () => {
  it('в публичной версии наборов нет и начислить их нельзя', () => {
    setup(100);
    expect(screen.queryByRole('button', { name: /Получить для теста/ })).toBeNull();
    expect(screen.getByRole('dialog').textContent).not.toContain('$');
    expect(screen.getByTestId('shop-earn').textContent).toContain('Купить мозги за деньги пока нельзя');
    expect(useBrainStore.getState().grantTestPack(BRAIN_PACKS[0]!)).toBe(false);
    expect([balance(), useBrainStore.getState().testGranted]).toEqual([100, 0]);
  });

  it('тестовый магазин: пометка, картинки на месте, выдача учтена как тестовая, плашка гаснет', () => {
    vi.stubEnv('NEXT_PUBLIC_TEST_SHOP', '1');
    vi.useFakeTimers();
    setup(100);
    expect(screen.getByRole('dialog').textContent).toContain('Тестовый магазин. Деньги не списываются');
    for (const img of screen.getByRole('dialog').querySelectorAll('img'))
      expect(existsSync(join(process.cwd(), 'public', img.getAttribute('src')!)), img.src).toBe(true);
    for (const p of BRAIN_PACKS) click(new RegExp(`Получить для теста: ${p.title}`));
    click(/Получить для теста: Сундук гения/); // двойное нажатие — одна выдача
    expect(balance()).toBe(100 + 100 + 300 + 600);
    expect(JSON.parse(localStorage.getItem('chess.brains.v1')!).state).toEqual({ balance: 1100, startBalance: 50, testGranted: 1000, testUnknown: false });
    expect(screen.getByRole('status').textContent).toBe('+600 тестовых мозгов');
    act(() => void vi.advanceTimersByTime(2200));
    expect(screen.getByRole('status').textContent).toBe('');
  });
});

describe('случайный монстр (CHE-212, CHE-261)', () => {
  it('подтверждение показывает цену, баланс до и после; отмена и Escape ничего не списывают', () => {
    setup(100);
    click('Случайный монстр: 100\u00a0мозгов');
    const text = screen.getByTestId('shop-confirm').textContent;
    expect(text).toContain('Новый секретный монстр без повторов');
    expect(text).toContain('Стоимость100Баланс сейчас100Баланс после0');
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    click('Отмена');
    expect([balance(), owned()]).toEqual([100, [1]]);
    fireEvent.click(cardButton());
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(screen.queryByTestId('shop-confirm')).toBeNull();
    expect([balance(), owned(), useBrainStore.getState().shopOpen]).toEqual([100, [1], true]);
  });

  it('покупка: списывает 100, показывает нового и ведёт в альбом', () => {
    const missing = secret[5]!;
    setup(150, [1, ...secret.filter((no) => no !== missing)], [5, 10]);
    fireEvent.click(cardButton());
    fireEvent.click(buyButton());
    expect(balance()).toBe(50);
    expect(owned()).toContain(missing);
    expect(useAlbumStore.getState().unseen).toBe(true);
    expect(screen.getByTestId('album-new').textContent).toContain(monsterByNo(missing)!.name);
    // Это был последний секретный: кнопка погасла, фокус остался в окне.
    expect(cardButton().disabled).toBe(true);
    expect(document.activeElement).toBe(screen.getByRole('dialog'));
    fireEvent.click(screen.getByTestId('album-new'));
    expect(useBrainStore.getState().shopOpen).toBe(false);
    expect(screen.getByTestId('album-modal')).toBeTruthy();
  });

  it('двойное нажатие покупает одного монстра', () => {
    setup(300);
    fireEvent.click(cardButton());
    // Второй щелчок по карточке попал уже на «Купить»: это не согласие.
    fireEvent.click(buyButton(), { detail: 2 });
    expect(balance()).toBe(300);
    wait();
    const buy = buyButton();
    fireEvent.click(buy, { detail: 1 });
    fireEvent.click(buy, { detail: 2 });
    expect([balance(), owned().length]).toEqual([200, 2]);
  });

  it('телефон: второе касание того же места — не согласие и не новая покупка (CHE-265)', () => {
    setup(300);
    const tap = { detail: 1, clientX: 200, clientY: 600 };
    fireEvent.click(cardButton(), tap);
    fireEvent.click(buyButton(), { ...tap, clientY: 612 });
    fireEvent.mouseDown(document.querySelector('.scrim')!, tap);
    expect(screen.getByTestId('shop-confirm')).toBeTruthy();
    wait();
    fireEvent.click(buyButton(), tap);
    // Окно вернулось к списку, под пальцем снова «Случайный монстр».
    fireEvent.click(cardButton(), tap);
    expect(screen.queryByTestId('shop-confirm')).toBeNull();
    expect([balance(), owned().length]).toEqual([200, 2]);
  });

  it('«Отмена» и сразу снова «Случайный монстр» — новое решение, а не повтор (CHE-265)', () => {
    setup(100);
    fireEvent.click(cardButton(), { clientX: 200, clientY: 600 });
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }), { clientX: 90, clientY: 660 });
    fireEvent.click(cardButton(), { clientX: 200, clientY: 600 });
    expect(screen.getByTestId('shop-confirm')).toBeTruthy();
  });

  it('следующая покупка после нового подтверждения — отдельная операция (CHE-265)', () => {
    setup(300);
    for (const left of [200, 100]) {
      fireEvent.click(cardButton());
      fireEvent.click(buyButton());
      expect(balance()).toBe(left);
      wait();
    }
    expect(owned()).toHaveLength(3);
  });

  it('другая вкладка потратила мозги, событие не дошло: не списывает и говорит об этом (CHE-265)', () => {
    setup(100);
    fireEvent.click(cardButton());
    localStorage.setItem('chess.brains.v1', JSON.stringify({ state: { balance: 0, testGranted: 0, testUnknown: false }, version: 0 }));
    localStorage.setItem('chess.album', JSON.stringify({ state: { owned: [1, 2], unseen: true }, version: 1 }));
    fireEvent.click(buyButton());
    expect(screen.getByRole('alert').textContent).toBe('Покупка не прошла, мозги не списаны.');
    expect(screen.getByTestId('shop-confirm').textContent).toContain('Не хватает100');
    expect([balance(), owned()]).toEqual([0, [1, 2]]);
    // Мозги появились — действие снова доступно, старое сообщение ушло.
    act(() => useBrainStore.getState().addBrains(100));
    wait();
    fireEvent.click(buyButton());
    expect(screen.queryByRole('alert')).toBeNull();
    expect([balance(), owned().length]).toEqual([0, 3]);
  });

  it('99 мозгов: кнопка неактивна и видно, сколько ещё нужно', () => {
    setup(99);
    expect(cardButton().disabled).toBe(true);
    expect(card().textContent).toContain('Не хватает мозгов: нужно ещё 1\u00a0мозг');
    expect(buyMonster()).toBeNull();
    expect([balance(), owned()]).toEqual([99, [1]]);
    act(() => useBrainStore.getState().addBrains(1));
    expect(cardButton().disabled).toBe(false);
  });

  it('мозги потратили в другой вкладке, пока открыто подтверждение: купить нельзя', () => {
    setup(100);
    fireEvent.click(cardButton());
    act(() => useBrainStore.setState({ balance: 40 }));
    expect(buyButton().disabled).toBe(true);
    expect(screen.getByTestId('shop-confirm').textContent).toContain('Не хватает60');
  });

  it('гость: вместо покупки вход, после него — то же подтверждение', () => {
    localStorage.clear();
    __resetAuth();
    setup(100);
    expect(card().textContent).toContain('Нужен аккаунт');
    fireEvent.click(cardButton());
    expect(screen.queryByRole('button', { name: /Купить/ })).toBeNull();
    click('Войти');
    expect(useAccountDialog.getState()).toMatchObject({ view: 'auth', mode: 'login' });
    expect(buyMonster()).toBeNull();
    act(() => signIn(true));
    expect(buyMonster()).toBeNull();
    expect([balance(), owned()]).toEqual([100, [1]]);
    act(() => signIn());
    expect(buyButton().disabled).toBe(false);
  });

  it('в партии на телефоне вход открывается из шапки без плашки гостя', () => {
    render(<PhoneHead view="match" title="Против ИИ" />);
    act(() => useAccountDialog.getState().openAuth('login'));
    expect(screen.getByRole('dialog', { name: 'Войти' })).toBeTruthy();
  });

  it('все секретные собраны: не продаёт и не списывает, хотя монстры с условием ещё закрыты', () => {
    setup(500, [1, ...secret], [5, 10]);
    expect(owned().length).toBeLessThan(ALBUM.length);
    expect(cardButton().disabled).toBe(true);
    expect(cardButton().textContent).toBe('Все собраны');
    expect(card().textContent).toContain('Все доступные монстры собраны');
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
    fireEvent.click(cardButton());
    fireEvent.click(buyButton());
    expect(screen.getByTestId('album-reward').textContent).toContain('+50 Мозгов');
    expect(balance()).toBe(50);
  });
});

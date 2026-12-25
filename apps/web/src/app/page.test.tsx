import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/board/GameBoard', () => ({
  GameBoard: ({ orientation = 'w' }: { orientation?: string }) => <div data-testid="board-stub" data-orientation={orientation} />,
}));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const create = vi.fn();
vi.mock('@/features/online/createGame', () => ({ createOnlineGame: (...a: unknown[]) => create(...a) }));

import { useBoardStore } from '@/components/board/game/boardStore';
import { useAiStore } from '@/features/ai/aiStore';
import { DEFAULT_HOME, useHome } from '@/features/home/homeStore';
import HomePage from './page';

beforeEach(() => {
  localStorage.clear();
  push.mockReset();
  create.mockReset();
  useHome.setState(DEFAULT_HOME);
});

const radio = (name: string) => screen.getByRole('radio', { name });

describe('Главная', () => {
  it('доска и панель «Новая партия» с двумя режимами, по умолчанию — против ИИ, Пупсик', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { name: 'Новая партия' })).toBeInTheDocument();
    expect(screen.getByLabelText('Доска')).toContainElement(screen.getByTestId('board-stub'));
    expect(screen.getAllByRole('radio', { name: /Против ИИ|С другом по ссылке/ })).toHaveLength(2);
    expect(radio('Против ИИ')).toHaveAttribute('aria-checked', 'true');
    expect(radio('Пупсик')).toBeChecked();
    expect(screen.getByText('Только учится и часто ошибается.')).toBeInTheDocument();
  });

  it('«Чёрные» поворачивают доску; «Начать партию» стартует ИИ с выбранным уровнем и ведёт на /ai', () => {
    render(<HomePage />);
    fireEvent.click(radio('Профессор'));
    fireEvent.click(radio('Чёрные'));
    expect(screen.getByTestId('board-stub')).toHaveAttribute('data-orientation', 'b');
    fireEvent.click(screen.getByRole('button', { name: 'Начать партию' }));
    expect(useAiStore.getState()).toMatchObject({ phase: 'playing', level: 4, me: 'b' });
    expect(push).toHaveBeenCalledWith('/ai');
  });

  it('«С другом по ссылке»: создаёт партию и ведёт в лобби; ошибка — плашка и «Попробовать ещё раз»', async () => {
    create.mockResolvedValueOnce({ ok: false, error: 'Сервер недоступен.' }).mockResolvedValueOnce({ ok: true, id: 'g1' });
    render(<HomePage />);
    fireEvent.click(radio('С другом по ссылке'));
    fireEvent.click(radio('1+1'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Создать ссылку' })));
    expect(create).toHaveBeenCalledWith('random', { initialSec: 60, incrementSec: 1 });
    expect(screen.getByRole('alert')).toHaveTextContent('Не удалось создать ссылку');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Попробовать ещё раз' })));
    expect(push).toHaveBeenCalledWith('/play/g1');
  });

  it('выбор запоминается в localStorage', () => {
    render(<HomePage />);
    fireEvent.click(radio('С другом по ссылке'));
    expect(JSON.parse(localStorage.getItem('chess.home')!).state.mode).toBe('friend');
  });

  it('у игравших «на одном экране» выбран режим с ИИ, старые записи стёрты, остальные целы (CHE-222)', () => {
    const state = { ...DEFAULT_HOME, mode: 'local', level: 4, localPreset: '3+2' };
    localStorage.setItem('chess.home', JSON.stringify({ state, version: 1 }));
    localStorage.setItem('chess.local', '{"v":1,"preset":"3+2","moves":["e2e4"],"clock":null}');
    localStorage.setItem('chess.lastGame', '{"v":1,"mode":"local"}');
    localStorage.setItem('chess.ai', '{"v":1}');
    render(<HomePage />);
    expect(radio('Против ИИ')).toHaveAttribute('aria-checked', 'true');
    expect(radio('Профессор')).toBeChecked();
    expect(localStorage.getItem('chess.local')).toBeNull();
    expect(localStorage.getItem('chess.lastGame')).toBeNull();
    expect(localStorage.getItem('chess.ai')).not.toBeNull();
    expect(JSON.parse(localStorage.getItem('chess.home')!).state).not.toHaveProperty('localPreset');
  });

  it('ссылка «О проекте» (исходники Stockfish, GPLv3) видна на главной', () => {
    render(<HomePage />);
    expect(screen.getByRole('link', { name: 'О проекте' })).toHaveAttribute('href', '/about');
  });

  it('политика и условия открываются с главной (требование Google к входу)', () => {
    render(<HomePage />);
    expect(screen.getByRole('link', { name: 'Конфиденциальность' })).toHaveAttribute('href', '/privacy');
    expect(screen.getByRole('link', { name: 'Условия' })).toHaveAttribute('href', '/terms');
  });

  it('свободная доска (CHE-256): подсказка, после хода — очередь, история и кнопки; выбор цвета доску уже не крутит', () => {
    const { unmount } = render(<HomePage />);
    const click = (...squares: string[]) => act(() => squares.forEach((sq) => useBoardStore.getState().onSquare!(sq)));
    const button = (name: string) => screen.getByRole('button', { name });
    const bar = screen.getByRole('group', { name: 'Свободная доска' });
    expect(bar).toHaveTextContent('Пробуйте ходы за обе стороны');
    expect(screen.queryByRole('button', { name: 'Собрать фигуры' })).toBeNull();

    click('e2', 'e4');
    expect(bar).toHaveTextContent('Ход чёрных');
    expect(screen.getByRole('list', { name: 'История ходов' })).toHaveTextContent('1.e4');
    expect(button('Вперёд')).toBeDisabled();
    fireEvent.click(button('Назад'));
    expect(button('Назад')).toBeDisabled();
    expect(button('Вперёд')).toBeEnabled();
    fireEvent.click(radio('Чёрные'));
    expect(screen.getByTestId('board-stub')).toHaveAttribute('data-orientation', 'w');
    fireEvent.click(button('Перевернуть доску'));
    expect(screen.getByTestId('board-stub')).toHaveAttribute('data-orientation', 'b');

    fireEvent.click(button('Собрать фигуры'));
    expect(button('Вперёд')).toBeDisabled();
    fireEvent.click(button('Вернуть позицию'));
    expect(button('Вперёд')).toBeEnabled();

    unmount();
    expect(useBoardStore.getState()).toMatchObject({ onSquare: null, ply: 0 });
  });
});

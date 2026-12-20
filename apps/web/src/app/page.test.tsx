import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/components/board/GameBoard', () => ({
  GameBoard: ({ orientation = 'w' }: { orientation?: string }) => <div data-testid="board-stub" data-orientation={orientation} />,
}));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const create = vi.fn();
vi.mock('@/features/online/createGame', () => ({ createOnlineGame: (...a: unknown[]) => create(...a) }));

import { useAiStore } from '@/features/ai/aiStore';
import { DEFAULT_HOME, useHome } from '@/features/home/homeStore';
import { useLocalStore } from '@/features/local/localStore';
import HomePage from './page';

beforeEach(() => {
  localStorage.clear();
  push.mockReset();
  create.mockReset();
  useHome.setState(DEFAULT_HOME);
});

const radio = (name: string) => screen.getByRole('radio', { name });

describe('Главная', () => {
  it('доска и панель «Новая партия» с тремя режимами, по умолчанию — против ИИ, Подмастерье', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { name: 'Новая партия' })).toBeInTheDocument();
    expect(screen.getByLabelText('Доска')).toContainElement(screen.getByTestId('board-stub'));
    expect(screen.getAllByRole('radio', { name: /Против ИИ|С другом по ссылке|На одном экране/ })).toHaveLength(3);
    expect(radio('Против ИИ')).toHaveAttribute('aria-checked', 'true');
    expect(radio('Подмастерье')).toBeChecked();
    expect(screen.getByText('Знает основы, но зевает фигуры.')).toBeInTheDocument();
  });

  it('«Чёрные» поворачивают доску; «Начать партию» стартует ИИ с выбранным уровнем и ведёт на /ai', () => {
    render(<HomePage />);
    fireEvent.click(radio('Мастер'));
    fireEvent.click(radio('Чёрные'));
    expect(screen.getByTestId('board-stub')).toHaveAttribute('data-orientation', 'b');
    fireEvent.click(screen.getByRole('button', { name: 'Начать партию' }));
    expect(useAiStore.getState()).toMatchObject({ phase: 'playing', level: 4, me: 'b' });
    expect(push).toHaveBeenCalledWith('/ai');
  });

  it('«На одном экране» — время на партию и старт на /local', () => {
    render(<HomePage />);
    fireEvent.click(radio('На одном экране'));
    fireEvent.click(radio('3+2'));
    fireEvent.click(screen.getByRole('button', { name: 'Начать партию' }));
    expect(useLocalStore.getState()).toMatchObject({ phase: 'playing', preset: '3+2' });
    expect(push).toHaveBeenCalledWith('/local');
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
    fireEvent.click(radio('На одном экране'));
    expect(JSON.parse(localStorage.getItem('chess.home')!).state.mode).toBe('local');
  });

  it('ссылка «О проекте» (исходники Stockfish, GPLv3) видна на главной', () => {
    render(<HomePage />);
    expect(screen.getByRole('link', { name: 'О проекте' })).toHaveAttribute('href', '/about');
  });
});

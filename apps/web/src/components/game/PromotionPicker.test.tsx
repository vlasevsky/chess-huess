import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { PromotionBackdrop, PromotionPicker } from './PromotionPicker';

describe('PromotionPicker', () => {
  it('показывает 4 фигуры в порядке ферзь, ладья, слон, конь и отдаёт выбор', () => {
    const onPick = vi.fn();
    render(<PromotionPicker color="w" onPick={onPick} onCancel={vi.fn()} />);
    const names = screen.getAllByRole('button').map((b) => b.getAttribute('aria-label'));
    expect(names).toEqual(['Ферзь', 'Ладья', 'Слон', 'Конь']);
    expect(screen.getByRole('button', { name: 'Ферзь' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Конь' }));
    expect(onPick).toHaveBeenCalledWith('n');
  });

  it('Esc отменяет ход', () => {
    const onCancel = vi.fn();
    render(<PromotionPicker color="b" onPick={vi.fn()} onCancel={onCancel} />);
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
  });

  it('клик мимо меню (по затемнению) отменяет ход', () => {
    const onCancel = vi.fn();
    render(<PromotionBackdrop onCancel={onCancel} />);
    fireEvent.pointerDown(screen.getByTestId('promotion-backdrop'));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});

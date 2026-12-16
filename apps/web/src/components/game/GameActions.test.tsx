import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIRM_ARM_MS, CONFIRM_TIMEOUT_MS } from './ConfirmButton';
import { AgreeDrawButton, DrawOfferNotice, OfferDrawButton, ResignButton } from './GameActions';

describe('ResignButton — подтверждение в 2 клика', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('первый клик только просит подтвердить, второй сдаёт', () => {
    const onResign = vi.fn();
    render(<ResignButton onResign={onResign} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сдаться' }));
    expect(onResign).not.toHaveBeenCalled();
    const confirm = screen.getByRole('button', { name: 'Точно сдаться?' });
    act(() => vi.advanceTimersByTime(CONFIRM_ARM_MS));
    fireEvent.click(confirm);
    expect(onResign).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Сдаться' })).toBeInTheDocument();
  });

  it('случайный двойной клик не сдаёт партию', () => {
    const onResign = vi.fn();
    render(<ResignButton onResign={onResign} />);
    const btn = screen.getByRole('button', { name: 'Сдаться' });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onResign).not.toHaveBeenCalled();
  });

  it('без второго клика кнопка возвращается сама', () => {
    const onResign = vi.fn();
    render(<ResignButton onResign={onResign} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сдаться' }));
    act(() => vi.advanceTimersByTime(CONFIRM_TIMEOUT_MS));
    expect(screen.getByRole('button', { name: 'Сдаться' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сдаться' }));
    expect(onResign).not.toHaveBeenCalled();
  });

  it('Esc и уход фокуса отменяют подтверждение', () => {
    render(<ResignButton onResign={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сдаться' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Точно сдаться?' }), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Сдаться' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Сдаться' }));
    fireEvent.blur(screen.getByRole('button', { name: 'Точно сдаться?' }));
    expect(screen.getByRole('button', { name: 'Сдаться' })).toBeInTheDocument();
  });
});

describe('ничья', () => {
  it('онлайн: своё предложение блокирует кнопку', () => {
    const onOffer = vi.fn();
    const { rerender } = render(<OfferDrawButton offer={null} onOffer={onOffer} />);
    fireEvent.click(screen.getByRole('button', { name: 'Предложить ничью' }));
    expect(onOffer).toHaveBeenCalledTimes(1);
    rerender(<OfferDrawButton offer="mine" onOffer={onOffer} />);
    expect(screen.getByRole('button', { name: 'Ничья предложена' })).toBeDisabled();
  });

  it('онлайн: входящее предложение можно принять или отклонить', () => {
    const onAccept = vi.fn();
    const onDecline = vi.fn();
    render(<DrawOfferNotice onAccept={onAccept} onDecline={onDecline} />);
    expect(screen.getByRole('status')).toHaveTextContent('Соперник предлагает ничью');
    fireEvent.click(screen.getByRole('button', { name: 'Принять' }));
    fireEvent.click(screen.getByRole('button', { name: 'Отклонить' }));
    expect(onAccept).toHaveBeenCalledTimes(1);
    expect(onDecline).toHaveBeenCalledTimes(1);
  });

  it('вдвоём: ничья по согласию тоже в 2 клика', () => {
    vi.useFakeTimers();
    const onAgree = vi.fn();
    render(<AgreeDrawButton onAgree={onAgree} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ничья' }));
    expect(onAgree).not.toHaveBeenCalled();
    act(() => vi.advanceTimersByTime(CONFIRM_ARM_MS));
    fireEvent.click(screen.getByRole('button', { name: 'Оба согласны?' }));
    expect(onAgree).toHaveBeenCalledTimes(1);
    vi.useRealTimers();
  });
});

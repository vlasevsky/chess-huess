import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CONFIRM_ARM_MS, CONFIRM_TIMEOUT_MS } from './ConfirmButton';
import { AgreeDrawButton, DrawOfferNotice, OfferDrawButton, ResignButton } from './GameActions';

describe('ResignButton — вопрос «Вы уверены, что хотите сдаться?» (CHE-72)', () => {
  const Q = 'Вы уверены, что хотите сдаться?';
  const dialog = () => screen.getByRole('alertdialog', { name: Q });

  it('клик спрашивает, «Да» сдаёт и закрывает вопрос', () => {
    const onResign = vi.fn();
    render(<ResignButton onResign={onResign} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сдаться' }));
    expect(onResign).not.toHaveBeenCalled();
    expect(dialog()).toHaveTextContent('Партия будет засчитана как поражение.');
    fireEvent.click(screen.getByRole('button', { name: 'Да' }));
    expect(onResign).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('фокус сразу на «Нет»: случайный Enter не сдаёт партию', () => {
    const onResign = vi.fn();
    render(<ResignButton onResign={onResign} />);
    const trigger = screen.getByRole('button', { name: 'Сдаться' });
    trigger.focus();
    fireEvent.click(trigger);
    expect(screen.getByRole('button', { name: 'Нет' })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: 'Нет' }));
    expect(onResign).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('Esc и клик мимо — это «Нет»', () => {
    const onResign = vi.fn();
    render(<ResignButton onResign={onResign} />);
    fireEvent.click(screen.getByRole('button', { name: 'Сдаться' }));
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Сдаться' }));
    fireEvent.pointerDown(dialog().parentElement!);
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onResign).not.toHaveBeenCalled();
  });

  it('уточнение под вопросом задаёт режим; без кнопки (партия кончилась) вопрос закрывается', () => {
    const { rerender } = render(<ResignButton onResign={vi.fn()} detail="Сдаются чёрные" />);
    fireEvent.click(screen.getByRole('button', { name: 'Сдаться' }));
    expect(dialog()).toHaveTextContent('Сдаются чёрные');
    rerender(<ResignButton onResign={vi.fn()} detail="Сдаются чёрные" disabled />);
    expect(screen.queryByRole('alertdialog')).toBeNull();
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

describe('ConfirmButton — 2 клика (ничья вдвоём)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('случайный двойной клик не срабатывает', () => {
    const onAgree = vi.fn();
    render(<AgreeDrawButton onAgree={onAgree} />);
    const btn = screen.getByRole('button', { name: 'Ничья' });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(onAgree).not.toHaveBeenCalled();
  });

  it('без второго клика кнопка возвращается сама', () => {
    render(<AgreeDrawButton onAgree={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ничья' }));
    act(() => vi.advanceTimersByTime(CONFIRM_TIMEOUT_MS));
    expect(screen.getByRole('button', { name: 'Ничья' })).toBeInTheDocument();
  });

  it('Esc и уход фокуса отменяют подтверждение', () => {
    render(<AgreeDrawButton onAgree={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ничья' }));
    fireEvent.keyDown(screen.getByRole('button', { name: 'Оба согласны?' }), { key: 'Escape' });
    expect(screen.getByRole('button', { name: 'Ничья' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Ничья' }));
    fireEvent.blur(screen.getByRole('button', { name: 'Оба согласны?' }));
    expect(screen.getByRole('button', { name: 'Ничья' })).toBeInTheDocument();
  });
});

import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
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

  it('вдвоём (CHE-122): клик по «Ничья» открывает модалку «Вопрос» без смены текста кнопки; «Да» соглашается, «Нет» отменяет', () => {
    const onAgree = vi.fn();
    render(<AgreeDrawButton turn="w" onAgree={onAgree} />);
    const btn = screen.getByRole('button', { name: 'Ничья' });
    fireEvent.click(btn);
    expect(btn).toHaveTextContent('Ничья');
    expect(onAgree).not.toHaveBeenCalled();
    const dialog = screen.getByRole('alertdialog', { name: 'Белые предлагают ничью. Чёрные, согласны?' });
    expect(dialog).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Нет' }));
    expect(onAgree).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();

    fireEvent.click(btn);
    fireEvent.click(screen.getByRole('button', { name: 'Да' }));
    expect(onAgree).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('вдвоём (CHE-122): ход чёрных — спрашивает белых, Esc закрывает без автосброса', () => {
    const onAgree = vi.fn();
    render(<AgreeDrawButton turn="b" onAgree={onAgree} />);
    fireEvent.click(screen.getByRole('button', { name: 'Ничья' }));
    const dialog = screen.getByRole('alertdialog', { name: 'Чёрные предлагают ничью. Белые, согласны?' });
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(onAgree).not.toHaveBeenCalled();
  });
});

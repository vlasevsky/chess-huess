import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AgreeDrawButton, DrawOfferNotice, OfferDrawButton, ResignButton } from './GameActions';

describe('ResignButton — вопрос «Сдаться?» (CHE-72, CHE-267)', () => {
  const dialog = () => screen.getByRole('alertdialog', { name: 'Сдаться?' });
  const inDialog = (name: string) => within(dialog()).getByRole('button', { name });
  const setup = () => {
    const onResign = vi.fn();
    render(<ResignButton onResign={onResign} />);
    const trigger = screen.getByRole('button', { name: 'Сдаться' });
    trigger.focus();
    fireEvent.click(trigger);
    return { onResign, trigger };
  };

  it('«Сдаться» в окне сдаёт один раз, даже при двойном нажатии, и закрывает вопрос', () => {
    const { onResign } = setup();
    expect(onResign).not.toHaveBeenCalled();
    expect(dialog()).toHaveAccessibleDescription('Партия будет засчитана как поражение.');
    const yes = inDialog('Сдаться');
    fireEvent.click(yes);
    fireEvent.click(yes);
    expect(onResign).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('alertdialog')).toBeNull();
  });

  it('подписи — текст в разметке, картинки только украшают', () => {
    setup();
    expect(inDialog('Продолжить игру')).toHaveTextContent('Продолжить игру');
    expect(inDialog('Сдаться')).toHaveTextContent('Сдаться');
    expect(within(dialog()).queryByRole('img')).toBeNull();
  });

  it('фокус сразу на «Продолжить игру»: случайный Enter не сдаёт партию', () => {
    const { onResign, trigger } = setup();
    expect(inDialog('Продолжить игру')).toHaveFocus();
    fireEvent.click(inDialog('Продолжить игру'));
    expect(onResign).not.toHaveBeenCalled();
    expect(screen.queryByRole('alertdialog')).toBeNull();
    expect(trigger).toHaveFocus();
  });

  it('Esc, крестик и клик мимо возвращают в партию', () => {
    const { onResign, trigger } = setup();
    fireEvent.keyDown(dialog(), { key: 'Escape' });
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(trigger);
    fireEvent.click(inDialog('Закрыть'));
    expect(screen.queryByRole('alertdialog')).toBeNull();
    fireEvent.click(trigger);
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
    fireEvent.click(screen.getByRole('button', { name: 'Ничья' }));
    expect(onOffer).toHaveBeenCalledTimes(1);
    rerender(<OfferDrawButton offer="mine" onOffer={onOffer} />);
    expect(screen.getByRole('button', { name: 'Предложено' })).toBeDisabled();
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

'use client';

import type { Promotion } from '@chess/chess-core';
import type { Color } from '@chess/contract';
import { useEffect, useRef } from 'react';

export const PROMOTION_PIECES: readonly Promotion[] = ['q', 'r', 'b', 'n'];

export const PIECE_NAMES: Record<Promotion, string> = { q: 'Ферзь', r: 'Ладья', b: 'Слон', n: 'Конь' };

const GLYPHS: Record<Color, Record<Promotion, string>> = {
  w: { q: '♕', r: '♖', b: '♗', n: '♘' },
  b: { q: '♛', r: '♜', b: '♝', n: '♞' },
};

/**
 * Компактное меню превращения (UX/UI §4): 4 фигуры. Esc отменяет ход.
 * Положение над клеткой задаёт сцена; клик мимо ловит PromotionBackdrop.
 */
export function PromotionPicker({
  color,
  onPick,
  onCancel,
}: {
  color: Color;
  onPick: (piece: Promotion) => void;
  onCancel: () => void;
}) {
  const first = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    first.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div className={`promo ${color}`} role="dialog" aria-modal="true" aria-label="Превращение пешки">
      {PROMOTION_PIECES.map((p, i) => (
        <button
          key={p}
          ref={i === 0 ? first : undefined}
          type="button"
          className="promo-piece"
          aria-label={PIECE_NAMES[p]}
          title={PIECE_NAMES[p]}
          onClick={() => onPick(p)}
        >
          <span aria-hidden>{GLYPHS[color][p]}</span>
        </button>
      ))}
    </div>
  );
}

/** Затемнение под меню превращения: блокирует остальные клики, клик по нему отменяет ход. */
export function PromotionBackdrop({ onCancel }: { onCancel: () => void }) {
  return (
    <div
      className="promo-backdrop"
      data-testid="promotion-backdrop"
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }}
    />
  );
}

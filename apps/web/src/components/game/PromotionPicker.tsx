'use client';

import type { Promotion } from '@chess/chess-core';
import type { Color } from '@chess/contract';
import { useEffect, useRef } from 'react';
import { trapFocus } from '@/components/ui/focusTrap';

export const PROMOTION_PIECES: readonly Promotion[] = ['q', 'r', 'b', 'n'];

export const PIECE_NAMES: Record<Promotion, string> = { q: 'Ферзь', r: 'Ладья', b: 'Слон', n: 'Конь' };

const GLYPHS: Record<Color, Record<Promotion, string>> = {
  w: { q: '♕', r: '♖', b: '♗', n: '♘' },
  b: { q: '♛', r: '♜', b: '♝', n: '♞' },
};

/**
 * Компактное меню превращения (UX/UI §4): 4 фигуры колонкой. Esc отменяет ход, стрелки двигают фокус.
 * Положение над клеткой задаёт доска; клик мимо ловит PromotionBackdrop.
 * `pieceSrc` — картинки фигур из темы; без него — глифы.
 */
export function PromotionPicker({
  color,
  onPick,
  onCancel,
  pieceSrc,
}: {
  color: Color;
  onPick: (piece: Promotion) => void;
  onCancel: () => void;
  pieceSrc?: (piece: Promotion) => string;
}) {
  const first = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);

  useEffect(() => {
    first.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
      if (e.key === 'Tab') trapFocus(e, menu.current);
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        const buttons = [...(menu.current?.querySelectorAll('button') ?? [])];
        const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
        const next = buttons[(i + (e.key === 'ArrowDown' ? 1 : buttons.length - 1)) % buttons.length];
        next?.focus();
        e.preventDefault();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onCancel]);

  return (
    <div ref={menu} className={`promo ${color}`} role="dialog" aria-modal="true" aria-label="Превращение пешки">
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
          {pieceSrc ? (
            <img src={pieceSrc(p)} alt="" draggable={false} />
          ) : (
            <span aria-hidden>{GLYPHS[color][p]}</span>
          )}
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

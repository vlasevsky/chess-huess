'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

/** Сколько ждём второго клика, прежде чем кнопка вернётся в исходное состояние. */
export const CONFIRM_TIMEOUT_MS = 3000;
/** Второй клик раньше этого — скорее случайный двойной клик, его игнорируем. */
export const CONFIRM_ARM_MS = 300;

/**
 * Действие в 2 клика (UX/UI §3.3): первый клик превращает кнопку в «подтвердить»,
 * второй выполняет. Без второго клика кнопка сама возвращается через 3 с или по Esc.
 */
export function ConfirmButton({
  label,
  confirmLabel,
  onConfirm,
  disabled = false,
  danger = false,
  icon,
}: {
  label: string;
  confirmLabel: string;
  onConfirm: () => void;
  disabled?: boolean;
  danger?: boolean;
  /** Значок перед подписью (флажок у «Сдаться»). */
  icon?: ReactNode;
}) {
  const [armedAt, setArmedAt] = useState<number | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const confirming = armedAt !== null && !disabled;

  useEffect(() => {
    if (!confirming) return;
    timer.current = window.setTimeout(() => setArmedAt(null), CONFIRM_TIMEOUT_MS);
    return () => window.clearTimeout(timer.current);
  }, [confirming]);

  const click = () => {
    if (!confirming) {
      setArmedAt(Date.now());
      return;
    }
    if (Date.now() - armedAt! < CONFIRM_ARM_MS) return;
    setArmedAt(null);
    onConfirm();
  };

  return (
    <button
      type="button"
      className={`btn confirm-btn${danger ? ' danger' : ''}${confirming ? ' confirming armed' : ''}`}
      disabled={disabled}
      aria-live="polite"
      onClick={click}
      onKeyDown={(e) => {
        if (e.key === 'Escape') setArmedAt(null);
      }}
      onBlur={() => setArmedAt(null)}
    >
      {icon}
      {confirming ? confirmLabel : label}
    </button>
  );
}

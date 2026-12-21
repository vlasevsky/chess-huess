'use client';

import { useEffect } from 'react';
import { create } from 'zustand';

interface HistoryViewState {
  /** null — живая позиция; 0..total-1 — просматриваемый прошлый полуход. */
  viewPly: number | null;
  view: (ply: number, totalPlies: number) => void;
  step: (delta: -1 | 1, totalPlies: number) => void;
  backToLive: () => void;
}

export const useHistoryView = create<HistoryViewState>((set, get) => ({
  viewPly: null,
  view: (ply, totalPlies) => {
    if (totalPlies <= 0 || ply >= totalPlies) {
      set({ viewPly: null });
      return;
    }
    set({ viewPly: Math.max(0, ply) });
  },
  step: (delta, totalPlies) => {
    if (totalPlies <= 0) {
      set({ viewPly: null });
      return;
    }
    const cur = get().viewPly;
    if (cur === null) {
      if (delta < 0) set({ viewPly: Math.max(0, totalPlies - 1) });
      return;
    }
    const next = cur + delta;
    if (next >= totalPlies) set({ viewPly: null });
    else set({ viewPly: Math.max(0, next) });
  },
  backToLive: () => {
    if (get().viewPly !== null) set({ viewPly: null });
  },
}));

/**
 * Сброс просмотра истории при приходе нового хода или выключении режима (конец партии / разбор)
 * и навигация стрелками ← / → / Esc (CHE-109).
 */
export function useHistoryControls(totalPlies: number, enabled: boolean) {
  useEffect(() => {
    useHistoryView.getState().backToLive();
  }, [totalPlies, enabled]);

  useEffect(() => {
    if (!enabled || totalPlies <= 0) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (document.querySelector('[aria-modal="true"]')) return;
      const t = e.target;
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]')) return;
      const s = useHistoryView.getState();
      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        s.step(-1, totalPlies);
      } else if (e.key === 'ArrowRight' && s.viewPly !== null) {
        e.preventDefault();
        s.step(1, totalPlies);
      } else if ((e.key === 'Escape' || e.key === 'End') && s.viewPly !== null) {
        e.preventDefault();
        s.backToLive();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [totalPlies, enabled]);
}

/** Плашка над доской во время просмотра прошлых ходов (CHE-109). */
export function HistoryBanner() {
  const viewPly = useHistoryView((s) => s.viewPly);
  if (viewPly === null) return null;
  const label = viewPly === 0 ? 'Вы смотрите начало партии' : `Вы смотрите ход ${Math.ceil(viewPly / 2)}`;
  return (
    <div className="banner history-banner" role="status" data-testid="history-banner">
      <span>{label}</span>
      <button type="button" className="btn gold history-back" onClick={() => useHistoryView.getState().backToLive()}>
        Вернуться
      </button>
    </div>
  );
}

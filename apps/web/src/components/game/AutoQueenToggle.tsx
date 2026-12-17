'use client';

import { useSettings } from '@/features/settings/settingsStore';

/** Временный переключатель «Автоферзь», пока нет модалки настроек (UX/UI §6). */
export function AutoQueenToggle() {
  const on = useSettings((s) => s.autoQueen);
  return (
    <label className="setting-toggle">
      <input type="checkbox" checked={on} onChange={(e) => useSettings.getState().setAutoQueen(e.target.checked)} />
      Сразу превращать пешку в ферзя
    </label>
  );
}

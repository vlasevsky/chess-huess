'use client';

import { useSettings } from '@/features/settings/settingsStore';

/** Звук вкл/выкл в шапке. */
export function SoundButton() {
  const sound = useSettings((s) => s.sound);
  return (
    <button
      type="button"
      className={`sound-btn${sound ? '' : ' muted'}`}
      aria-label={sound ? 'Выключить звук' : 'Включить звук'}
      aria-pressed={!sound}
      title={sound ? 'Выключить звук' : 'Включить звук'}
      onClick={() => useSettings.getState().setSound(!sound)}
    >
      <svg viewBox="0 0 24 24" width={18} height={18} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d="M11 5L6 9H2v6h4l5 4V5z" />
        {sound ? (
          <>
            <path d="M15.5 8.5a5 5 0 0 1 0 7" />
            <path d="M19 5a10 10 0 0 1 0 14" />
          </>
        ) : (
          <>
            <line x1="22" y1="9" x2="16" y2="15" />
            <line x1="16" y1="9" x2="22" y2="15" />
          </>
        )}
      </svg>
    </button>
  );
}

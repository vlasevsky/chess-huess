'use client';

import { SoundIcon, SoundOffIcon } from '@/components/ui/icons';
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
      {sound ? <SoundIcon size={20} /> : <SoundOffIcon size={20} />}
    </button>
  );
}

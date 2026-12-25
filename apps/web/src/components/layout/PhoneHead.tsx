'use client';

import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { AccountDialogs } from '@/components/account/AccountDialogs';
import { ConfirmDialog } from '@/components/game/GameActions';
import { BackIcon } from '@/components/ui/icons';
import type { PhoneScreen } from './AppShell';
import { SoundButton } from './SoundButton';

/** Шапка партии и разбора на телефоне (CHE-245): «Назад», режим, звук. Мозгов, друзей и истории здесь нет. */
export function PhoneHead({ title, onBack, leaveNote }: PhoneScreen) {
  const router = useRouter();
  const [asking, setAsking] = useState(false);
  const home = () => router.push('/');
  return (
    <header className="ph-head">
      <button type="button" className="ph-head-btn" aria-label="Назад" onClick={onBack ?? (leaveNote ? () => setAsking(true) : home)}>
        <BackIcon size={24} />
      </button>
      <h1 className="ph-head-title">{title}</h1>
      <SoundButton />
      {/* Плашки гостя, которая рисует эти окна, здесь нет, а вход открывают и отсюда: из магазина мозгов (CHE-261). */}
      <AccountDialogs />
      {asking && leaveNote && (
        <ConfirmDialog
          title="Выйти из партии?"
          detail={leaveNote}
          yesLabel="Выйти"
          noLabel="Остаться"
          onYes={home}
          onNo={() => setAsking(false)}
        />
      )}
    </header>
  );
}

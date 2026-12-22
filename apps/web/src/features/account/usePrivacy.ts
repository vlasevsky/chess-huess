import type { PrivacySettings } from '@chess/contract';
import { useCallback, useEffect, useRef, useState } from 'react';
import { api } from '@/features/online/api';
import { accountError } from './errors';

/** Настройки приватности. Выбор виден сразу, ответ сервера его подтверждает; не вышло — возвращаем прежний. */
export function usePrivacy() {
  const [settings, setSettings] = useState<PrivacySettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [note, setNote] = useState<{ error: boolean; text: string } | null>(null);
  const alive = useRef(true);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      const s = await api.privacy();
      if (alive.current) setSettings(s);
    } catch {
      if (alive.current) setFailed(true);
    }
  }, []);

  useEffect(() => {
    alive.current = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- загрузка при открытии экрана
    void load();
    return () => {
      alive.current = false;
    };
  }, [load]);

  const change = async (patch: Partial<PrivacySettings>) => {
    if (!settings || saving) return;
    const before = settings;
    setSettings({ ...before, ...patch });
    setSaving(true);
    setNote(null);
    try {
      const saved = await api.updatePrivacy(patch);
      if (!alive.current) return;
      setSettings(saved);
      setNote({ error: false, text: 'Сохранено' });
    } catch (e) {
      if (!alive.current) return;
      setSettings(before);
      setNote({ error: true, text: accountError(e) });
    } finally {
      if (alive.current) setSaving(false);
    }
  };

  return { settings, failed, saving, note, load, change };
}

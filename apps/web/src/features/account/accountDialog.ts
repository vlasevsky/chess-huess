import { create } from 'zustand';

export type AuthMode = 'login' | 'register';

/** Какая модалка открыта: профиль или вход. Открыть её можно с любого экрана, рисует `AccountDialogs`. */
interface AccountDialogState {
  view: 'profile' | 'auth' | null;
  mode: AuthMode;
  /** Вход открыли из профиля: профиль с несохранёнными правками ждёт под ним (CHE-275). */
  overProfile: boolean;
  /** Аккаунт только что создан: профиль встречает и показывает имя для друзей. */
  welcome: boolean;
  /** Набранные почта и имя: окно закрыли случайно — при новом открытии они на месте. Пароль не храним. */
  draft: { email: string; username: string };
  setDraft: (draft: Partial<AccountDialogState['draft']>) => void;
  openProfile: (opts?: { welcome?: boolean }) => void;
  openAuth: (mode?: AuthMode) => void;
  /** Закрывает верхнее окно: из входа — обратно в профиль, если пришли из него. */
  close: () => void;
  closeAll: () => void;
}

export const useAccountDialog = create<AccountDialogState>((set) => ({
  view: null,
  mode: 'login',
  overProfile: false,
  welcome: false,
  draft: { email: '', username: '' },
  setDraft: (draft) => set((s) => ({ draft: { ...s.draft, ...draft } })),
  openProfile: ({ welcome = false } = {}) => set({ view: 'profile', welcome, overProfile: false }),
  openAuth: (mode = 'login') => set((s) => ({ view: 'auth', mode, welcome: false, overProfile: s.view === 'profile' || (s.view === 'auth' && s.overProfile) })),
  close: () => set((s) => ({ view: s.view === 'auth' && s.overProfile ? 'profile' : null, welcome: false, overProfile: false })),
  closeAll: () => set({ view: null, welcome: false, overProfile: false }),
}));

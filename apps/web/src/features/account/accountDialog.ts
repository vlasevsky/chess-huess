import { create } from 'zustand';

export type AuthMode = 'login' | 'register';

/** Какая модалка открыта: профиль или вход. Открыть её можно с любого экрана, рисует `AccountDialogs`. */
interface AccountDialogState {
  view: 'profile' | 'auth' | null;
  mode: AuthMode;
  /** Аккаунт только что создан: профиль встречает и показывает имя для друзей. */
  welcome: boolean;
  /** Набранные почта и имя: окно закрыли случайно — при новом открытии они на месте. Пароль не храним. */
  draft: { email: string; username: string };
  setDraft: (draft: Partial<AccountDialogState['draft']>) => void;
  openProfile: (opts?: { welcome?: boolean }) => void;
  openAuth: (mode?: AuthMode) => void;
  close: () => void;
}

export const useAccountDialog = create<AccountDialogState>((set) => ({
  view: null,
  mode: 'login',
  welcome: false,
  draft: { email: '', username: '' },
  setDraft: (draft) => set((s) => ({ draft: { ...s.draft, ...draft } })),
  openProfile: ({ welcome = false } = {}) => set({ view: 'profile', welcome }),
  openAuth: (mode = 'login') => set({ view: 'auth', mode, welcome: false }),
  close: () => set({ view: null, welcome: false }),
}));

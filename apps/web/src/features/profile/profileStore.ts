import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { cleanName, DEFAULT_AVATAR, isAvatarId, nameError, randomGuestName, type GuestProfile } from './profile';

interface ProfileState extends GuestProfile {
  setProfile: (p: GuestProfile) => void;
}

export const PROFILE_KEY = 'chess.profile';

export const useProfile = create<ProfileState>()(
  persist(
    (set) => ({
      displayName: randomGuestName(),
      avatar: DEFAULT_AVATAR,
      setProfile: ({ displayName, avatar }) => set({ displayName: cleanName(displayName), avatar }),
    }),
    {
      name: PROFILE_KEY,
      version: 1,
      storage: createJSONStorage(() => localStorage),
      partialize: (s): GuestProfile => ({ displayName: s.displayName, avatar: s.avatar }),
      // Битые значения из localStorage не пускаем: остаются значения по умолчанию.
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<GuestProfile>;
        return {
          ...current,
          ...(typeof p.displayName === 'string' && !nameError(p.displayName) ? { displayName: cleanName(p.displayName) } : {}),
          ...(isAvatarId(p.avatar) ? { avatar: p.avatar } : {}),
        };
      },
      // Первый визит: случайный ник сразу пишем в localStorage, чтобы он не менялся при перезагрузке.
      onRehydrateStorage: () => () => {
        queueMicrotask(() => {
          if (typeof localStorage !== 'undefined' && !localStorage.getItem(PROFILE_KEY)) useProfile.setState({});
        });
      },
    },
  ),
);

export const getProfile = (): GuestProfile => {
  const { displayName, avatar } = useProfile.getState();
  return { displayName, avatar };
};

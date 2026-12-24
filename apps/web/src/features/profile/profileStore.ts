import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useAlbumStore } from '@/features/album/albumStore';
// Раньше записи профиля: по ней стартовый баланс отличает прежнего игрока от нового (CHE-242).
import '@/features/shop/brainStore';
import { cleanName, DEFAULT_AVATAR, isAvatar, nameError, randomGuestName, type GuestProfile } from './profile';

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
          ...(isAvatar(p.avatar) ? { avatar: p.avatar } : {}),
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

// Монстр на аватаре всегда открыт в альбоме: аватар, выбранный до CHE-181 или на другом устройстве, не пропадает.
const keepWorn = ({ avatar }: GuestProfile) => useAlbumStore.getState().keep(avatar);
keepWorn(useProfile.getState());
useProfile.subscribe(keepWorn);

export const getProfile = (): GuestProfile => {
  const { displayName, avatar } = useProfile.getState();
  return { displayName, avatar };
};

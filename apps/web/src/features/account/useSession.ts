import { useSyncExternalStore } from 'react';
import { getSession, subscribeSession, type Session } from '@/features/online/api';

const SERVER: Session = { status: 'none', profile: null };

/** Кто сейчас играет: гость, аккаунт или аккаунт с истёкшей сессией. */
export const useSession = (): Session => useSyncExternalStore(subscribeSession, getSession, () => SERVER);

'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { useSession } from '@/features/account/useSession';
import { startFriends, useFriends } from '@/features/friends/friendStore';
import { playChallengeSound } from '@/features/sound/sounds';

/** Личный канал и переход в принятую партию. Живёт в корневой раскладке: соединение одно на все страницы. */
export function FriendsHost() {
  const session = useSession();
  const account = session.status === 'account' ? session.profile.id : null;
  const openGame = useFriends((s) => s.openGame);
  const router = useRouter();

  useEffect(() => (account ? startFriends(account) : undefined), [account]);

  // Звук — один раз на вызов, даже если список перечитали.
  const rung = useRef(new Set<string>());
  useEffect(
    () =>
      useFriends.subscribe((s) => {
        const fresh = s.data.challenges.filter((c) => c.to.id === s.playerId && !rung.current.has(c.id));
        for (const c of fresh) rung.current.add(c.id);
        if (fresh.length > 0) playChallengeSound();
      }),
    [],
  );

  useEffect(() => {
    if (!openGame) return;
    router.push(`/play/${openGame}`);
    useFriends.getState().gameOpened();
  }, [openGame, router]);

  return null;
}

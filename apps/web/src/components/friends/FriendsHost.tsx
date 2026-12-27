'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { watchKeyboard } from '@/components/ui/keyboard';
import { useSession } from '@/features/account/useSession';
import { startFriends, useFriends } from '@/features/friends/friendStore';
import { api } from '@/features/online/api';
import { useOnlineStore } from '@/features/online/onlineStore';
import { handleProgressEvent, loadAccountProgress } from '@/features/progress/progressSync';
import { startRated, useRated } from '@/features/rated/ratedStore';
import { playChallengeSound } from '@/features/sound/sounds';

/** Личный канал, переход в принятую или найденную партию и экранная клавиатура. Живёт в корневой раскладке: один на все страницы. */
export function FriendsHost() {
  const session = useSession();
  const account = session.status === 'account' ? session.profile.id : null;
  const openGame = useFriends((s) => s.openGame);
  const router = useRouter();

  useEffect(watchKeyboard, []);

  useEffect(() => {
    if (!account) return;
    const stopRated = startRated(account);
    const rated = useRated.getState();
    const stopFriends = startFriends(account, {
      onEvent: (e) => {
        rated.handleEvent(e);
        handleProgressEvent(e);
      },
      onStatus: rated.setSocket,
      onConnected: () => {
        void rated.refresh();
        void loadAccountProgress({ force: true });
      },
    });
    return () => {
      stopFriends();
      stopRated();
    };
  }, [account]);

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

  const ratedGame = useRated((s) => s.openGame);
  useEffect(() => {
    if (!ratedGame) return;
    router.push(`/play/${ratedGame}`);
    useRated.getState().gameOpened();
  }, [ratedGame, router]);

  // Партия закончилась в этой вкладке: звать в неё больше некуда.
  const rated = useRef<string | null>(null);
  const finishedSynced = useRef<string | null>(null);
  useEffect(
    () =>
      useOnlineStore.subscribe((s) => {
        if (s.phase !== 'over' || !s.game) return;
        useRated.getState().forgetGame(s.game.id);
        // Рейтинг в профиле этой вкладки ещё старый.
        if (s.game.ratingChange && rated.current !== s.game.id) {
          rated.current = s.game.id;
          void api.fetchMe().catch(() => {});
        }
        if (finishedSynced.current !== s.game.id) {
          finishedSynced.current = s.game.id;
          void loadAccountProgress({ force: true });
        }
      }),
    [],
  );

  return null;
}

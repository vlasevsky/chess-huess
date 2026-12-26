'use client';

import type { Color } from '@chess/contract';
import { useEffect } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { PlayerPlate } from '@/components/game/Match';
import { useMaterial } from '@/components/game/Material';
import { AppShell } from '@/components/layout/AppShell';
import { BackIcon } from '@/components/ui/icons';
import { useTabTitle } from '@/features/about/useTabTitle';
import { useSession } from '@/features/account/useSession';
import { useReviewFen, useReviewScene, useReviewScreen } from '@/features/review/hooks';
import { buildReviewGame } from '@/features/review/model';
import { ReviewBoardLayer, ReviewPanel } from '@/features/review/Review';
import { useReviewStore } from '@/features/review/reviewStore';
import { ownServerId, type HistoryEntry } from './historyStore';

function useHistoryReviewPlates(entry: HistoryEntry, own: boolean) {
  const fen = useReviewFen(entry.initialFen);
  const material = useMaterial(fen, entry.initialFen);
  const oppColor: Color = entry.me === 'w' ? 'b' : 'w';
  const opp = oppColor === 'w' ? entry.white : entry.black;
  const mine = entry.me === 'w' ? entry.white : entry.black;
  const oppAvatar = typeof opp.avatar === 'object' ? 'ai' : opp.avatar;
  const oppAiLevel = typeof opp.avatar === 'object' ? opp.avatar.aiLevel : undefined;
  const myAvatar = typeof mine.avatar === 'object' ? 'ai' : mine.avatar;
  const myAiLevel = typeof mine.avatar === 'object' ? mine.avatar.aiLevel : undefined;
  return {
    top: (
      <PlayerPlate
        avatar={oppAvatar}
        aiLevel={oppAiLevel}
        name={opp.name}
        active={false}
        color={oppColor}
        material={material}
        pos="top"
      />
    ),
    bottom: (
      <PlayerPlate
        avatar={myAvatar}
        aiLevel={myAiLevel}
        name={mine.name}
        tag={own ? 'Вы' : undefined}
        active={false}
        color={entry.me}
        material={material}
        pos="bottom"
      />
    ),
  };
}

/** Разбор партии из истории на той же доске. */
export function HistoryReview({ entry, own = true, onBack }: { entry: HistoryEntry; /** `false` — партия из чужого профиля. */ own?: boolean; onBack: () => void }) {
  useReviewScene();
  useTabTitle('Разбор партии');

  useEffect(() => {
    const game = buildReviewGame(`hist-${entry.id}`, entry.ucis, entry.result, entry.endReason, entry.initialFen);
    const store = useReviewStore.getState();
    store.prepare(game);
    store.openReview();
    return () => {
      useReviewStore.getState().reset();
    };
  }, [entry]);

  const plates = useHistoryReviewPlates(entry, own);
  const { status: sessionStatus } = useSession();
  const serverShareId =
    own &&
    !entry.foreignTo &&
    !entry.rejected &&
    (entry.mode === 'online' || sessionStatus === 'account')
      ? ownServerId(entry)
      : null;

  const phone = useReviewScreen(onBack);

  return (
    <AppShell
      phone={phone}
      board={
        <>
          <GameBoard orientation={entry.me} />
          <ReviewBoardLayer />
        </>
      }
      top={plates.top}
      bottom={plates.bottom}
      panelLabel="Разбор партии из истории"
      panel={
        <ReviewPanel
          players={{
            w: { name: entry.white.name, avatar: entry.white.avatar },
            b: { name: entry.black.name, avatar: entry.black.avatar },
          }}
          me={entry.me}
          own={own}
          shareGameId={serverShareId}
          meta={entry.meta}
          ratingChange={entry.ratingChange}
          actions={
            <button type="button" className="btn block" onClick={onBack}>
              <BackIcon />
              К истории партий
            </button>
          }
        />
      }
    />
  );
}

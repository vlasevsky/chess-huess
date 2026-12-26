'use client';

import { AI_LEVEL_NAMES, timeControlLabel, type Color, type SharedGameReview } from '@chess/contract';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { PlayerPlate, movesMeta } from '@/components/game/Match';
import { useMaterial } from '@/components/game/Material';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { FlipIcon } from '@/components/ui/icons';
import { useTabTitle } from '@/features/about/useTabTitle';
import { api, errorCode } from '@/features/online/api';
import { useReviewFen, useReviewScene, useReviewScreen } from './hooks';
import { buildReviewGame } from './model';
import type { ReviewPlayer } from './parts';
import { ReviewBoardLayer, ReviewPanel } from './Review';
import { useReviewStore } from './reviewStore';

type LoadState =
  | { kind: 'loading' }
  | { kind: 'ready'; review: SharedGameReview }
  | { kind: 'unavailable' }
  | { kind: 'network' };

function reviewPlayers(r: SharedGameReview): Record<Color, ReviewPlayer> {
  const side = (c: Color): ReviewPlayer => {
    const p = c === 'w' ? r.white : r.black;
    if (p) return { name: p.displayName || (c === 'w' ? 'Белые' : 'Чёрные'), avatar: p.avatar };
    if (r.mode === 'vs_ai' && r.aiLevel) return { name: AI_LEVEL_NAMES[r.aiLevel], avatar: { aiLevel: r.aiLevel } };
    return { name: c === 'w' ? 'Белые' : 'Чёрные', avatar: c === 'w' ? 1 : 2 };
  };
  return { w: side('w'), b: side('b') };
}

/** Публичная страница разбора партии по ссылке (только для чтения, без авторизации, CHE-248). */
export function SharedReviewScreen({ token }: { token: string }) {
  const [state, setState] = useState<LoadState>({ kind: 'loading' });
  const [orientation, setOrientation] = useState<Color>('w');

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      const review = await api.getSharedReview(token);
      setState({ kind: 'ready', review });
    } catch (e) {
      const code = errorCode(e);
      if (code === 'not_found') setState({ kind: 'unavailable' });
      else setState({ kind: 'network' });
    }
  }, [token]);

  useEffect(() => {
    const id = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(id);
  }, [load]);

  if (state.kind === 'ready') {
    return (
      <ReadySharedReview
        token={token}
        review={state.review}
        orientation={orientation}
        onFlip={() => setOrientation((o) => (o === 'w' ? 'b' : 'w'))}
      />
    );
  }

  return <SharedReviewFallback state={state} onRetry={() => void load()} />;
}

function SharedReviewFallback({ state, onRetry }: { state: Exclude<LoadState, { kind: 'ready' }>; onRetry: () => void }) {
  useTabTitle(state.kind === 'loading' ? 'Загрузка разбора' : 'Разбор недоступен');
  return (
    <AppShell
      boardRole="decor"
      panelLabel="Разбор партии по ссылке"
      board={<GameBoard orientation="w" />}
      panel={
        <>
          <PanelBody>
            {state.kind === 'loading' ? (
              <div className="rv-status" role="status" data-testid="shared-review-loading">
                <span className="spin" aria-hidden />
                <span>Загружаем партию для разбора…</span>
              </div>
            ) : state.kind === 'unavailable' ? (
              <div className="link-error" role="alert" data-testid="shared-review-unavailable">
                <h1 className="h2">Ссылка на разбор недоступна</h1>
                <p>Владелец закрыл доступ к этой партии или ссылка указана с ошибкой.</p>
              </div>
            ) : (
              <div className="link-error" role="alert" data-testid="shared-review-network">
                <h1 className="h2">Не удалось загрузить разбор</h1>
                <p>Сервер не ответил. Проверьте интернет и попробуйте ещё раз.</p>
              </div>
            )}
          </PanelBody>
          <PanelFoot>
            {state.kind === 'network' && (
              <button type="button" className="btn primary block" onClick={onRetry}>
                Повторить
              </button>
            )}
            <Link className={`btn${state.kind === 'network' ? ' ghost' : ' primary'} block`} href="/">
              На главную
            </Link>
          </PanelFoot>
        </>
      }
    />
  );
}

function ReadySharedReview({
  token,
  review,
  orientation,
  onFlip,
}: {
  token: string;
  review: SharedGameReview;
  orientation: Color;
  onFlip: () => void;
}) {
  useReviewScene();
  const players = reviewPlayers(review);
  useTabTitle(`Разбор: ${players.w.name} — ${players.b.name}`);

  useEffect(() => {
    const game = buildReviewGame(`shared-${token}`, review.moves, review.result, review.endReason, review.initialFen);
    const store = useReviewStore.getState();
    store.prepare(game);
    store.openReview();
    return () => {
      useReviewStore.getState().reset();
    };
  }, [token, review]);

  const fen = useReviewFen(review.initialFen);
  const material = useMaterial(fen, review.initialFen);
  const topColor: Color = orientation === 'w' ? 'b' : 'w';
  const bottomColor: Color = orientation;
  const plateOf = (c: Color, pos: 'top' | 'bottom') => {
    const p = players[c];
    const avatar = p.avatar !== null && typeof p.avatar === 'object' ? 'ai' : p.avatar;
    const aiLevel = p.avatar !== null && typeof p.avatar === 'object' ? p.avatar.aiLevel : undefined;
    const rawPlayer = c === 'w' ? review.white : review.black;
    return (
      <PlayerPlate
        avatar={avatar}
        aiLevel={aiLevel}
        name={p.name}
        rating={review.rated && rawPlayer?.rating != null ? { rating: rawPlayer.rating } : undefined}
        active={false}
        color={c}
        material={material}
        pos={pos}
      />
    );
  };

  const control = review.timeControl ? timeControlLabel(review.timeControl) : 'Без лимита';
  const meta = movesMeta(review.moves.length, control);
  const phone = useReviewScreen();

  return (
    <AppShell
      phone={phone}
      board={
        <>
          <GameBoard orientation={orientation} />
          <ReviewBoardLayer />
        </>
      }
      top={plateOf(topColor, 'top')}
      bottom={plateOf(bottomColor, 'bottom')}
      panelLabel="Разбор партии по ссылке"
      panel={
        <ReviewPanel
          players={players}
          me={null}
          own={false}
          shareGameId={null}
          meta={meta}
          ratingChange={review.ratingChange}
          actions={
            <div className="row">
              <button type="button" className="btn" onClick={onFlip} aria-label="Перевернуть доску" title="Перевернуть доску">
                <FlipIcon />
                Перевернуть
              </button>
              <Link className="btn" href="/">
                Сыграть партию
              </Link>
            </div>
          }
        />
      }
    />
  );
}

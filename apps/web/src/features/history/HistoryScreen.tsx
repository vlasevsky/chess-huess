'use client';

import type { Color } from '@chess/contract';
import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
import { PlayerPlate } from '@/components/game/Match';
import { useMaterial } from '@/components/game/Material';
import { AppShell, PanelBody, PanelFoot } from '@/components/layout/AppShell';
import { BackIcon } from '@/components/ui/icons';
import {
  clearHistory,
  getHistorySnapshot,
  getServerHistorySnapshot,
  subscribeHistory,
  type HistoryEntry,
} from './historyStore';
import { buildReviewGame } from '@/features/review/model';
import { useReviewFen, useReviewScene } from '@/features/review/hooks';
import { ReviewBoardLayer, ReviewPanel } from '@/features/review/Review';
import { useReviewStore } from '@/features/review/reviewStore';

function outcomeOf(entry: HistoryEntry): { label: string; cls: 'win' | 'loss' | 'draw' } {
  if (entry.result === '1/2-1/2') return { label: 'Ничья', cls: 'draw' };
  const won = (entry.result === '1-0' && entry.me === 'w') || (entry.result === '0-1' && entry.me === 'b');
  return won ? { label: 'Победа', cls: 'win' } : { label: 'Поражение', cls: 'loss' };
}

function formatDate(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function useHistoryReviewPlates(entry: HistoryEntry) {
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
        tag="вы"
        active={false}
        color={entry.me}
        material={material}
        pos="bottom"
      />
    ),
  };
}

function HistoryReviewView({ entry, onBack }: { entry: HistoryEntry; onBack: () => void }) {
  useReviewScene();

  useEffect(() => {
    const game = buildReviewGame(`hist-${entry.id}`, entry.ucis, entry.result, entry.endReason, entry.initialFen);
    const store = useReviewStore.getState();
    store.prepare(game);
    store.openReview();
    return () => {
      useReviewStore.getState().reset();
    };
  }, [entry]);

  const plates = useHistoryReviewPlates(entry);

  return (
    <AppShell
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
          meta={entry.meta}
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

/** Экран «История партий»: список сыгранных игр, клик сразу открывает полноценный разбор партии. */
export function HistoryScreen() {
  const entries = useSyncExternalStore(subscribeHistory, getHistorySnapshot, getServerHistorySnapshot);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);

  useEffect(() => {
    if (selected) return;
    const board = useBoardStore.getState();
    board.setOnSquare(null);
    board.loadMoves([]);
  }, [selected]);

  if (selected) {
    return <HistoryReviewView entry={selected} onBack={() => setSelected(null)} />;
  }

  return (
    <AppShell
      board={<GameBoard orientation="w" />}
      panelLabel="История партий"
      panel={
        <>
          <PanelBody>
            <Link className="back" href="/">
              <BackIcon />
              Новая партия
            </Link>
            <div>
              <h1 className="h2">История партий</h1>
              <p className="lede">Нажмите на любую партию, чтобы сразу открыть её разбор.</p>
            </div>
            {entries.length === 0 ? (
              <div className="notice" role="status">
                <div>
                  <b>Сыгранных партий пока нет</b>
                  <p>Завершённые партии против ИИ и с друзьями автоматически сохраняются здесь.</p>
                </div>
              </div>
            ) : (
              <ul className="hist-list" data-testid="history-list">
                {entries.map((e) => {
                  const out = outcomeOf(e);
                  const opp = e.me === 'w' ? e.black : e.white;
                  return (
                    <li key={e.id}>
                      <button type="button" className="hist-item" onClick={() => setSelected(e)}>
                        <span className={`hist-res ${out.cls}`}>{out.label}</span>
                        <div className="hist-main">
                          <b>
                            {e.mode === 'ai' ? 'ИИ · ' : ''}
                            {opp.name}
                          </b>
                          <small>
                            {e.opening ? `${e.opening} · ` : ''}
                            {e.meta} · {formatDate(e.playedAt)}
                          </small>
                        </div>
                        <span className="hist-go" aria-hidden>
                          ›
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </PanelBody>
          <PanelFoot>
            {entries.length > 0 && (
              <button type="button" className="btn ghost block" onClick={() => clearHistory()}>
                Очистить историю
              </button>
            )}
            <Link className="btn primary block" href="/">
              На главную
            </Link>
          </PanelFoot>
        </>
      }
    />
  );
}

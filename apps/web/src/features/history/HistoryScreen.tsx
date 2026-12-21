'use client';

import Link from 'next/link';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { GameBoard } from '@/components/board/GameBoard';
import { useBoardStore } from '@/components/board/game/boardStore';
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
import { useReviewScene } from '@/features/review/hooks';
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

/** Экран «История партий»: список сыгранных игр, клик сразу открывает полноценный разбор партии. */
export function HistoryScreen() {
  const entries = useSyncExternalStore(subscribeHistory, getHistorySnapshot, getServerHistorySnapshot);
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  useReviewScene();

  useEffect(() => {
    if (!selected) {
      useReviewStore.getState().reset();
      const board = useBoardStore.getState();
      board.setOnSquare(null);
      board.loadMoves([]);
    }
    return () => {
      useReviewStore.getState().reset();
    };
  }, [selected]);

  const openEntry = (entry: HistoryEntry) => {
    const game = buildReviewGame(`hist-${entry.id}`, entry.ucis, entry.result, entry.endReason, entry.initialFen);
    useReviewStore.getState().prepare(game);
    useReviewStore.getState().openReview();
    setSelected(entry);
  };

  const closeReview = () => {
    useReviewStore.getState().reset();
    setSelected(null);
  };

  if (selected) {
    return (
      <AppShell
        board={
          <>
            <GameBoard orientation={selected.me} />
            <ReviewBoardLayer />
          </>
        }
        panelLabel="Разбор партии из истории"
        panel={
          <ReviewPanel
            players={{
              w: { name: selected.white.name, avatar: selected.white.avatar },
              b: { name: selected.black.name, avatar: selected.black.avatar },
            }}
            me={selected.me}
            meta={selected.meta}
            actions={
              <button type="button" className="btn block" onClick={closeReview}>
                <BackIcon />
                К истории партий
              </button>
            }
          />
        }
      />
    );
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
                      <button type="button" className="hist-item" onClick={() => openEntry(e)}>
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

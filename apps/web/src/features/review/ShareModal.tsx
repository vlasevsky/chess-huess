'use client';

import type { Color } from '@chess/contract';
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { trapFocus } from '@/components/ui/focusTrap';
import { CheckIcon, CloseIcon, CopyIcon, DownloadIcon } from '@/components/ui/icons';
import { cardFileName } from './model';
import type { ReviewPlayer } from './parts';
import { ShareCard } from './ShareCard';
import { CARD_W, canCopyImage, copyImage, downloadBlob, renderCardPng } from './sharePng';

/** Сколько «✓ Скопировано» держится на кнопке. */
export const COPIED_MS = 2000;

type CopyState = 'idle' | 'copied' | 'failed';

/**
 * Модалка «Поделиться карточкой» (docs/design/review.md): слева превью карточки, справа
 * формат и кнопки «Скачать PNG» и «Скопировать». Esc, клик по фону и ✕ закрывают её.
 */
export function ShareModal({ players, meta, onClose }: { players: Record<Color, ReviewPlayer>; meta: string; onClose: () => void }) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const png = useRef<Promise<Blob> | null>(null);
  const [date] = useState(() => new Date());
  const [scale, setScale] = useState(0.5);
  const [copy, setCopy] = useState<CopyState>('idle');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const copyable = useState(canCopyImage)[0];

  // Превью — та же карточка 1080×1350, уменьшенная под высоту окна.
  useLayoutEffect(() => {
    const el = prevRef.current;
    if (!el) return;
    const fit = () => setScale((el.clientWidth || CARD_W / 2) / CARD_W);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>('.btn.gold')?.focus();
  }, []);

  useEffect(() => {
    if (copy === 'idle') return;
    const id = window.setTimeout(() => setCopy('idle'), COPIED_MS);
    return () => window.clearTimeout(id);
  }, [copy]);

  /** PNG рисуется один раз на открытие модалки и переиспользуется обеими кнопками. */
  const getPng = (): Promise<Blob> => {
    if (!png.current) {
      const node = cardRef.current;
      png.current = node ? renderCardPng(node) : Promise.reject(new Error('Нет карточки'));
      png.current.catch(() => {
        png.current = null;
      });
    }
    return png.current;
  };

  const download = async () => {
    setBusy(true);
    setFailed(false);
    try {
      downloadBlob(await getPng(), cardFileName(date));
    } catch (e) {
      console.error('Карточка не сохранилась', e);
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const copyPng = async () => {
    try {
      await copyImage(getPng());
      setCopy('copied');
    } catch (e) {
      console.error('Карточка не скопировалась', e);
      setCopy('failed');
    }
  };

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
    if (e.key === 'Tab') trapFocus(e, dialogRef.current);
  };

  return createPortal(
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="modal share-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
        <div className="share-prev" ref={prevRef}>
          <div className="share-scale" style={{ transform: `scale(${scale})` }}>
            <ShareCard ref={cardRef} players={players} meta={meta} date={date} />
          </div>
        </div>
        <div className="share-side">
          <div className="top">
            <div>
              <h2 className="h2" id={titleId}>
                Карточка итогов
              </h2>
              <p className="fmt">PNG · 1080 × 1350</p>
            </div>
            <button type="button" className="x" aria-label="Закрыть" onClick={onClose}>
              <CloseIcon />
            </button>
          </div>
          <ul>
            <li>Точность и титулы обоих игроков</li>
            <li>Главный ход каждого</li>
            <li>График перелома</li>
          </ul>
          <div className="acts">
            {failed && (
              <p className="err" role="alert">
                Не получилось сохранить картинку. Попробуйте ещё раз.
              </p>
            )}
            <button type="button" className="btn gold block" disabled={busy} onClick={() => void download()}>
              <DownloadIcon />
              Скачать PNG
            </button>
            {copyable && (
              <button type="button" className={`btn block${copy === 'copied' ? ' done' : ''}`} onClick={() => void copyPng()}>
                {copy === 'copied' ? <CheckIcon /> : <CopyIcon />}
                {copy === 'copied' ? 'Скопировано' : copy === 'failed' ? 'Не удалось скопировать' : 'Скопировать'}
              </button>
            )}
            <span className="visually-hidden" aria-live="polite">
              {copy === 'copied' ? 'Карточка скопирована' : ''}
            </span>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

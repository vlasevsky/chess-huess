'use client';

import type { Color } from '@chess/contract';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { trapFocus } from '@/components/ui/focusTrap';
import { CheckIcon, CloseIcon, CopyIcon, ShareIcon } from '@/components/ui/icons';
import { cardFileName } from './model';
import type { ReviewPlayer } from './parts';
import { ShareCard } from './ShareCard';
import { CARD_W, canCopyImage, canShareImage, copyImage, renderCardPng, shareImage } from './sharePng';

/** Сколько «✓ Скопировано» держится на кнопке. */
export const COPIED_MS = 2000;
/** Картинку рисуем после появления окна: отрисовка занимает поток и дёргала бы анимацию. */
export const RENDER_DELAY_MS = 260;

const isTouch = () => typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;

/**
 * Окно «Поделиться карточкой» (docs/design/review.md): карточка и «Скопировать». На телефоне
 * и там, где копировать нельзя, — системное «Поделиться». Превью — сама готовая картинка, её
 * можно сохранить из меню браузера. Esc, клик по фону и ✕ закрывают окно.
 */
export function ShareModal({
  players,
  meta,
  text,
  onClose,
}: {
  players: Record<Color, ReviewPlayer>;
  meta: string;
  /** Текст, который уходит вместе с картинкой. */
  text: string | null;
  onClose: () => void;
}) {
  const titleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const prevRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const png = useRef<Promise<Blob> | null>(null);
  const [scale, setScale] = useState(0.5);
  const [src, setSrc] = useState<string | null>(null);
  const [renderFailed, setRenderFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const [can] = useState(() => ({ copy: canCopyImage(), share: canShareImage(), touch: isTouch() }));
  const showShare = can.share && (can.touch || !can.copy || actionFailed);

  // Карточка 1080×1350, уменьшенная под ширину превью.
  useLayoutEffect(() => {
    const el = prevRef.current;
    if (!el) return;
    const fit = () => setScale((el.clientWidth || CARD_W / 2) / CARD_W);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
  }, []);

  useEffect(() => {
    const el = dialogRef.current;
    (el?.querySelector<HTMLElement>('.share-acts .btn') ?? el?.querySelector<HTMLElement>('.x'))?.focus();
  }, []);

  useEffect(() => {
    if (!copied) return;
    const id = window.setTimeout(() => setCopied(false), COPIED_MS);
    return () => window.clearTimeout(id);
  }, [copied]);

  /** PNG рисуется один раз на открытие окна: он и превью, и то, что уходит в буфер или меню. */
  const getPng = useCallback((): Promise<Blob> => {
    if (!png.current) {
      const node = cardRef.current;
      const p = node ? renderCardPng(node) : Promise.reject(new Error('Нет карточки'));
      png.current = p;
      p.then(
        (blob) => {
          setRenderFailed(false);
          if (dialogRef.current) setSrc(URL.createObjectURL(blob));
        },
        (e) => {
          console.error('Карточка не отрисовалась', e);
          png.current = null;
          setRenderFailed(true);
        },
      );
    }
    return png.current;
  }, []);

  useEffect(() => {
    const id = window.setTimeout(() => void getPng().catch(() => {}), RENDER_DELAY_MS);
    return () => window.clearTimeout(id);
  }, [getPng]);

  useEffect(() => (src ? () => URL.revokeObjectURL(src) : undefined), [src]);

  const run = async (action: () => Promise<void>) => {
    setActionFailed(false);
    try {
      await action();
    } catch (e) {
      console.error('Карточкой не поделились', e);
      setActionFailed(true);
    }
  };
  const copy = () =>
    run(async () => {
      await copyImage(getPng());
      setCopied(true);
    });
  const share = () => run(() => shareImage(getPng(), cardFileName(new Date()), text));

  const onKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      onClose();
    }
    if (e.key === 'Tab') trapFocus(e, dialogRef.current);
  };

  const saveHint = can.touch ? 'Удерживайте карточку, чтобы сохранить её.' : 'Нажмите на карточку правой кнопкой, чтобы сохранить или скопировать её.';
  const note = renderFailed
    ? 'Не получилось нарисовать картинку.'
    : actionFailed
      ? `Не получилось. ${saveHint}`
      : !can.copy && !showShare
        ? saveHint
        : null;
  // Главная кнопка на телефоне — «Поделиться», на компьютере — «Скопировать».
  const shareFirst = showShare && (can.touch || !can.copy);

  return createPortal(
    <div className="scrim" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div ref={dialogRef} className="modal share-modal" role="dialog" aria-modal="true" aria-labelledby={titleId} onKeyDown={onKeyDown}>
        <div className="share-head">
          <h2 className="h2" id={titleId}>
            Карточка итогов
          </h2>
          <button type="button" className="x" aria-label="Закрыть" onClick={onClose}>
            <CloseIcon />
          </button>
        </div>
        <div className="share-prev" ref={prevRef}>
          <div className="share-scale" style={{ transform: `scale(${scale})` }}>
            <ShareCard ref={cardRef} players={players} meta={meta} />
          </div>
          {src && <img className="share-png" src={src} alt="" data-testid="share-png" />}
        </div>
        {note && (
          <p className="share-note" role={renderFailed || actionFailed ? 'alert' : undefined}>
            {note}
          </p>
        )}
        {(showShare || can.copy || renderFailed) && (
          <div className="share-acts">
            {shareFirst && (
              <button type="button" className="btn primary" onClick={() => void share()}>
                <ShareIcon />
                Поделиться
              </button>
            )}
            {can.copy && (
              <button type="button" className={`btn${shareFirst ? '' : ' primary'}${copied ? ' done' : ''}`} onClick={() => void copy()}>
                {copied ? <CheckIcon /> : <CopyIcon />}
                {copied ? 'Скопировано' : 'Скопировать'}
              </button>
            )}
            {showShare && !shareFirst && (
              <button type="button" className="btn" onClick={() => void share()}>
                <ShareIcon />
                Поделиться
              </button>
            )}
            {renderFailed && !can.copy && !showShare && (
              <button type="button" className="btn primary" onClick={() => void getPng().catch(() => {})}>
                Повторить
              </button>
            )}
          </div>
        )}
        <span className="visually-hidden" aria-live="polite">
          {copied ? 'Карточка скопирована' : ''}
        </span>
      </div>
    </div>,
    document.body,
  );
}

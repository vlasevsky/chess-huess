'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Modal, ModalClose, ModalTitle } from '@/components/ui/Modal';
import { CheckIcon, DownloadIcon, ShareIcon } from '@/components/ui/icons';
import { cardFileName } from './model';
import { ShareCard, type ShareCardProps } from './ShareCard';
import { CARD_W, canCopyImage, canShareImage, copyImage, downloadImage, renderCardPng, shareImage } from './sharePng';

/** Сколько «✓ Скопировано» держится на кнопке. */
export const COPIED_MS = 2000;
/** Картинку рисуем после появления окна: отрисовка занимает поток и дёргала бы анимацию. */
export const RENDER_DELAY_MS = 260;

/**
 * Окно карточки итогов (docs/design/review.md): карточка во всё окно, под ней «Поделиться» и «Скачать».
 * «Поделиться» — системное меню, а где его нет — картинка в буфер. Превью — сама готовая картинка.
 */
export function ShareModal({
  text,
  onClose,
  ...card
}: ShareCardProps & {
  /** Текст, который уходит вместе с картинкой. */
  text: string | null;
  onClose: () => void;
}) {
  const prevRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const png = useRef<Promise<Blob> | null>(null);
  const [scale, setScale] = useState(0.5);
  const [src, setSrc] = useState<string | null>(null);
  const [renderFailed, setRenderFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  const [actionFailed, setActionFailed] = useState(false);
  const [can] = useState(() => ({ copy: canCopyImage(), share: canShareImage() }));
  const showShare = can.share || can.copy;

  // Карточка 1080×1350, уменьшенная под ширину превью.
  useLayoutEffect(() => {
    const el = prevRef.current;
    if (!el) return;
    const fit = () => setScale((el.clientWidth || CARD_W / 2) / CARD_W);
    fit();
    window.addEventListener('resize', fit);
    return () => window.removeEventListener('resize', fit);
    // Строка с ошибкой уменьшает карточку.
  }, [renderFailed, actionFailed]);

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
          if (cardRef.current) setSrc(URL.createObjectURL(blob));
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
  const fileName = () => cardFileName(new Date());
  const copy = async () => {
    await copyImage(getPng());
    setCopied(true);
  };
  const share = () =>
    run(async () => {
      if (!can.share) return copy();
      try {
        await shareImage(getPng(), fileName(), text);
      } catch (e) {
        if (!can.copy) throw e;
        await copy();
      }
    });
  const download = () => run(async () => downloadImage(await getPng(), fileName()));

  const note = renderFailed
    ? 'Не получилось нарисовать картинку. Попробуйте ещё раз.'
    : actionFailed
      ? 'Не получилось. Сохраните карточку через «Скачать».'
      : null;

  return (
    <Modal className="modal share-modal" onClose={onClose}>
      <div className="share-head">
        <ModalTitle hidden>Карточка итогов</ModalTitle>
        <ModalClose />
      </div>
      <div className="share-prev" ref={prevRef}>
        <div className="share-scale" style={{ transform: `scale(${scale})` }}>
          <ShareCard ref={cardRef} {...card} />
        </div>
        {src && <img className="share-png" src={src} alt="" data-testid="share-png" />}
      </div>
      {note && (
        <p className="share-note" role="alert">
          {note}
        </p>
      )}
      <div className="share-acts">
        {showShare && (
          <button type="button" className="btn primary" onClick={() => void share()}>
            {copied ? <CheckIcon /> : <ShareIcon />}
            {copied ? 'Скопировано' : 'Поделиться'}
          </button>
        )}
        <button type="button" className={`btn${showShare ? '' : ' primary'}`} onClick={() => void download()}>
          <DownloadIcon />
          Скачать
        </button>
      </div>
      <span className="visually-hidden" aria-live="polite">
        {copied ? 'Карточка скопирована' : ''}
      </span>
    </Modal>
  );
}

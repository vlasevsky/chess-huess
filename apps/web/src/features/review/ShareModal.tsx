'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Modal, ModalClose, ModalTitle } from '@/components/ui/Modal';
import { CheckIcon, DownloadIcon, LinkIcon, ShareIcon } from '@/components/ui/icons';
import { api, errorCode } from '@/features/online/api';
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
  shareGameId = null,
  onClose,
  ...card
}: ShareCardProps & {
  /** Текст, который уходит вместе с картинкой. */
  text: string | null;
  /** Идентификатор партии на сервере, если владелец может включить публичную ссылку на разбор (CHE-248). */
  shareGameId?: string | null;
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
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  const [linkCopied, setLinkCopied] = useState(false);
  const [linkNotice, setLinkNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);
  const [can] = useState(() => ({ copy: canCopyImage(), share: canShareImage() }));
  const showShare = can.share || can.copy;

  // Узнаём, открыта ли уже ссылка на разбор; ничего не публикуем автоматически (CHE-248).
  useEffect(() => {
    if (!shareGameId) return;
    let alive = true;
    void api
      .getReviewShare(shareGameId)
      .then((res) => {
        if (alive) setShareToken(res.token);
      })
      .catch(() => {
        // Не мешаем карточке итогов, если сервер временно недоступен.
      });
    return () => {
      alive = false;
    };
  }, [shareGameId]);

  useEffect(() => {
    if (!linkCopied) return;
    const id = window.setTimeout(() => setLinkCopied(false), COPIED_MS);
    return () => window.clearTimeout(id);
  }, [linkCopied]);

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

  /** Явно включает доступ к разбору и копирует публичную ссылку `/review/{token}` (CHE-248). */
  const copyReviewLink = async () => {
    if (!shareGameId || linkBusy) return;
    setLinkBusy(true);
    setLinkNotice(null);
    try {
      const res = await api.enableReviewShare(shareGameId);
      if (!res.token) throw new Error('no_token');
      setShareToken(res.token);
      const url = `${window.location.origin}/review/${res.token}`;
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        setLinkCopied(true);
        setLinkNotice({ kind: 'ok', text: 'Ссылка на разбор скопирована. Открыть её сможет любой, у кого она есть.' });
      } else {
        setLinkNotice({ kind: 'ok', text: `Ссылка открыта: ${url}` });
      }
    } catch (e) {
      const code = errorCode(e);
      setLinkNotice({
        kind: 'err',
        text:
          code === 'not_found'
            ? 'Партия ещё сохраняется на сервер — попробуйте через пару секунд.'
            : 'Не удалось создать ссылку на разбор. Проверьте интернет и повторите.',
      });
    } finally {
      setLinkBusy(false);
    }
  };

  /** Отзывает публичную ссылку: старая ссылка сразу перестаёт открываться (CHE-248). */
  const revokeReviewLink = async () => {
    if (!shareGameId || linkBusy) return;
    setLinkBusy(true);
    setLinkNotice(null);
    try {
      await api.revokeReviewShare(shareGameId);
      setShareToken(null);
      setLinkCopied(false);
      setLinkNotice({ kind: 'ok', text: 'Доступ по ссылке закрыт. Старая ссылка больше не работает.' });
    } catch {
      setLinkNotice({ kind: 'err', text: 'Не удалось отозвать ссылку. Попробуйте ещё раз.' });
    } finally {
      setLinkBusy(false);
    }
  };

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
      {linkNotice && (
        <p
          className={`share-link-msg${linkNotice.kind === 'err' ? ' err' : ''}`}
          role={linkNotice.kind === 'err' ? 'alert' : 'status'}
          data-testid="share-link-notice"
        >
          {linkNotice.text}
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
        {shareGameId && (
          <button
            type="button"
            className="btn share-link-btn"
            disabled={linkBusy}
            aria-busy={linkBusy || undefined}
            aria-label={linkCopied ? 'Ссылка на разбор скопирована' : 'Скопировать ссылку на разбор'}
            title="Скопировать ссылку на разбор"
            data-testid="share-review-link"
            onClick={() => void copyReviewLink()}
          >
            {linkCopied ? <CheckIcon size={20} /> : <LinkIcon size={20} />}
          </button>
        )}
      </div>
      {shareGameId && shareToken && (
        <div className="share-link-bar" data-testid="share-link-bar">
          <span>Доступ по ссылке открыт</span>
          <button
            type="button"
            className="link-btn"
            disabled={linkBusy}
            data-testid="revoke-review-link"
            onClick={() => void revokeReviewLink()}
          >
            Отозвать ссылку
          </button>
        </div>
      )}
      <span className="visually-hidden" aria-live="polite">
        {copied ? 'Карточка скопирована' : linkCopied ? 'Ссылка на разбор скопирована' : ''}
      </span>
    </Modal>
  );
}

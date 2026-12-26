import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { SharedGameReview } from '@chess/contract';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('html-to-image', () => ({ toBlob: vi.fn(() => Promise.resolve(new Blob(['png'], { type: 'image/png' }))) }));

import { ApiRequestError, api } from '@/features/online/api';
import { ReviewPanel } from './Review';
import { sharedReviewTexts } from './reviewSharePreview';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';
import { SharedReviewScreen } from './SharedReviewScreen';
import { SCHOLAR, scholarAnalysis, scholarGame } from './testing';

const PLAYERS = { w: { name: 'Ночная Сова', avatar: 1 as const }, b: { name: 'Тихий Филин', avatar: 3 as const } };

const SHARED_REVIEW: SharedGameReview = {
  mode: 'online',
  initialFen: 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1',
  result: '1-0',
  endReason: 'checkmate',
  timeControl: { initialSec: 300, incrementSec: 0 },
  aiLevel: null,
  rated: false,
  ratingChange: null,
  finishedAt: '2026-12-26T12:00:00Z',
  white: { displayName: 'Ночная Сова', avatar: 1, rating: null },
  black: { displayName: 'Тихий Филин', avatar: 3, rating: null },
  moves: [...SCHOLAR],
};

beforeEach(() => {
  const g = scholarGame();
  setReviewAnalyzer(() => Promise.resolve(scholarAnalysis(g)));
  URL.createObjectURL = vi.fn(() => 'blob:card');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  useReviewStore.getState().reset();
  setReviewAnalyzer(null);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('публичная ссылка на разбор (CHE-248)', () => {
  it('русское превью ссылки для мессенджеров и фолбэк при недоступной ссылке', () => {
    const ok = sharedReviewTexts(SHARED_REVIEW);
    expect(ok.title).toBe('Разбор партии: Ночная Сова — Тихий Филин');
    expect(ok.description).toContain('Победа белых');
    expect(ok.description).toContain('мат');
    expect(ok.description).toContain('5+0');

    const miss = sharedReviewTexts(null);
    expect(miss.title).toContain('Разбор партии');
    expect(miss.description).toContain('ChessBerry');
  });

  it('ShareModal: ничего не публикует по умолчанию; клик включает, копирует и даёт отозвать ссылку', async () => {
    const getShare = vi.spyOn(api, 'getReviewShare').mockResolvedValue({ token: null, enabledAt: null });
    const enableShare = vi
      .spyOn(api, 'enableReviewShare')
      .mockResolvedValue({ token: 'AbCdEf1234567890', enabledAt: '2026-12-26T12:00:00Z' });
    const revokeShare = vi.spyOn(api, 'revokeReviewShare').mockResolvedValue({ token: null, enabledAt: null });
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });

    const g = scholarGame();
    useReviewStore.getState().prepare(g);
    await act(async () => {});
    act(() => useReviewStore.getState().openReview());

    render(<ReviewPanel players={PLAYERS} me="w" shareGameId="game-123" meta="4 хода · 5+0" actions={null} />);
    fireEvent.click(screen.getByRole('tab', { name: 'По ходам' }));
    fireEvent.click(screen.getByRole('button', { name: /Поделиться карточкой/ }));

    await waitFor(() => expect(getShare).toHaveBeenCalledWith('game-123'));
    expect(enableShare).not.toHaveBeenCalled();
    expect(screen.queryByTestId('share-link-bar')).toBeNull();

    // Явное включение и копирование ссылки.
    await act(async () => {
      fireEvent.click(screen.getByTestId('share-review-link'));
    });
    expect(enableShare).toHaveBeenCalledWith('game-123');
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/review/AbCdEf1234567890`);
    expect(screen.getByTestId('share-link-bar')).toHaveTextContent('Доступ по ссылке открыт');

    // Отзыв ссылки.
    await act(async () => {
      fireEvent.click(screen.getByTestId('revoke-review-link'));
    });
    expect(revokeShare).toHaveBeenCalledWith('game-123');
    expect(screen.queryByTestId('share-link-bar')).toBeNull();
    expect(screen.getByTestId('share-link-notice')).toHaveTextContent('Доступ по ссылке закрыт');
  });

  it('ShareModal без shareGameId (партия только в браузере) не показывает кнопку ссылки', async () => {
    const g = scholarGame();
    useReviewStore.getState().prepare(g);
    await act(async () => {});
    act(() => useReviewStore.getState().openReview());

    render(<ReviewPanel players={PLAYERS} me="w" meta="4 хода · 5+0" actions={null} />);
    fireEvent.click(screen.getByRole('tab', { name: 'По ходам' }));
    fireEvent.click(screen.getByRole('button', { name: /Поделиться карточкой/ }));

    expect(screen.queryByTestId('share-review-link')).toBeNull();
  });

  it('SharedReviewScreen: гость открывает разбор только для чтения, а отозванная ссылка даёт русское сообщение', async () => {
    const getShared = vi.spyOn(api, 'getSharedReview').mockResolvedValueOnce(SHARED_REVIEW);
    const { unmount } = render(<SharedReviewScreen token="AbCdEf1234567890" />);

    await waitFor(() => expect(screen.getByRole('heading', { name: 'Разбор партии' })).toBeInTheDocument());
    expect(getShared).toHaveBeenCalledWith('AbCdEf1234567890');
    expect(screen.getByText('Победа белых')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Перевернуть доску' })).toBeInTheDocument();
    expect(screen.queryByTestId('share-review-link')).toBeNull();
    unmount();

    getShared.mockRejectedValueOnce(new ApiRequestError(404, 'not_found', 'Not found'));
    render(<SharedReviewScreen token="revokedToken1234" />);
    await waitFor(() => expect(screen.getByTestId('shared-review-unavailable')).toBeInTheDocument());
    expect(screen.getByText('Ссылка на разбор недоступна')).toBeInTheDocument();
  });
});

import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toBlob = vi.fn<(node: HTMLElement, opts: object) => Promise<Blob | null>>();
vi.mock('html-to-image', () => ({ toBlob: (node: HTMLElement, opts: object) => toBlob(node, opts) }));

import { ReviewPanel } from './Review';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';
import { COPIED_MS, RENDER_DELAY_MS } from './ShareModal';
import { scholarAnalysis, scholarGame } from './testing';

const PLAYERS = { w: { name: 'Игрок #482', avatar: 1 as const }, b: { name: 'Чародей', avatar: 'ai' as const } };
const png = new Blob(['png'], { type: 'image/png' });

class FakeClipboardItem {
  constructor(public items: Record<string, Promise<Blob>>) {}
}
const write = vi.fn<(items: FakeClipboardItem[]) => Promise<void>>();

beforeEach(() => {
  toBlob.mockReset().mockResolvedValue(png);
  write.mockReset().mockResolvedValue();
  const g = scholarGame();
  setReviewAnalyzer(() => Promise.resolve(scholarAnalysis(g)));
  URL.createObjectURL = vi.fn(() => 'blob:card');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  useReviewStore.getState().reset();
  setReviewAnalyzer(null);
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function openShare() {
  useReviewStore.getState().prepare(scholarGame());
  await act(async () => {});
  act(() => useReviewStore.getState().openReview());
  render(<ReviewPanel players={PLAYERS} me="w" meta="4 хода" actions={null} />);
  fireEvent.click(screen.getByRole('tab', { name: 'По ходам' }));
  fireEvent.click(screen.getByRole('button', { name: /Поделиться карточкой/ }));
  return screen.getByRole('dialog', { name: 'Карточка итогов' });
}

type ShareFn = (data: { files: File[]; text?: string }) => Promise<void>;

function withShare() {
  const share = vi.fn<ShareFn>(() => Promise.resolve());
  vi.stubGlobal('navigator', { ...navigator, canShare: () => true, share });
  return share;
}

function withClipboard({ share = false } = {}) {
  vi.stubGlobal('ClipboardItem', FakeClipboardItem);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { write }, ...(share && { canShare: () => true, share: vi.fn() }) });
}

describe('карточка итогов', () => {
  it('постер: итог, игроки, точность, титулы, главные ходы, график', async () => {
    await openShare();
    const card = screen.getByTestId('share-card');
    expect(card).toHaveTextContent('Победа белых');
    expect(card).toHaveTextContent('Мат · 4 хода');
    expect(screen.getByTestId('card-w')).toHaveTextContent('Игрок #482');
    expect(screen.getByTestId('card-w')).toHaveTextContent('Победа');
    expect(screen.getByTestId('card-b')).toHaveTextContent('Чародей');
    expect(screen.getByTestId('card-b')).not.toHaveTextContent('Победа');
    expect(screen.getByTestId('card-moment-b')).toHaveTextContent('Главный промах3… ♘f6');
    expect(screen.getByTestId('card-moment-w')).toHaveTextContent(/Лучший ход4\. ♕xf7/);
    expect(card).toHaveTextContent('Начало');
    expect(card).toHaveTextContent('4-й ход');
  });

  it('скачивания и подписи формата нет; превью — готовая картинка 1080×1350', async () => {
    await openShare();
    expect(screen.queryByRole('button', { name: /Скачать/ })).toBeNull();
    expect(screen.getByRole('dialog')).not.toHaveTextContent('PNG');
    await act(async () => new Promise((r) => setTimeout(r, RENDER_DELAY_MS + 50)));
    expect(toBlob).toHaveBeenCalledWith(screen.getByTestId('share-card'), expect.objectContaining({ width: 1080, height: 1350, pixelRatio: 1 }));
    expect(screen.getByTestId('share-png')).toHaveAttribute('src', 'blob:card');
  });

  it('«Скопировать» кладёт PNG в буфер, на 2 с — «Скопировано»; картинка рисуется один раз', async () => {
    withClipboard();
    await openShare();
    expect(screen.queryByRole('button', { name: 'Поделиться' })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Скопировать' })));
    expect(write).toHaveBeenCalledTimes(1);
    await expect(write.mock.calls[0]![0][0]!.items['image/png']).resolves.toBe(png);
    expect(screen.getByRole('button', { name: 'Скопировано' })).toHaveClass('done');
    await act(async () => new Promise((r) => setTimeout(r, COPIED_MS + 50)));
    expect(screen.getByRole('button', { name: 'Скопировать' })).not.toHaveClass('done');
    expect(toBlob).toHaveBeenCalledTimes(1);
  });

  it('копировать нельзя — системное «Поделиться» с файлом; закрытое меню не ошибка', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 18, 12));
    vi.stubGlobal('ClipboardItem', undefined);
    const share = withShare();
    await openShare();
    expect(screen.queryByRole('button', { name: 'Скопировать' })).toBeNull();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Поделиться' })));
    expect(share.mock.calls[0]![0].files[0]).toMatchObject({ name: 'chessberry-2026-12-18.png', type: 'image/png' });
    expect(share.mock.calls[0]![0].text).toBe('I just beat Чародей in 4 moves on ChessBerry 🍓♟ Think you can beat me? chessberry.app');
    share.mockRejectedValueOnce(new DOMException('', 'AbortError'));
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Поделиться' })));
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('на телефоне — «Поделиться» и «Скопировать»', async () => {
    withClipboard({ share: true });
    vi.stubGlobal('matchMedia', (query: string) => ({ matches: query.includes('coarse') }));
    await openShare();
    expect(screen.getByRole('button', { name: 'Поделиться' })).toHaveClass('primary');
    expect(screen.getByRole('button', { name: 'Скопировать' })).not.toHaveClass('primary');
  });

  it('ни копирования, ни «Поделиться» — подсказка, как сохранить картинку', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    await openShare();
    expect(screen.getByRole('dialog')).toHaveTextContent('Нажмите на карточку правой кнопкой');
  });

  it('буфер отказал — ошибка с подсказкой и «Поделиться», если оно есть', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    withClipboard({ share: true });
    write.mockRejectedValue(new Error('NotAllowedError'));
    await openShare();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Скопировать' })));
    expect(screen.getByRole('alert')).toHaveTextContent('Не получилось. Нажмите на карточку');
    expect(screen.getByRole('button', { name: 'Поделиться' })).toBeInTheDocument();
  });

  it('картинка не нарисовалась — «Повторить» рисует заново', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.stubGlobal('ClipboardItem', undefined);
    toBlob.mockResolvedValueOnce(null);
    await openShare();
    await act(async () => new Promise((r) => setTimeout(r, RENDER_DELAY_MS + 50)));
    expect(screen.getByRole('alert')).toHaveTextContent('Не получилось нарисовать картинку');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: 'Повторить' })));
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getByTestId('share-png')).toBeInTheDocument();
  });

  it('Esc и ✕ закрывают модалку, фокус — на «Поделиться карточкой»', async () => {
    const dialog = await openShare();
    fireEvent.keyDown(dialog, { key: 'Escape' });
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(screen.getByRole('button', { name: /Поделиться карточкой/ })).toHaveFocus();
    fireEvent.click(screen.getByRole('button', { name: /Поделиться карточкой/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть' }));
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});

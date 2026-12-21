import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toBlob = vi.fn<(node: HTMLElement, opts: object) => Promise<Blob | null>>();
vi.mock('html-to-image', () => ({ toBlob: (node: HTMLElement, opts: object) => toBlob(node, opts) }));

import { ReviewPanel } from './Review';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';
import { COPIED_MS } from './ShareModal';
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

describe('карточка итогов', () => {
  it('постер: итог, игроки, точность, титулы, главные ходы, график', async () => {
    await openShare();
    const card = screen.getByTestId('share-card');
    expect(card).toHaveTextContent('Победа белых');
    expect(card).toHaveTextContent(/Мат · 4 хода · \d\d\.\d\d\.\d{4}/);
    expect(screen.getByTestId('card-w')).toHaveTextContent('Игрок #482');
    expect(screen.getByTestId('card-w')).toHaveTextContent('Победа');
    expect(screen.getByTestId('card-b')).toHaveTextContent('Чародей');
    expect(screen.getByTestId('card-b')).not.toHaveTextContent('Победа');
    expect(screen.getByTestId('card-moment-b')).toHaveTextContent('Главный промах · чёрные3… ♘f6Зевок');
    expect(screen.getByTestId('card-moment-w')).toHaveTextContent('Лучший ход · белые');
    expect(card).toHaveTextContent('Начало');
    expect(card).toHaveTextContent('4-й ход');
  });

  it('«Скачать PNG»: узел 1080×1350 → PNG с именем по дате', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 18, 12));
    const clicks: string[] = [];
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicks.push(this.download);
    });
    await openShare();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Скачать PNG/ })));
    expect(toBlob).toHaveBeenCalledWith(screen.getByTestId('share-card'), expect.objectContaining({ width: 1080, height: 1350, pixelRatio: 1 }));
    expect(clicks).toEqual(['chess-huess-2026-12-18.png']);
  });

  it('«Скопировать» кладёт PNG в буфер, на 2 с — «Скопировано»; картинка рисуется один раз', async () => {
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { write } });
    await openShare();
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Скопировать/ })));
    expect(write).toHaveBeenCalledTimes(1);
    await expect(write.mock.calls[0]![0][0]!.items['image/png']).resolves.toBe(png);
    expect(screen.getByRole('button', { name: /Скопировано/ })).toHaveClass('done');
    await act(async () => fireEvent.click(screen.getByRole('button', { name: /Скачать PNG/ })));
    expect(toBlob).toHaveBeenCalledTimes(1);
    await act(async () => new Promise((r) => setTimeout(r, COPIED_MS + 50)));
    expect(screen.getByRole('button', { name: /Скопировать/ })).not.toHaveClass('done');
  });

  it('без Clipboard API кнопки «Скопировать» нет', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    await openShare();
    expect(screen.queryByRole('button', { name: /Скопировать/ })).toBeNull();
    expect(screen.getByRole('button', { name: /Скачать PNG/ })).toBeInTheDocument();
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

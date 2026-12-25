import { act, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const toBlob = vi.fn<(node: HTMLElement, opts: object) => Promise<Blob | null>>();
vi.mock('html-to-image', () => ({ toBlob: (node: HTMLElement, opts: object) => toBlob(node, opts) }));

import type { ComponentProps } from 'react';
import { buildReviewGame } from './model';
import { ReviewPanel } from './Review';
import { setReviewAnalyzer, useReviewStore } from './reviewStore';
import { COPIED_MS, RENDER_DELAY_MS } from './ShareModal';
import { SCHOLAR, scholarAnalysis, scholarGame } from './testing';

const PLAYERS = { w: { name: 'Игрок #482', avatar: 1 as const }, b: { name: 'Чародей', avatar: 'ai' as const } };
const png = new Blob(['png'], { type: 'image/png' });

class FakeClipboardItem {
  constructor(public items: Record<string, Promise<Blob>>) {}
}
const write = vi.fn<(items: FakeClipboardItem[]) => Promise<void>>();

/** Что скачали через `<a download>`. */
const saved: { href: string; download: string }[] = [];

beforeEach(() => {
  toBlob.mockReset().mockResolvedValue(png);
  write.mockReset().mockResolvedValue();
  const g = scholarGame();
  setReviewAnalyzer(() => Promise.resolve(scholarAnalysis(g)));
  URL.createObjectURL = vi.fn(() => 'blob:card');
  URL.revokeObjectURL = vi.fn();
  saved.length = 0;
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    saved.push({ href: this.href, download: this.download });
  });
});
afterEach(() => {
  useReviewStore.getState().reset();
  setReviewAnalyzer(null);
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

type PanelProps = Partial<ComponentProps<typeof ReviewPanel>>;

async function openPanel(game = scholarGame(), props: PanelProps = {}) {
  setReviewAnalyzer(() => Promise.resolve(scholarAnalysis(game)));
  useReviewStore.getState().prepare(game);
  await act(async () => {});
  act(() => useReviewStore.getState().openReview());
  render(<ReviewPanel players={PLAYERS} me="w" meta="4 хода · 5+0" actions={null} {...props} />);
  fireEvent.click(screen.getByRole('tab', { name: 'По ходам' }));
}

async function openShare(game = scholarGame(), props: PanelProps = {}) {
  await openPanel(game, props);
  fireEvent.click(screen.getByRole('button', { name: /Поделиться карточкой/ }));
  return screen.getByRole('dialog', { name: 'Карточка итогов' });
}

const game = (result: '1-0' | '0-1' | '1/2-1/2', endReason: 'resign' | 'agreement' | 'timeout') =>
  buildReviewGame(`g-${result}`, SCHOLAR.slice(0, 6), result, endReason);
const RATING = { w: { before: 1200, after: 1214 }, b: { before: 1300, after: 1286 } };

async function openForeign(g: ReturnType<typeof game>) {
  setReviewAnalyzer(() => Promise.resolve(scholarAnalysis(g)));
  useReviewStore.getState().prepare(g);
  await act(async () => {});
  act(() => useReviewStore.getState().openReview());
  const view = render(<ReviewPanel players={PLAYERS} me={null} meta="3 хода" actions={null} />);
  act(() => useReviewStore.getState().setShareOpen(true));
  return view;
}

type ShareFn = (data: { files: File[]; text?: string }) => Promise<void>;

function withShare() {
  const share = vi.fn<ShareFn>(() => Promise.resolve());
  vi.stubGlobal('navigator', { ...navigator, canShare: () => true, share });
  return share;
}

function withClipboard({ share }: { share?: ShareFn } = {}) {
  vi.stubGlobal('ClipboardItem', FakeClipboardItem);
  vi.stubGlobal('navigator', { ...navigator, clipboard: { write }, ...(share && { canShare: () => true, share }) });
}

const press = (name: string) => act(async () => void fireEvent.click(screen.getByRole('button', { name })));

describe('карточка итогов', () => {
  it('победа: только победитель, перевес, числа, причина и адрес сайта', async () => {
    await openShare(undefined, { ratingChange: RATING });
    const card = screen.getByTestId('share-card');
    expect(card).toHaveTextContent('Игрок #482');
    expect(card).toHaveTextContent('Победа!над Чародей');
    expect(card.querySelectorAll('.avatar')).toHaveLength(1);
    expect(screen.getByTestId('card-crown')).toBeInTheDocument();
    expect(screen.getByTestId('card-advantage')).toHaveTextContent('Мат на 4-м ходу');
    expect(card).toHaveTextContent(/Точность\d+%Ходов4Рейтинг\+14/);
    expect(card).toHaveTextContent('мат · 5+0');
    expect(card).toHaveTextContent('ChessBerrychessberry.app');
  });

  it('не на рейтинг — без «Рейтинг»; у m08 корона уже нарисована', async () => {
    await openShare(undefined, { players: { ...PLAYERS, w: { name: 'Король', avatar: 8 } } });
    expect(screen.getByTestId('share-card')).not.toHaveTextContent('Рейтинг');
    expect(screen.queryByTestId('card-crown')).toBeNull();
  });

  it('ничья: тот, кто делится, без короны и перевеса, рейтинг со знаком', async () => {
    await openShare(game('1/2-1/2', 'agreement'), { ratingChange: { ...RATING, w: { before: 1200, after: 1198 } } });
    const card = screen.getByTestId('share-card');
    expect(card).toHaveTextContent('Игрок #482');
    expect(card).toHaveTextContent('Ничьяс Чародей');
    expect(card).toHaveTextContent('Рейтинг−2');
    expect(card).toHaveTextContent('по согласию · 5+0');
    expect(screen.queryByTestId('card-crown')).toBeNull();
    expect(screen.queryByTestId('card-advantage')).toBeNull();
  });

  it('чужая партия: победа — от лица победителя, ничья — оба и без точности', async () => {
    const { unmount } = await openForeign(game('0-1', 'timeout'));
    expect(screen.getByTestId('share-card')).toHaveTextContent('Победа!над Игрок #482');
    expect(screen.getByTestId('share-card')).toHaveTextContent('у соперника вышло время');
    unmount();
    await openForeign(game('1/2-1/2', 'agreement'));
    const card = screen.getByTestId('share-card');
    expect(card).toHaveTextContent('НичьяИгрок #482 и ЧародейХодов3по согласию');
    expect(card.querySelectorAll('.avatar')).toHaveLength(2);
    expect(card).not.toHaveTextContent('Точность');
  });

  it('после поражения кнопки карточки нет', async () => {
    await openPanel(game('0-1', 'resign'));
    expect(screen.queryByRole('button', { name: /Поделиться/ })).toBeNull();
  });

  it('превью — готовая картинка 1080×1350', async () => {
    await openShare();
    await act(async () => new Promise((r) => setTimeout(r, RENDER_DELAY_MS + 50)));
    expect(toBlob).toHaveBeenCalledWith(screen.getByTestId('share-card'), expect.objectContaining({ width: 1080, height: 1350, pixelRatio: 1 }));
    expect(screen.getByTestId('share-png')).toHaveAttribute('src', 'blob:card');
  });

  it.each([
    ['уровень ИИ', { name: 'Пупсик', avatar: { aiLevel: 1 as const } }, 'Пупсиком'],
    ['соперник без ника', { name: 'Соперник', avatar: null }, 'соперником'],
  ])('в тексте имя в творительном падеже: %s', async (_, b, over) => {
    const share = vi.fn<ShareFn>(() => Promise.resolve());
    withClipboard({ share });
    await openShare(scholarGame(), { players: { ...PLAYERS, b } });
    await press('Поделиться');
    expect(share.mock.calls[0]![0].text).toMatch(new RegExp(`^Победа над ${over} за 4 хода `));
  });

  it('«Поделиться» — системное меню с файлом и текстом; закрытое меню не ошибка', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date(2026, 11, 18, 12));
    const share = vi.fn<ShareFn>(() => Promise.resolve());
    withClipboard({ share });
    await openShare();
    await press('Поделиться');
    expect(share.mock.calls[0]![0].files[0]).toMatchObject({ name: 'chessberry-2026-12-18.png', type: 'image/png' });
    expect(share.mock.calls[0]![0].text).toBe('Победа над Чародей за 4 хода на ChessBerry 🍓♟ Сыграем? chessberry.app');
    share.mockRejectedValueOnce(new DOMException('', 'AbortError'));
    await press('Поделиться');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(write).not.toHaveBeenCalled();
  });

  it('системного меню нет — «Поделиться» копирует картинку, на 2 с — «Скопировано»', async () => {
    withClipboard();
    await openShare();
    await press('Поделиться');
    await expect(write.mock.calls[0]![0][0]!.items['image/png']).resolves.toBe(png);
    expect(screen.getByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
    await act(async () => new Promise((r) => setTimeout(r, COPIED_MS + 50)));
    expect(screen.getByRole('button', { name: 'Поделиться' })).toBeInTheDocument();
    expect(toBlob).toHaveBeenCalledTimes(1);
  });

  it('системное меню отказало — картинка копируется', async () => {
    withClipboard({ share: () => Promise.reject(new DOMException('', 'NotAllowedError')) });
    await openShare();
    await press('Поделиться');
    expect(write).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
  });

  it('«Скачать» сохраняет PNG файлом', async () => {
    withShare();
    await openShare();
    await press('Скачать');
    expect(saved).toEqual([{ href: 'blob:card', download: expect.stringMatching(/^chessberry-\d{4}-\d\d-\d\d\.png$/) }]);
  });

  it('ни меню, ни буфера — остаётся главная «Скачать»', async () => {
    vi.stubGlobal('ClipboardItem', undefined);
    await openShare();
    expect(screen.queryByRole('button', { name: 'Поделиться' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Скачать' })).toHaveClass('primary');
  });

  it('буфер отказал — подсказка про «Скачать»', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    withClipboard();
    write.mockRejectedValue(new Error('NotAllowedError'));
    await openShare();
    await press('Поделиться');
    expect(screen.getByRole('alert')).toHaveTextContent('Сохраните карточку через «Скачать»');
  });

  it('картинка не нарисовалась — ошибка, следующая кнопка рисует заново', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    toBlob.mockResolvedValueOnce(null);
    await openShare();
    await act(async () => new Promise((r) => setTimeout(r, RENDER_DELAY_MS + 50)));
    expect(screen.getByRole('alert')).toHaveTextContent('Не получилось нарисовать картинку');
    await press('Скачать');
    expect(screen.queryByRole('alert')).toBeNull();
    expect(saved).toHaveLength(1);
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

  it('Safari/iOS WebKit прогревает html-to-image вторым проходом, чтобы не пропадали аватары (CHE-232)', async () => {
    vi.stubGlobal('navigator', {
      ...navigator,
      userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
      clipboard: { write },
    });
    vi.stubGlobal('ClipboardItem', FakeClipboardItem);
    await openShare();
    await press('Поделиться');
    expect(toBlob).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
  });

  it('Firefox: если ClipboardItem не принимает Promise, повторяет запись с готовым Blob (CHE-232)', async () => {
    class SyncOnlyClipboardItem {
      constructor(public items: Record<string, Blob | Promise<Blob>>) {
        const val = items['image/png'];
        if (val && typeof (val as Promise<Blob>).then === 'function') {
          throw new TypeError('ClipboardItem does not accept Promise in this browser');
        }
      }
    }
    vi.stubGlobal('ClipboardItem', SyncOnlyClipboardItem);
    vi.stubGlobal('navigator', { ...navigator, clipboard: { write } });
    await openShare();
    await press('Поделиться');
    expect(write).toHaveBeenCalledTimes(1);
    expect(write.mock.calls[0]![0][0]!.items['image/png']).toBe(png);
    expect(screen.getByRole('button', { name: 'Скопировано' })).toBeInTheDocument();
  });
});

import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PlateMaterial } from '@/components/game/Material';
import { ColorPicker } from '@/features/home/pickers';
import { BG_SKINS, BOARD_SKINS, INVENTORY_KEY, PIECE_SKINS, useInventoryStore } from '@/features/inventory/inventoryStore';
import { BoardBackground, bgArtUrl } from './BoardBackground';
import { GameBoard } from './GameBoard';
import { MonsterPiece } from './MonsterPiece';
import { useBoardStore } from './game/boardStore';
import { MASTER_HALL_BACKGROUND, MASTER_HALL_BACKGROUND_ART, boardArtUrl } from './theme';

const file = (url: string) => join(process.cwd(), 'public', url.split('?')[0]!);

afterEach(() => act(() => useInventoryStore.setState({ board: 'cyan', pieces: 'fluffy', background: 'light' })));

describe('скины Инвентаря (CHE-164…166)', () => {
  it('у каждого скина есть файлы арта и превью', () => {
    const urls = [
      ...[...BOARD_SKINS, ...PIECE_SKINS, ...BG_SKINS].map((s) => s.previewImg),
      ...BOARD_SKINS.filter((s) => s.id !== 'cyan').map((s) => boardArtUrl(s.id)),
      ...BG_SKINS.filter((s) => s.id !== 'light').map((s) => bgArtUrl(s.id)),
      ...PIECE_SKINS.filter((s) => s.id !== 'fluffy').flatMap((s) =>
        ['w', 'b'].flatMap((c) => [...'PNBRQK'].map((k) => `/assets/skins/pieces/${s.id}/${c}${k}.png`)),
      ),
    ];
    expect(urls.filter((u) => !existsSync(file(u)))).toEqual([]);
  });

  it('превью базовых скинов повторяют доску и фигуры игры (CHE-208)', () => {
    const preview = (list: readonly { id: string; previewImg: string }[], id: string) =>
      new DOMParser().parseFromString(readFileSync(file(list.find((s) => s.id === id)!.previewImg), 'utf8'), 'image/svg+xml');
    const shapes = (root: ParentNode) =>
      [...root.querySelectorAll('path')].map((p) => [p.getAttribute('d'), p.getAttribute('fill')].join(' '));

    const { container } = render(
      <>
        <MonsterPiece color="w" kind="k" pieceId="wk" />
        <MonsterPiece color="b" kind="n" pieceId="bn" />
      </>,
    );
    expect(shapes(preview(PIECE_SKINS, 'fluffy'))).toEqual(shapes(container));

    const css = readFileSync(join(process.cwd(), 'src/app/globals.css'), 'utf8');
    const dark = /^\.cb-sq\.dark \{ background-color: (#\w+)/m.exec(css)![1]!;
    const cells = preview(BOARD_SKINS, 'cyan').querySelector('path')!;
    expect(cells.getAttribute('fill')!.toLowerCase()).toBe(dark);
    expect(cells.getAttribute('d')!.match(/M/g)).toHaveLength(32);
  });

  it('доска, фон и фигуры меняются на лету, базовые скины возвращают тему', () => {
    const { container } = render(
      <>
        <BoardBackground />
        <GameBoard />
      </>,
    );
    expect(container.querySelector('.cb-art')).toBeNull();
    act(() => useInventoryStore.setState({ board: 'magic', pieces: 'dragons', background: 'space' }));
    expect(container.querySelector('.cb-art')).toHaveAttribute('src', boardArtUrl('magic'));
    expect(container.querySelector('.board-bg')).toHaveAttribute('data-bg-skin', 'space');
    expect(container.querySelector('[data-piece="wk"] image')).toHaveAttribute('href', '/assets/skins/pieces/dragons/wK.png?v=2');
    act(() => useInventoryStore.setState({ board: 'cyan', pieces: 'fluffy' }));
    expect(container.querySelector('.cb-art')).toBeNull();
    expect(container.querySelector('[data-piece="wk"] image')).toBeNull();
  });

  it('купленные раньше «Слаймы» и «Дино» становятся «Пришельцами» и «Дракошами» (CHE-172)', async () => {
    const state = { board: 'cyan', pieces: 'dino', background: 'light', ownedBoards: ['cyan'], ownedPieces: ['fluffy', 'slimes', 'dino'], ownedBackgrounds: ['light'] };
    localStorage.setItem(INVENTORY_KEY, JSON.stringify({ state, version: 2 }));
    await act(async () => useInventoryStore.persist.rehydrate());
    expect(useInventoryStore.getState()).toMatchObject({ pieces: 'dragons', ownedPieces: ['fluffy', 'aliens', 'dragons'] });
    act(() => useInventoryStore.setState({ ownedPieces: ['fluffy'] }));
  });

  it('базовый фон — небо с облаками, купленный фон его заменяет (CHE-170)', () => {
    expect(existsSync(file(MASTER_HALL_BACKGROUND_ART))).toBe(true);
    expect(MASTER_HALL_BACKGROUND.css).toContain(MASTER_HALL_BACKGROUND_ART);
    const { container } = render(<BoardBackground />);
    const style = () => container.querySelector('.board-bg')!.getAttribute('style');
    expect(style()).toContain(MASTER_HALL_BACKGROUND_ART);
    act(() => useInventoryStore.setState({ background: 'castle' }));
    expect(style()).toContain(bgArtUrl('castle'));
    expect(style()).not.toContain(MASTER_HALL_BACKGROUND_ART);
  });

  it('набор фигур виден во взятых, в выборе цвета и в меню превращения', () => {
    act(() => useInventoryStore.setState({ pieces: 'aliens' }));
    const { container } = render(
      <>
        <PlateMaterial color="w" material={{ captured: { w: ['q'], b: [] }, advantage: { w: 9, b: 0 } }} />
        <ColorPicker value="w" onChange={() => {}} />
        <GameBoard />
      </>,
    );
    expect(container.querySelector('.play-captured img')).toHaveAttribute('src', '/assets/skins/pieces/aliens/bQ.png?v=2');
    expect(container.querySelector('.segment img')).toHaveAttribute('src', '/assets/skins/pieces/aliens/wK.png?v=2');
    act(() => void useBoardStore.getState().askPromotion({ from: 'e7', to: 'e8', color: 'w' }));
    expect(screen.getByRole('button', { name: 'Конь' }).querySelector('img')).toHaveAttribute('src', '/assets/skins/pieces/aliens/wN.png?v=2');
    act(() => useBoardStore.getState().answerPromotion(null));
  });
});

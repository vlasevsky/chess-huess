import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { PlateMaterial } from '@/components/game/Material';
import { ColorPicker } from '@/features/home/pickers';
import { BG_SKINS, BOARD_SKINS, PIECE_SKINS, useInventoryStore } from '@/features/inventory/inventoryStore';
import { BoardBackground, bgArtUrl } from './BoardBackground';
import { GameBoard } from './GameBoard';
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

  it('доска, фон и фигуры меняются на лету, базовые скины возвращают тему', () => {
    const { container } = render(
      <>
        <BoardBackground />
        <GameBoard />
      </>,
    );
    expect(container.querySelector('.cb-art')).toBeNull();
    act(() => useInventoryStore.setState({ board: 'magic', pieces: 'dino', background: 'space' }));
    expect(container.querySelector('.cb-art')).toHaveAttribute('src', boardArtUrl('magic'));
    expect(container.querySelector('.board-bg')).toHaveAttribute('data-bg-skin', 'space');
    expect(container.querySelector('[data-piece="wk"] image')).toHaveAttribute('href', '/assets/skins/pieces/dino/wK.png?v=1');
    act(() => useInventoryStore.setState({ board: 'cyan', pieces: 'fluffy' }));
    expect(container.querySelector('.cb-art')).toBeNull();
    expect(container.querySelector('[data-piece="wk"] image')).toBeNull();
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
    act(() => useInventoryStore.setState({ pieces: 'slimes' }));
    const { container } = render(
      <>
        <PlateMaterial color="w" material={{ captured: { w: ['q'], b: [] }, advantage: { w: 9, b: 0 } }} />
        <ColorPicker value="w" onChange={() => {}} />
        <GameBoard />
      </>,
    );
    expect(container.querySelector('.play-captured img')).toHaveAttribute('src', '/assets/skins/pieces/slimes/bQ.png?v=1');
    expect(container.querySelector('.segment img')).toHaveAttribute('src', '/assets/skins/pieces/slimes/wK.png?v=1');
    act(() => void useBoardStore.getState().askPromotion({ from: 'e7', to: 'e8', color: 'w' }));
    expect(screen.getByRole('button', { name: 'Конь' }).querySelector('img')).toHaveAttribute('src', '/assets/skins/pieces/slimes/wN.png?v=1');
    act(() => useBoardStore.getState().answerPromotion(null));
  });
});

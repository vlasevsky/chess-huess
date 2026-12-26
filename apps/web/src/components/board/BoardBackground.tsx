'use client';

import { useInventoryStore, type BgSkinId } from '@/features/inventory/inventoryStore';
import { useBoardTheme } from './theme';

export const bgArtUrl = (id: BgSkinId) => `/assets/skins/backgrounds/${id}.webp?v=1`;

/** Арт фонов (CHE-166) под мягкой вуалью: края спокойнее, доска и HUD остаются главными. */
const art = (id: BgSkinId, veil: string, base: string) =>
  `${veil}, url('${bgArtUrl(id)}') center / cover no-repeat, ${base}`;

const BG_SKIN_CSS: Record<Exclude<BgSkinId, 'light'>, string> = {
  lab: art('lab', 'radial-gradient(ellipse at 50% 50%, rgba(240, 251, 250, 0.3) 0%, rgba(214, 240, 240, 0.14) 100%)', '#D3EFEC'),
  space: art('space', 'radial-gradient(ellipse at 50% 50%, rgba(11, 16, 38, 0.1) 35%, rgba(11, 16, 38, 0.5) 100%)', '#1C174A'),
  castle: art('castle', 'radial-gradient(ellipse at 50% 50%, rgba(26, 19, 24, 0.22) 30%, rgba(26, 19, 24, 0.58) 100%)', '#4A4050'),
  album: art('album', 'radial-gradient(ellipse at 50% 50%, rgba(250, 246, 240, 0.3) 0%, rgba(243, 232, 226, 0.14) 100%)', '#F0E4DC'),
};

/** Слой «фон»: фон темы, мгновенно реагирующий на выбранный скин фона из Инвентаря. */
export function BoardBackground() {
  const bg = useBoardTheme((s) => s.theme.background);
  const bgSkin = useInventoryStore((s) => s.preview.background ?? s.background);
  const css = bgSkin === 'light' ? bg.css : BG_SKIN_CSS[bgSkin];
  return <div className="board-bg" style={{ background: css, filter: bg.filter }} aria-hidden data-layer={bg.id} data-bg-skin={bgSkin} />;
}

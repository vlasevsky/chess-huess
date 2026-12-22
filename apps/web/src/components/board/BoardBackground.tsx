'use client';

import { useInventoryStore, type BgSkinId } from '@/features/inventory/inventoryStore';
import { useBoardTheme } from './theme';

const BG_SKIN_CSS: Record<BgSkinId, string> = {
  light:
    'radial-gradient(circle at 18% 22%, rgba(72, 203, 226, 0.14) 0%, transparent 42%), radial-gradient(circle at 82% 78%, rgba(123, 82, 220, 0.1) 0%, transparent 44%), linear-gradient(160deg, #F5FAFD 0%, #EAF4FA 55%, #EFF7FC 100%)',
  lab:
    'radial-gradient(circle at 20% 25%, rgba(34, 197, 94, 0.25) 0%, transparent 44%), radial-gradient(circle at 82% 76%, rgba(56, 201, 224, 0.28) 0%, transparent 46%), repeating-linear-gradient(0deg, rgba(35, 43, 61, 0.03) 0 1px, transparent 1px 36px), repeating-linear-gradient(90deg, rgba(35, 43, 61, 0.03) 0 1px, transparent 1px 36px), linear-gradient(160deg, #E2FBF2 0%, #C7F2E6 100%)',
  space:
    'radial-gradient(2px 2px at 12% 18%, #ffffff 60%, transparent 100%), radial-gradient(2px 2px at 28% 72%, #fde047 60%, transparent 100%), radial-gradient(2.5px 2.5px at 66% 16%, #7dd3fc 60%, transparent 100%), radial-gradient(2px 2px at 84% 62%, #ffffff 60%, transparent 100%), radial-gradient(circle at 22% 24%, rgba(139, 92, 246, 0.42) 0%, transparent 42%), radial-gradient(circle at 78% 76%, rgba(56, 189, 248, 0.3) 0%, transparent 46%), linear-gradient(160deg, #0B1026 0%, #1C174A 52%, #2B1F6B 100%)',
  castle:
    'radial-gradient(circle at 50% 18%, rgba(245, 158, 11, 0.32) 0%, transparent 48%), radial-gradient(circle at 18% 82%, rgba(234, 88, 12, 0.22) 0%, transparent 44%), repeating-linear-gradient(0deg, rgba(0, 0, 0, 0.09) 0 2px, transparent 2px 42px), linear-gradient(160deg, #241A16 0%, #3E2C23 55%, #1A1310 100%)',
};

/** Слой «фон»: фон темы, мгновенно реагирующий на выбранный скин фона из Инвентаря. */
export function BoardBackground() {
  const bg = useBoardTheme((s) => s.theme.background);
  const bgSkin = useInventoryStore((s) => s.background);
  const css = bgSkin === 'light' ? bg.css : BG_SKIN_CSS[bgSkin];
  return <div className="board-bg" style={{ background: css, filter: bg.filter }} aria-hidden data-layer={bg.id} data-bg-skin={bgSkin} />;
}

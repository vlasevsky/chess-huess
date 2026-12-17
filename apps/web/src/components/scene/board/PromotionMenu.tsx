'use client';

import { Html } from '@react-three/drei';
import { PromotionPicker } from '@/components/game/PromotionPicker';
import { squareToWorld } from '../game/coords';
import { useSceneStore } from '../game/sceneStore';

/** Высота над доской, где висит меню: чуть выше фигуры на клетке превращения. */
const MENU_Y = 1.35;

/** Меню превращения прямо над клеткой (UX/UI §4). DOM поверх канваса, следует за камерой. */
export function PromotionMenu() {
  const promotion = useSceneStore((s) => s.promotion);
  const answer = useSceneStore((s) => s.answerPromotion);
  if (!promotion) return null;
  const [x, z] = squareToWorld(promotion.to);
  return (
    <Html position={[x, MENU_Y, z]} center zIndexRange={[40, 40]} wrapperClass="promo-anchor">
      <PromotionPicker color={promotion.color} onPick={answer} onCancel={cancel} />
    </Html>
  );
}

function cancel() {
  useSceneStore.getState().answerPromotion(null);
}

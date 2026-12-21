'use client';

import { useBoardStore } from './game/boardStore';

/**
 * Выглядывающие монстрики за рамкой доски (зелёный сверху, фиолетовая лапа слева).
 * Слегка анимированы в покое и активнее подглядывают при шахе или взятии.
 */
export function BoardPeekingMonsters() {
  const checked = useBoardStore((s) => s.checked !== null);
  const captured = useBoardStore((s) => s.captured !== null);
  const excited = checked || captured;

  return (
    <>
      {/* Зелёный монстрик сверху рамки */}
      <svg
        className={`peek-monster peek-top${excited ? ' excited' : ''}`}
        viewBox="0 0 110 56"
        aria-hidden
      >
        <path
          d="M22,54 C24,22 40,14 55,14 C70,14 86,22 88,54 Z"
          fill="#7ED957"
          stroke="#232B3D"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        <g className="peek-eyes">
          <circle cx="42" cy="24" r="10.5" fill="#FFFFFF" stroke="#232B3D" strokeWidth="3" />
          <circle cx="68" cy="24" r="10.5" fill="#FFFFFF" stroke="#232B3D" strokeWidth="3" />
          <circle cx="43" cy="25" r="4.6" fill="#1F2638" />
          <circle cx="67" cy="25" r="4.6" fill="#1F2638" />
          <circle cx="45" cy="22.5" r="1.8" fill="#FFFFFF" />
          <circle cx="69" cy="22.5" r="1.8" fill="#FFFFFF" />
        </g>
        {/* Лапки, держащиеся за край рамки */}
        <path
          d="M12,53 C12,42 20,40 24,45 C27,40 34,42 34,53 Z"
          fill="#7ED957"
          stroke="#232B3D"
          strokeWidth="3"
          strokeLinejoin="round"
        />
        <path
          d="M76,53 C76,42 84,40 87,45 C91,40 98,42 98,53 Z"
          fill="#7ED957"
          stroke="#232B3D"
          strokeWidth="3"
          strokeLinejoin="round"
        />
      </svg>

      {/* Фиолетовая лапа слева рамки */}
      <svg
        className={`peek-monster peek-left${excited ? ' excited' : ''}`}
        viewBox="0 0 48 96"
        aria-hidden
      >
        <path
          d="M46,18 C32,14 20,16 14,26 C8,36 10,58 16,74 C22,86 36,86 46,80 Z"
          fill="#8A5CE6"
          stroke="#232B3D"
          strokeWidth="3.2"
          strokeLinejoin="round"
        />
        {/* Когти-пальцы на краю рамки */}
        <path
          d="M34,26 L44,24 M32,42 L44,41 M33,58 L44,58 M35,72 L44,72"
          stroke="#232B3D"
          strokeWidth="3"
          strokeLinecap="round"
        />
      </svg>
    </>
  );
}

/** Голубой рогатый монстрик, выглядывающий слева от правой панели. */
export function PanelPeekingMonster() {
  const checked = useBoardStore((s) => s.checked !== null);
  const captured = useBoardStore((s) => s.captured !== null);
  const excited = checked || captured;

  return (
    <svg
      className={`peek-monster peek-panel${excited ? ' excited' : ''}`}
      viewBox="0 0 64 92"
      aria-hidden
    >
      {/* Рожки */}
      <path d="M24,26 L12,10 L32,20 Z" fill="#F8C63D" stroke="#232B3D" strokeWidth="3" strokeLinejoin="round" />
      <path d="M42,20 L52,8 L48,26 Z" fill="#F8C63D" stroke="#232B3D" strokeWidth="3" strokeLinejoin="round" />
      {/* Голова */}
      <path
        d="M62,22 C36,20 18,32 18,52 C18,70 36,80 62,78 Z"
        fill="#48CBE2"
        stroke="#232B3D"
        strokeWidth="3.2"
        strokeLinejoin="round"
      />
      <g className="peek-eyes">
        <circle cx="38" cy="48" r="10" fill="#FFFFFF" stroke="#232B3D" strokeWidth="2.8" />
        <circle cx="36" cy="48" r="4.6" fill="#1F2638" />
        <circle cx="34.5" cy="45.5" r="1.8" fill="#FFFFFF" />
      </g>
      <path d="M40,64 Q48,69 56,64" fill="none" stroke="#232B3D" strokeWidth="2.6" strokeLinecap="round" />
    </svg>
  );
}

'use client';

import type { CSSProperties } from 'react';
import type { PieceColor, PieceKind } from './game/boardState';
import { ArtFace } from './ArtFace';
import { useSkinnedTheme } from './theme';

export type PieceAnimState = 'idle' | 'selected' | 'threatened' | 'triumph' | 'excited' | 'check' | 'mate' | 'vanishing';

/** Детерминированный хэш по id фигуры для разной задержки моргания и варианта эмоции пешки. */
function hashId(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) {
    h = (h * 31 + id.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

/** Капли пота при шахе или когда фигура под боем. */
function Sweat({ panicking, threatened }: { panicking: boolean; threatened: boolean }) {
  if (!panicking && !threatened) return null;
  return (
    <g className="mp-sweat" fill="#46D6EE" stroke="#232B3D" strokeWidth="1.8">
      <path d="M22,30 Q26,37 22,42 Q18,37 22,30 Z" />
      {panicking && <path d="M78,26 Q82,33 78,38 Q74,33 78,26 Z" />}
    </g>
  );
}

/**
 * Живая анимированная 2D-фигура в стиле «Корпорация монстров» (белые vs фиолетовые).
 * Моргает на GPU (transform), дышит в покое, пугается с каплями пота на шахе и показывает X_X при мате.
 */
export function MonsterPiece({
  color,
  kind,
  pieceId,
  state = 'idle',
}: {
  color: PieceColor;
  kind: PieceKind;
  pieceId: string;
  state?: PieceAnimState;
}) {
  const h = hashId(pieceId);
  const blinkDelay = -((h % 50) / 10); // -0.0s .. -4.9s
  const blinkDuration = 4.6 + (h % 5) * 0.65; // 4.6s .. 7.2s
  const pawnMood = h % 4;

  const pieceSkin = useSkinnedTheme().pieces;
  const isW = color === 'w';
  const palette = isW
    ? { fill: '#FFFFFF', shade: '#DCEFF8', hi: '#FFFFFF', accent: '#F8C63D' }
    : { fill: '#7B52DC', shade: '#5833B5', hi: '#A685F6', accent: '#43D4EC' };
  const fill = palette.fill;
  const shade = palette.shade;
  const hi = palette.hi;
  const stroke = '#232B3D';
  const eyeWhite = '#FFFFFF';
  const pupil = '#1F2638';
  const accent = palette.accent;
  const panicking = state === 'check' || state === 'vanishing';
  const threatened = state === 'threatened';
  const triumph = state === 'triumph';
  const excited = state === 'excited';
  const dead = state === 'mate';
  /** Предвкушение: фигуру взяли в руку — зрачки шире, взгляд вверх. */
  const keen = state === 'selected';

  const style = {
    '--blink-delay': `${blinkDelay}s`,
    '--blink-dur': `${blinkDuration}s`,
  } as CSSProperties;

  // Арт купленного набора: в покое лицо художника, на эмоциях поверх него рисуется ArtFace (CHE-173).
  if (pieceSkin.id !== 'master-hall') {
    return (
      <svg className={`mp-svg mp-art mp-${kind} mp-state-${state}`} viewBox="0 0 100 100" style={style} aria-hidden>
        <ellipse cx="50" cy="93" rx="27" ry="4.5" fill="rgba(26, 36, 56, 0.2)" />
        <g className="mp-body">
          <image href={pieceSkin.src(color, kind)} x="0" y="0" width="100" height="100" />
          <ArtFace set={pieceSkin.id} color={color} kind={kind} state={state} />
        </g>
        <Sweat panicking={panicking} threatened={threatened} />
        {(triumph || excited) && (
          <g className="mp-eyes-star" fill="#FFD93D" stroke={stroke} strokeWidth="1.6" strokeLinejoin="round">
            <path d="M14,14 L17,21 L24,24 L17,27 L14,34 L11,27 L4,24 L11,21 Z" />
            <path d="M86,8 L88.5,14 L95,16.5 L88.5,19 L86,25 L83.5,19 L77,16.5 L83.5,14 Z" />
          </g>
        )}
      </svg>
    );
  }

  const renderEyes = (cx1: number, cx2: number | null, cy: number, r = 4.6) => {
    if (dead) {
      const x = (cx: number) => (
        <g key={cx} stroke={stroke} strokeWidth="2.6" strokeLinecap="round">
          <line x1={cx - 3.5} y1={cy - 3.5} x2={cx + 3.5} y2={cy + 3.5} />
          <line x1={cx + 3.5} y1={cy - 3.5} x2={cx - 3.5} y2={cy + 3.5} />
        </g>
      );
      return <g className="mp-eyes-dead">{cx2 !== null ? [x(cx1), x(cx2)] : x(cx1)}</g>;
    }
    if (excited) {
      // Звёздочки в глазах у пешки на 7-й горизонтали!
      const star = (cx: number) => (
        <path
          key={cx}
          d={`M${cx},${cy - 5.2} L${cx + 1.5},${cy - 1.5} L${cx + 5.2},${cy} L${cx + 1.5},${cy + 1.5} L${cx},${cy + 5.2} L${cx - 1.5},${cy + 1.5} L${cx - 5.2},${cy} L${cx - 1.5},${cy - 1.5} Z`}
          fill="#FFD43B"
          stroke={stroke}
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
      );
      return <g className="mp-eyes-star">{cx2 !== null ? [star(cx1), star(cx2)] : star(cx1)}</g>;
    }
    if (triumph) {
      // Победное подмигивание после взятия!
      const wink = (cx: number) => (
        <path key={cx} d={`M${cx - 4},${cy + 1} Q${cx},${cy - 4} ${cx + 4},${cy + 1}`} fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
      );
      const openEye = (cx: number, rad: number) => (
        <g key={cx}>
          <circle cx={cx} cy={cy} r={rad} fill={eyeWhite} stroke={stroke} strokeWidth="2" />
          <circle cx={cx + 0.6} cy={cy} r={rad * 0.48} fill={pupil} />
          <circle cx={cx + 1.4} cy={cy - 1.3} r={rad * 0.2} fill="#FFFFFF" />
        </g>
      );
      return <g className="mp-eyes">{cx2 === null ? wink(cx1) : [openEye(cx1, r), wink(cx2)]}</g>;
    }
    const oneEye = (cx: number, rad: number) => (
      <g key={cx}>
        <circle cx={cx} cy={cy} r={rad} fill={eyeWhite} stroke={stroke} strokeWidth="2" />
        <circle cx={cx + (panicking || threatened ? 0 : 0.7)} cy={cy + (panicking || threatened ? 0.5 : keen ? -rad * 0.2 : 0)} r={rad * (panicking ? 0.36 : threatened ? 0.38 : keen ? 0.62 : 0.48)} fill={pupil} />
        <circle cx={cx + 1.4} cy={cy - 1.3} r={rad * 0.2} fill="#FFFFFF" />
        {threatened && <line x1={cx - rad} y1={cy - rad * 0.35} x2={cx + rad} y2={cy - rad * 0.35} stroke={stroke} strokeWidth="2" />}
      </g>
    );
    return (
      <g className="mp-eyes" style={{ transformOrigin: `50px ${cy}px` }}>
        {cx2 === null ? oneEye(cx1, r * 1.45) : [oneEye(cx1, r), oneEye(cx2, r)]}
      </g>
    );
  };

  return (
    <svg
      className={`mp-svg mp-${kind} mp-state-${state}`}
      viewBox="0 0 100 100"
      style={style}
      aria-hidden
    >
      {/* Мягкая контактная тень под основанием */}
      <ellipse cx="50" cy="91" rx="28" ry="5.5" fill="rgba(26, 36, 56, 0.2)" />

      <g className="mp-body">
        {kind === 'p' && (
          <>
            {/* База и тело пешки */}
            <path d="M26,86 C26,76 34,72 38,68 L41,54 L59,54 L62,68 C66,72 74,76 74,86 Z" fill={fill} stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" />
            <path d="M55,55 L59,68 C63,72 69,76 69,85 L58,85 C58,76 54,71 51,67 L50,55 Z" fill={shade} opacity="0.7" />
            <rect x="24" y="83" width="52" height="7" rx="3.5" fill={fill} stroke={stroke} strokeWidth="3.2" />
            {/* Голова */}
            <circle cx="50" cy="39" r="19" fill={fill} stroke={stroke} strokeWidth="3.2" />
            <path d="M56,22 A18,18 0 0,1 65,49 A19,19 0 0,1 46,57 A16,16 0 0,0 56,22 Z" fill={shade} opacity="0.6" />
            <circle cx="41" cy="29" r="4" fill={hi} opacity="0.65" />
            {/* Лицо пешки: в покое спокойные эмоции, капля пота — только когда под боем или при взятии */}
            {renderEyes(43, 57, 38, 4.3)}
            {panicking ? (
              <ellipse cx="50" cy="49" rx="4" ry="4.8" fill={stroke} />
            ) : threatened ? (
              <path d="M44,50 Q50,46 56,50" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            ) : pawnMood === 0 ? (
              <path d="M44,47 Q50,53 56,47" fill="none" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            ) : pawnMood === 1 ? (
              <path d="M45,48 Q50,51 55,48" fill="none" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
            ) : pawnMood === 2 ? (
              <path d="M43,48 Q50,54 57,46" fill="#FFFFFF" stroke={stroke} strokeWidth="2.4" strokeLinecap="round" />
            ) : (
              <>
                <path d="M44,48 Q50,52 56,48" fill="none" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
                <line x1="39" y1="32" x2="46" y2="33.5" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
                <line x1="61" y1="32" x2="54" y2="33.5" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
              </>
            )}
          </>
        )}

        {kind === 'r' && (
          <>
            {/* Башня-стражник с суровыми бровями */}
            <path d="M27,20 H37 V29 H44 V20 H56 V29 H63 V20 H73 V37 L67,42 V77 L75,85 H25 L33,77 V42 L27,37 Z" fill={fill} stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" />
            <path d="M60,38 L66,42 V77 L71,84 H58 V38 Z" fill={shade} opacity="0.65" />
            <rect x="23" y="82" width="54" height="8" rx="4" fill={fill} stroke={stroke} strokeWidth="3.2" />
            {renderEyes(41, 59, 53, 4.7)}
            {/* Суровые брови */}
            <path d="M34,45 L46,48.5 M66,45 L54,48.5" stroke={stroke} strokeWidth="3" strokeLinecap="round" />
            {/* Рот */}
            {panicking ? (
              <rect x="44" y="63" width="12" height="7" rx="3" fill={stroke} />
            ) : (
              <path d="M42,66 Q50,62 58,66" fill="none" stroke={stroke} strokeWidth="2.8" strokeLinecap="round" />
            )}
          </>
        )}

        {kind === 'n' && (
          <>
            {/* Конь-монстрик с рогом/хохолком и гривой */}
            <path d="M53,16 L59,24 L67,22 C74,30 76,47 71,65 L75,83 H25 L30,72 C34,63 40,58 43,53 L29,55 C23,55 21,49 24,43 L34,29 C38,22 46,19 53,16 Z" fill={fill} stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" />
            {/* Рог / хохолок */}
            <path d="M36,24 L27,13 L42,20 Z" fill={accent} stroke={stroke} strokeWidth="2.5" strokeLinejoin="round" />
            {/* Тень гривы */}
            <path d="M60,25 C69,33 71,48 67,66 L70,81 H58 C61,63 62,42 56,28 Z" fill={shade} opacity="0.7" />
            <rect x="23" y="82" width="54" height="8" rx="4" fill={fill} stroke={stroke} strokeWidth="3.2" />
            {renderEyes(44, null, 37, 4.4)}
            {/* Хитрый рот / ноздря */}
            <circle cx="29" cy="46" r="1.8" fill={stroke} />
            <path d={panicking ? 'M32,53 Q37,49 41,53' : 'M31,51 Q37,55 43,50'} fill="none" stroke={stroke} strokeWidth="2.5" strokeLinecap="round" />
          </>
        )}

        {kind === 'b' && (
          <>
            {/* Слон: у фиолетового — циклоп (1 большой глаз как на рефе), у белого — 2 весёлых глаза */}
            <circle cx="50" cy="17" r="6" fill={accent} stroke={stroke} strokeWidth="2.8" />
            <path d="M50,22 C64,28 69,44 65,64 L73,83 H27 L35,64 C31,44 36,28 50,22 Z" fill={fill} stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" />
            <path d="M52,25 C62,31 66,45 62,64 L68,82 H55 C57,63 58,42 52,25 Z" fill={shade} opacity="0.65" />
            <rect x="24" y="82" width="52" height="8" rx="4" fill={fill} stroke={stroke} strokeWidth="3.2" />
            {isW ? renderEyes(42, 58, 49, 4.5) : renderEyes(50, null, 48, 5.2)}
            {panicking ? (
              <circle cx="50" cy="63" r="4.5" fill={stroke} />
            ) : (
              <path d="M41,61 Q50,69 59,61" fill={isW ? '#FFFFFF' : 'none'} stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            )}
          </>
        )}

        {kind === 'q' && (
          <>
            {/* Ферзь с короной и жемчужинами */}
            <path d="M24,30 L35,44 L43,25 L50,42 L57,25 L65,44 L76,30 L68,78 L74,84 H26 L32,78 Z" fill={fill} stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" />
            <circle cx="24" cy="27" r="4.2" fill={accent} stroke={stroke} strokeWidth="2.4" />
            <circle cx="43" cy="21" r="4.4" fill={accent} stroke={stroke} strokeWidth="2.4" />
            <circle cx="57" cy="21" r="4.4" fill={accent} stroke={stroke} strokeWidth="2.4" />
            <circle cx="76" cy="27" r="4.2" fill={accent} stroke={stroke} strokeWidth="2.4" />
            <path d="M56,42 L67,33 L64,78 H54 Z" fill={shade} opacity="0.65" />
            <rect x="23" y="82" width="54" height="8" rx="4" fill={fill} stroke={stroke} strokeWidth="3.2" />
            {renderEyes(41, 59, 55, 4.7)}
            {/* Реснички */}
            <path d="M35,51 L33,48 M65,51 L67,48" stroke={stroke} strokeWidth="2.2" strokeLinecap="round" />
            {panicking ? (
              <ellipse cx="50" cy="68" rx="4.5" ry="5" fill={stroke} />
            ) : (
              <path d="M42,66 Q50,73 58,66" fill="#FFFFFF" stroke={stroke} strokeWidth="2.6" strokeLinecap="round" />
            )}
          </>
        )}

        {kind === 'k' && (
          <>
            {/* Король с золотым крестом и выразительными эмоциями при шахе */}
            <rect x="46.5" y="10" width="7" height="16" rx="2.5" fill={accent} stroke={stroke} strokeWidth="2.5" />
            <rect x="41" y="14.5" width="18" height="6.5" rx="2.5" fill={accent} stroke={stroke} strokeWidth="2.5" />
            <path d="M26,34 C26,25 38,24 50,27 C62,24 74,25 74,34 L68,78 L75,84 H25 L32,78 Z" fill={fill} stroke={stroke} strokeWidth="3.2" strokeLinejoin="round" />
            <path d="M55,28 C64,26 71,28 71,35 L65,78 H54 Z" fill={shade} opacity="0.65" />
            <rect x="22" y="82" width="56" height="8" rx="4" fill={fill} stroke={stroke} strokeWidth="3.2" />
            {renderEyes(41, 59, 51, 5)}
            {/* Брови короля: на шахе взлетают вверх */}
            <path
              d={panicking ? 'M34,42 Q40,38 45,42 M66,42 Q60,38 55,42' : 'M35,43 Q41,40 46,43 M65,43 Q59,40 54,43'}
              fill="none"
              stroke={stroke}
              strokeWidth="2.6"
              strokeLinecap="round"
            />
            {panicking ? (
              <path d="M41,66 Q45.5,61 50,66 Q54.5,61 59,66 Q54.5,73 50,71 Q45.5,73 41,66 Z" fill="#FF6B6B" stroke={stroke} strokeWidth="2.4" strokeLinejoin="round" />
            ) : (
              <path d="M41,65 Q50,71 59,65" fill="none" stroke={stroke} strokeWidth="2.8" strokeLinecap="round" />
            )}
          </>
        )}
      </g>

      <Sweat panicking={panicking} threatened={threatened} />
    </svg>
  );
}

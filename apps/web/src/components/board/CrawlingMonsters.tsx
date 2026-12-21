'use client';

/**
 * 3 живых анимированных SVG-монстра на заднем фоне:
 * реально перебирают лапками/щупальцами/ножками, моргают и ползают по экрану.
 */
export function CrawlingMonsters() {
  const s = '#232B3D';
  return (
    <>
      {/* 1. Зелёный одноглазый пухляш: 4 лапки перебирают в противофазе + усики */}
      <svg className="bg-crawler bg-crawler-1" viewBox="0 0 120 100" aria-hidden>
        {/* Задние лапки (дальние) */}
        <g className="cr-leg-b" style={{ transformOrigin: '34px 72px' }}>
          <path d="M24,68 C22,82 28,88 38,88 C42,88 42,80 38,76 L38,68 Z" fill="#5CB83C" stroke={s} strokeWidth="3" strokeLinejoin="round" />
        </g>
        <g className="cr-leg-a" style={{ transformOrigin: '76px 72px' }}>
          <path d="M68,68 L68,80 C68,86 78,88 86,86 C89,84 86,78 82,76 L82,68 Z" fill="#5CB83C" stroke={s} strokeWidth="3" strokeLinejoin="round" />
        </g>
        {/* Тело */}
        <g className="cr-torso">
          <path d="M20,66 C18,46 32,30 56,28 C78,26 96,42 96,62 C96,76 80,82 54,82 C32,82 21,76 20,66 Z" fill="#7ED957" stroke={s} strokeWidth="3.4" strokeLinejoin="round" />
          {/* Усики */}
          <path className="cr-ant" d="M54,28 Q48,14 42,14" fill="none" stroke={s} strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="42" cy="14" r="4" fill="#7ED957" stroke={s} strokeWidth="2.8" />
          <path className="cr-ant" d="M74,29 Q80,15 86,15" fill="none" stroke={s} strokeWidth="3.2" strokeLinecap="round" />
          <circle cx="86" cy="15" r="4" fill="#7ED957" stroke={s} strokeWidth="2.8" />
          {/* Большой глаз */}
          <g className="cr-eyes" style={{ transformOrigin: '76px 50px' }}>
            <circle cx="76" cy="50" r="14" fill="#FFFFFF" stroke={s} strokeWidth="3" />
            <circle cx="80" cy="50" r="6.5" fill="#1F2638" />
            <circle cx="82.5" cy="47" r="2.4" fill="#FFFFFF" />
          </g>
          <path d="M62,67 Q74,73 86,66" fill="none" stroke={s} strokeWidth="2.8" strokeLinecap="round" />
        </g>
        {/* Передние лапки (ближние) */}
        <g className="cr-leg-a" style={{ transformOrigin: '30px 72px' }}>
          <path d="M18,68 C16,84 22,90 34,90 C38,90 38,82 34,78 L34,68 Z" fill="#7ED957" stroke={s} strokeWidth="3.2" strokeLinejoin="round" />
        </g>
        <g className="cr-leg-b" style={{ transformOrigin: '66px 72px' }}>
          <path d="M56,70 L56,82 C56,89 68,91 76,88 C79,86 76,80 71,78 L71,70 Z" fill="#7ED957" stroke={s} strokeWidth="3.2" strokeLinejoin="round" />
        </g>
      </svg>

      {/* 2. Фиолетовый осьминожек: щупальца волной перебирают при ходьбе */}
      <svg className="bg-crawler bg-crawler-2" viewBox="0 0 120 105" aria-hidden>
        <g className="cr-tent-a" style={{ transformOrigin: '32px 68px' }}>
          <path d="M32,68 Q14,76 10,88 Q18,92 30,80" fill="#6B42C8" stroke={s} strokeWidth="3" strokeLinejoin="round" />
        </g>
        <g className="cr-tent-b" style={{ transformOrigin: '48px 72px' }}>
          <path d="M46,72 Q38,86 34,96 Q44,98 52,82" fill="#7B52DC" stroke={s} strokeWidth="3" strokeLinejoin="round" />
        </g>
        <g className="cr-tent-a" style={{ transformOrigin: '66px 72px' }}>
          <path d="M62,72 Q64,88 60,98 Q72,96 74,80" fill="#7B52DC" stroke={s} strokeWidth="3" strokeLinejoin="round" />
        </g>
        <g className="cr-tent-b" style={{ transformOrigin: '84px 68px' }}>
          <path d="M80,68 Q94,80 106,86 Q102,94 84,80" fill="#6B42C8" stroke={s} strokeWidth="3" strokeLinejoin="round" />
        </g>
        <g className="cr-torso">
          <circle cx="36" cy="24" r="7" fill="#7B52DC" stroke={s} strokeWidth="3" />
          <circle cx="80" cy="24" r="7" fill="#7B52DC" stroke={s} strokeWidth="3" />
          <path d="M26,56 C26,30 40,20 60,20 C80,20 94,30 94,56 C94,72 80,78 60,78 C40,78 26,72 26,56 Z" fill="#845BE6" stroke={s} strokeWidth="3.4" />
          <g className="cr-eyes" style={{ transformOrigin: '60px 46px' }}>
            <circle cx="50" cy="46" r="10" fill="#FFFFFF" stroke={s} strokeWidth="2.8" />
            <circle cx="74" cy="46" r="8.5" fill="#FFFFFF" stroke={s} strokeWidth="2.8" />
            <circle cx="52" cy="46" r="4.5" fill="#1F2638" />
            <circle cx="76" cy="46" r="4" fill="#1F2638" />
            <circle cx="54" cy="43.5" r="1.7" fill="#FFFFFF" />
            <circle cx="77.5" cy="44" r="1.5" fill="#FFFFFF" />
          </g>
          <path d="M46,62 Q62,72 78,61 Z" fill="#3B2473" stroke={s} strokeWidth="2.6" strokeLinejoin="round" />
        </g>
      </svg>

      {/* 3. Голубой рогатик в жёлтой каске: бодро шагает двумя ножками */}
      <svg className="bg-crawler bg-crawler-3" viewBox="0 0 115 110" aria-hidden>
        {/* Ножки */}
        <g className="cr-step-l" style={{ transformOrigin: '44px 76px' }}>
          <path d="M36,74 L32,94 C32,100 44,100 48,96 L50,76 Z" fill="#32B2C9" stroke={s} strokeWidth="3.2" strokeLinejoin="round" />
        </g>
        <g className="cr-step-r" style={{ transformOrigin: '68px 76px' }}>
          <path d="M62,74 L68,94 C70,100 82,98 82,92 L76,74 Z" fill="#48CBE2" stroke={s} strokeWidth="3.2" strokeLinejoin="round" />
        </g>
        {/* Тело + каска */}
        <g className="cr-torso">
          <path d="M26,56 C26,34 40,26 58,26 C78,26 90,38 90,58 C90,76 76,82 58,82 C38,82 26,74 26,56 Z" fill="#48CBE2" stroke={s} strokeWidth="3.4" />
          {/* Рожки */}
          <path d="M34,34 L26,18 L42,28 Z" fill="#F8C63D" stroke={s} strokeWidth="2.8" strokeLinejoin="round" />
          <path d="M78,34 L88,18 L70,28 Z" fill="#F8C63D" stroke={s} strokeWidth="2.8" strokeLinejoin="round" />
          {/* Жёлтая каска */}
          <path d="M34,30 C36,12 78,12 80,30 Z" fill="#FFD43B" stroke={s} strokeWidth="3" />
          <rect x="29" y="27" width="56" height="7" rx="3.5" fill="#F5B82E" stroke={s} strokeWidth="2.8" />
          {/* Глаза */}
          <g className="cr-eyes" style={{ transformOrigin: '60px 50px' }}>
            <circle cx="52" cy="50" r="8.5" fill="#FFFFFF" stroke={s} strokeWidth="2.6" />
            <circle cx="72" cy="50" r="8.5" fill="#FFFFFF" stroke={s} strokeWidth="2.6" />
            <circle cx="54" cy="50" r="4" fill="#1F2638" />
            <circle cx="74" cy="50" r="4" fill="#1F2638" />
            <circle cx="55.5" cy="48" r="1.5" fill="#FFFFFF" />
            <circle cx="75.5" cy="48" r="1.5" fill="#FFFFFF" />
          </g>
          <path d="M50,65 Q62,72 74,64" fill="none" stroke={s} strokeWidth="2.8" strokeLinecap="round" />
          {/* Ручка машет при шаге */}
          <g className="cr-arm" style={{ transformOrigin: '48px 66px' }}>
            <path d="M46,64 Q60,72 70,68" fill="none" stroke="#48CBE2" strokeWidth="9" strokeLinecap="round" />
            <path d="M46,64 Q60,72 70,68" fill="none" stroke={s} strokeWidth="3" strokeLinecap="round" />
          </g>
        </g>
      </svg>
    </>
  );
}

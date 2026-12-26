import type { ReactNode } from 'react';

/** Толщина линии на экране: одна у иконок любого размера (CHE-274). */
const LINE = 1.75;

/**
 * Иконки интерфейса: свои SVG, currentColor. Размеры: 20 — отдельная иконка в кнопке 40–44px, 18 — рядом с текстом,
 * 24 — телефон и медальоны. Линия не тоньше `LINE` в любом из них, крупнее 24 растёт вместе с рисунком.
 */
function Svg({ size = 20, children }: { size?: number; children: ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={(LINE * 24) / Math.min(size, 24)}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable="false"
    >
      {children}
    </svg>
  );
}

type P = { size?: number };

export const ChevronIcon = ({ size = 16 }: P) => (
  <Svg size={size}>
    <path d="m6 9 6 6 6-6" />
  </Svg>
);
export const BackIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <path d="M15 18 9 12l6-6" />
  </Svg>
);
/** Против ИИ: хрустальный шар на подставке. */
export const OrbIcon = ({ size = 26 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="10" r="7" />
    <path d="M9 7.5a3.5 3.5 0 0 1 3-1.5" />
    <path d="M7 21h10l-1.5-3.5h-7z" />
  </Svg>
);
/** С другом по ссылке: два звена. */
export const LinkIcon = ({ size = 26 }: P) => (
  <Svg size={size}>
    <path d="M10 14a4.5 4.5 0 0 0 6.4 0l3.2-3.2a4.5 4.5 0 0 0-6.4-6.4L12 5.6" />
    <path d="M14 10a4.5 4.5 0 0 0-6.4 0l-3.2 3.2a4.5 4.5 0 0 0 6.4 6.4l1.2-1.2" />
  </Svg>
);
/** Друзья: двое рядом. */
export const FriendsIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <circle cx="9" cy="8" r="3.4" />
    <path d="M2.8 19.5c.5-3.4 3-5.3 6.2-5.3s5.7 1.9 6.2 5.3" />
    <path d="M15.5 4.9a3.4 3.4 0 0 1 0 6.2" />
    <path d="M17.8 14.6c1.9.7 3.1 2.4 3.4 4.9" />
  </Svg>
);
export const AddFriendIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <circle cx="10" cy="8" r="3.4" />
    <path d="M3.8 19.5c.5-3.4 3-5.3 6.2-5.3 1.5 0 2.8.4 3.9 1.2" />
    <path d="M18.5 13.5v7M15 17h7" />
  </Svg>
);
export const CopyIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <rect x="9" y="9" width="11" height="11" rx="2" />
    <path d="M5 15V5a2 2 0 0 1 2-2h8" />
  </Svg>
);
export const CheckIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <path d="m5 12.5 4.5 4.5L19 7.5" />
  </Svg>
);
export const DownloadIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <path d="M12 3v12" />
    <path d="m7 10 5 5 5-5" />
    <path d="M5 16v3a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-3" />
  </Svg>
);
export const ShareIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <path d="M12 15V3" />
    <path d="m7 8 5-5 5 5" />
    <path d="M5 13v6a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-6" />
  </Svg>
);
export const FlipIcon = ({ size = 20 }: P) => (
  <Svg size={size}>
    <path d="M7 4v16" />
    <path d="m3 8 4-4 4 4" />
    <path d="M17 20V4" />
    <path d="m21 16-4 4-4-4" />
  </Svg>
);
export const SoundIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <path d="M11 5 6 9H2v6h4l5 4z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M19 5a10 10 0 0 1 0 14" />
  </Svg>
);
export const SoundOffIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <path d="M11 5 6 9H2v6h4l5 4z" />
    <path d="m22 9-6 6M16 9l6 6" />
  </Svg>
);
/** История и статистика: часы. */
export const HistoryIcon = ({ size = 20 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </Svg>
);
/** Координаты: доска с буквой и цифрой по краю. */
export const CoordsIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <rect x="8" y="3" width="13" height="13" rx="2" />
    <path d="M14.5 3v13M8 9.5h13" />
    <path d="M3 6.5 4.5 5v6" />
    <path d="M12 20h5" />
  </Svg>
);
/** Анимации: фигура со следом движения. */
export const MotionIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <circle cx="15.5" cy="12" r="5.5" />
    <path d="M3 8h5M2 12h5M3 16h5" />
  </Svg>
);
export const FlagIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <path d="M5 21V4" />
    <path d="M5 4h11l-2 4 2 4H5" />
  </Svg>
);
export const AlertIcon = ({ size = 22 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M12 7v6" />
    <path d="M12 16.5v.5" />
  </Svg>
);
export const InfoIcon = ({ size = 22 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="9.5" />
    <path d="M12 11v6" />
    <path d="M12 7.5v.5" />
  </Svg>
);
/** Проверка хода: лупа с искрой. */
export const LensIcon = ({ size = 20 }: P) => (
  <Svg size={size}>
    <circle cx="10.5" cy="10.5" r="6.5" />
    <path d="m20 20-4.8-4.8" />
    <path d="M10.5 7.5v6M7.5 10.5h6" />
  </Svg>
);
export const HourglassIcon = ({ size = 20 }: P) => (
  <Svg size={size}>
    <path d="M6 3h12M6 21h12" />
    <path d="M7 3c0 5 10 5 10 9s-10 4-10 9" />
    <path d="M17 3c0 5-10 5-10 9s10 4 10 9" />
  </Svg>
);
export const TrophyIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <path d="M7 4h10v5a5 5 0 0 1-10 0V4Z" />
    <path d="M7 6H4a3 3 0 0 0 3.4 4M17 6h3a3 3 0 0 1-3.4 4" />
    <path d="M12 14v3M8.5 20h7M9.5 20c0-2 1-3 2.5-3s2.5 1 2.5 3" />
  </Svg>
);
export const CloseIcon = ({ size = 20 }: P) => (
  <Svg size={size}>
    <path d="M6 6l12 12M18 6 6 18" />
  </Svg>
);

/* Game Review (CHE-45): навигация по ходам, повторить. */
export const FirstIcon = ({ size = 20 }: P) => (
  <Svg size={size}>
    <path d="M6 5v14" />
    <path d="m18 6-6 6 6 6" />
  </Svg>
);
export const PrevIcon = ({ size = 20 }: P) => (
  <Svg size={size}>
    <path d="m15 6-6 6 6 6" />
  </Svg>
);
export const NextIcon = ({ size = 20 }: P) => (
  <Svg size={size}>
    <path d="m9 6 6 6-6 6" />
  </Svg>
);
export const LastIcon = ({ size = 20 }: P) => (
  <Svg size={size}>
    <path d="M18 5v14" />
    <path d="m6 6 6 6-6 6" />
  </Svg>
);
export const RetryIcon = ({ size = 18 }: P) => (
  <Svg size={size}>
    <path d="M20 11a8 8 0 1 0-2.3 5.7" />
    <path d="M20 4v7h-7" />
  </Svg>
);

/* Панель партии на телефоне (CHE-245). */
export const UndoIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <path d="M9 5 4 10l5 5" />
    <path d="M4 10h10a5.5 5.5 0 0 1 0 11h-3" />
  </Svg>
);
/** Ничья: «½». */
export const DrawIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <path d="M5 6.5 7.5 5v7" />
    <path d="M18 4 6 20" />
    <path d="M14.5 15.2a2.2 2.2 0 0 1 4.3.6c0 1.6-4.3 2.6-4.3 4.2h4.5" />
  </Svg>
);
export const SmileIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="M8.5 14.2c.8 1.3 2 2 3.5 2s2.7-.7 3.5-2" />
    <path d="M9 9.2v.6M15 9.2v.6" />
  </Svg>
);
export const MoreIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <path strokeWidth={3} d="M5 12h.01M12 12h.01M19 12h.01" />
  </Svg>
);
export const HomeIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <path d="m4 11 8-7 8 7" />
    <path d="M6 9.5V20h12V9.5" />
  </Svg>
);
/** «Показать продолжение»: дальше по ходам. */
export const PlayLineIcon = ({ size = 24 }: P) => (
  <Svg size={size}>
    <circle cx="12" cy="12" r="9" />
    <path d="m10 8.5 5 3.5-5 3.5z" />
  </Svg>
);

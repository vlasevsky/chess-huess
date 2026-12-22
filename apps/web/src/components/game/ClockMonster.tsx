import { memo } from 'react';

/** Настроение монстрика на часах: спит (стоят), смотрит (идут), испуган (< 30 с), время вышло. */
export type ClockMood = 'asleep' | 'awake' | 'scared' | 'out';

/** Монстрик-будильник: два звонка-рожка, ножки и лицо вместо циферблата. Декор, время читается рядом. */
export const ClockMonster = memo(function ClockMonster({ mood }: { mood: ClockMood }) {
  return (
    <svg className={`clock-mon ${mood}`} viewBox="0 0 48 48" data-mood={mood} aria-hidden focusable="false">
      <path className="cm-line cm-none" d="M14 40l-4 5M34 40l4 5" />
      <path className="cm-line cm-bell" d="M6 17a8 8 0 0 1 13-8z" />
      <path className="cm-line cm-bell" d="M42 17a8 8 0 0 0-13-8z" />
      <circle className="cm-line cm-body" cx="24" cy="27" r="17" />
      {mood === 'asleep' && <path className="cm-line cm-none" d="M12.5 26q4 4 8 0M27.5 26q4 4 8 0M21 34.5h6" />}
      {mood === 'awake' && (
        <>
          <g className="cm-eyes">
            <circle className="cm-line cm-white" cx="17" cy="25" r="5.5" />
            <circle className="cm-line cm-white" cx="31" cy="25" r="5.5" />
            <circle className="cm-ink" cx="18.2" cy="25" r="2.5" />
            <circle className="cm-ink" cx="32.2" cy="25" r="2.5" />
          </g>
          <path className="cm-line cm-none" d="M19 35q5 4 10 0" />
        </>
      )}
      {mood === 'scared' && (
        <>
          <circle className="cm-line cm-white" cx="16.5" cy="24.5" r="6.5" />
          <circle className="cm-line cm-white" cx="31.5" cy="24.5" r="6.5" />
          <circle className="cm-ink" cx="16.5" cy="24.5" r="1.9" />
          <circle className="cm-ink" cx="31.5" cy="24.5" r="1.9" />
          <ellipse className="cm-ink" cx="24" cy="37" rx="3.6" ry="3" />
          <path className="cm-line cm-drop" d="M43 20q4 5 0 7.5q-4-2.5 0-7.5z" />
        </>
      )}
      {mood === 'out' && (
        <path className="cm-line cm-none" d="M13 21l7 7M20 21l-7 7M28 21l7 7M35 21l-7 7M19 37q5-4 10 0" />
      )}
    </svg>
  );
});

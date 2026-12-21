'use client';

import { AI_LEVEL_NAMES, AI_LEVELS, type AiLevel, type Color } from '@chess/contract';
import { useId } from 'react';
import { useBoardTheme } from '@/components/board/theme';
import { AiAvatar } from '@/components/profile/Avatar';
import { AI_LEVEL_NOTES } from '@/features/ai/texts';
import { PRESETS, type PresetId } from '@/features/local/clock';

/**
 * Настройки партии — общие для главной и экранов настройки /ai, /local, /play.
 * Настоящие радиокнопки: Tab до группы, стрелки внутри, скринридер читает выбор.
 */

export type ColorChoice = Color | 'random';

export function LevelPicker({ level, onChange, disabled }: { level: AiLevel; onChange: (l: AiLevel) => void; disabled?: boolean }) {
  const name = useId();
  return (
    <fieldset className="group" disabled={disabled}>
      <legend className="label">Сложность</legend>
      <div className="levels">
        {AI_LEVELS.map((l) => (
          <label key={l} className={`level${level === l ? ' on' : ''}`}>
            <input type="radio" name={name} value={l} checked={level === l} onChange={() => onChange(l)} />
            <span className="pips" aria-hidden>
              {AI_LEVELS.map((i) => (
                <i key={i} className={i <= l ? 'on' : ''} />
              ))}
            </span>
            {AI_LEVEL_NAMES[l]}
          </label>
        ))}
      </div>
      <div className="level-note">
        <AiAvatar level={level} size={40} />
        <p style={{ margin: 0 }}>
          <b>{AI_LEVEL_NAMES[level]}</b> {AI_LEVEL_NOTES[level]}
        </p>
      </div>
    </fieldset>
  );
}

const COLORS: { id: ColorChoice; label: string }[] = [
  { id: 'w', label: 'Белые' },
  { id: 'random', label: 'Случайно' },
  { id: 'b', label: 'Чёрные' },
];

export function ColorPicker({
  value,
  onChange,
  disabled,
}: {
  value: ColorChoice;
  onChange: (c: ColorChoice) => void;
  disabled?: boolean;
}) {
  const name = useId();
  const pieces = useBoardTheme((s) => s.theme.pieces);
  return (
    <fieldset className="group" disabled={disabled}>
      <legend className="label">Цвет</legend>
      <div className="segment">
        {COLORS.map((c) => (
          <label key={c.id} className={value === c.id ? 'on' : ''}>
            <input type="radio" name={name} value={c.id} checked={value === c.id} onChange={() => onChange(c.id)} />
            {c.id === 'random' ? <span className="rnd" aria-hidden /> : <img src={pieces.src(c.id, 'k')} alt="" />}
            {c.label}
          </label>
        ))}
      </div>
    </fieldset>
  );
}

export function TimePicker({
  value,
  onChange,
  hint = 'Минуты на партию + секунды за каждый ход.',
  disabled,
}: {
  value: PresetId;
  onChange: (p: PresetId) => void;
  hint?: string;
  disabled?: boolean;
}) {
  const name = useId();
  return (
    <fieldset className="group" disabled={disabled}>
      <legend className="label">Время на партию</legend>
      <div className="chips time">
        {PRESETS.map((p) => (
          <label key={p.id} className={`chip${value === p.id ? ' on' : ''}`}>
            <input type="radio" name={name} value={p.id} checked={value === p.id} onChange={() => onChange(p.id)} />
            {p.label}
          </label>
        ))}
      </div>
      {hint && <p className="hint-text">{hint}</p>}
    </fieldset>
  );
}

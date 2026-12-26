'use client';

import { AI_LEVEL_NAMES, AI_LEVELS, type AiLevel, type Color } from '@chess/contract';
import { useId } from 'react';
import { useSkinnedTheme } from '@/components/board/theme';
import { AiAvatar } from '@/components/profile/Avatar';
import { NextIcon, PrevIcon } from '@/components/ui/icons';
import { AI_LEVEL_NOTES } from '@/features/ai/texts';
import { PRESETS, presetById, timeControlNote, type Preset, type PresetId } from '@/features/game/clock';

/**
 * Настройки партии — общие для главной и экранов настройки /ai и /play.
 * Настоящие радиокнопки: Tab до группы, стрелки внутри, скринридер читает выбор.
 */

export type ColorChoice = Color | 'random';

export function LevelPicker({ level, onChange, disabled }: { level: AiLevel; onChange: (l: AiLevel) => void; disabled?: boolean }) {
  const name = useId();
  const prev = () => {
    if (level > 1) onChange((level - 1) as AiLevel);
  };
  const next = () => {
    if (level < 5) onChange((level + 1) as AiLevel);
  };
  return (
    <fieldset className="group" disabled={disabled}>
      <legend className="label">Сложность</legend>
      <div className="level-card">
        <button
          type="button"
          className="btn icon level-step"
          aria-label="Предыдущий уровень"
          disabled={disabled || level <= 1}
          onClick={prev}
        >
          <PrevIcon />
        </button>
        <div className="level-center">
          <AiAvatar level={level} size={68} />
          <div className="level-info">
            <b className="level-title">{AI_LEVEL_NAMES[level]}</b>
            <p className="level-desc">{AI_LEVEL_NOTES[level]}</p>
            <div className="level-dots" role="radiogroup" aria-label="Уровень сложности">
              {AI_LEVELS.map((l) => (
                <label key={l} className={`level-dot${l <= level ? ' on' : ''}${l === level ? ' cur' : ''}`} title={AI_LEVEL_NAMES[l]}>
                  <input
                    type="radio"
                    name={name}
                    value={l}
                    checked={level === l}
                    onChange={() => onChange(l)}
                    className="visually-hidden"
                  />
                  <span className="visually-hidden">{AI_LEVEL_NAMES[l]}</span>
                </label>
              ))}
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn icon level-step"
          aria-label="Следующий уровень"
          disabled={disabled || level >= 5}
          onClick={next}
        >
          <NextIcon />
        </button>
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
  const pieces = useSkinnedTheme().pieces;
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
  presets = PRESETS,
  disabled,
}: {
  value: PresetId;
  onChange: (p: PresetId) => void;
  presets?: readonly Preset[];
  disabled?: boolean;
}) {
  const name = useId();
  const note = useId();
  return (
    <fieldset className="group" disabled={disabled} aria-describedby={note}>
      <legend className="label">Время на партию</legend>
      <div className={presets === PRESETS ? 'chips time' : 'chips even'}>
        {presets.map((p) => (
          <label key={p.id} className={`chip${value === p.id ? ' on' : ''}`}>
            <input type="radio" name={name} value={p.id} checked={value === p.id} onChange={() => onChange(p.id)} />
            {p.label}
          </label>
        ))}
      </div>
      <p className="hint-text time-note" id={note} aria-live="polite">
        {timeControlNote(presetById(value)?.timeControl ?? null)}
      </p>
    </fieldset>
  );
}

'use client';

import { AI_LEVEL_NAMES, AI_LEVELS, type AiLevel, type Color } from '@chess/contract';
import { useId, useState, type KeyboardEvent } from 'react';
import { useSkinnedTheme } from '@/components/board/theme';
import { AiAvatar } from '@/components/profile/Avatar';
import { NextIcon, PrevIcon } from '@/components/ui/icons';
import { Modal, ModalHead, ModalTitle } from '@/components/ui/Modal';
import { AI_LEVEL_NOTES } from '@/features/ai/texts';
import { PRESETS, presetById, timeControlNote, type Preset, type PresetId } from '@/features/game/clock';

/**
 * Настройки партии — общие для главной и экранов настройки /ai и /play.
 * Настоящие радиокнопки: Tab до группы, стрелки внутри, скринридер читает выбор.
 */

export type ColorChoice = Color | 'random';

const TOTAL_AI_LEVELS = AI_LEVELS.length;

export function LevelPicker({ level, onChange, disabled }: { level: AiLevel; onChange: (l: AiLevel) => void; disabled?: boolean }) {
  const name = useId();
  const [listOpen, setListOpen] = useState(false);
  const prev = () => {
    if (level > AI_LEVELS[0]) onChange((level - 1) as AiLevel);
  };
  const next = () => {
    if (level < AI_LEVELS[TOTAL_AI_LEVELS - 1]!) onChange((level + 1) as AiLevel);
  };

  const onOptionKey = (e: KeyboardEvent<HTMLButtonElement>, idx: number) => {
    const move =
      e.key === 'ArrowDown' || e.key === 'ArrowRight'
        ? (idx + 1) % TOTAL_AI_LEVELS
        : e.key === 'ArrowUp' || e.key === 'ArrowLeft'
          ? (idx - 1 + TOTAL_AI_LEVELS) % TOTAL_AI_LEVELS
          : e.key === 'Home'
            ? 0
            : e.key === 'End'
              ? TOTAL_AI_LEVELS - 1
              : -1;
    if (move < 0) return;
    e.preventDefault();
    const list = e.currentTarget.parentElement;
    list?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[move]?.focus();
  };

  return (
    <fieldset className="group" disabled={disabled}>
      <legend className="label">Сложность</legend>
      <div className="level-card">
        <button
          type="button"
          className="btn icon level-step"
          aria-label="Предыдущий уровень"
          disabled={disabled || level <= AI_LEVELS[0]}
          onClick={prev}
        >
          <PrevIcon />
        </button>
        <div className="level-center">
          <button
            type="button"
            className="level-avatar-btn"
            aria-haspopup="dialog"
            aria-expanded={listOpen}
            aria-label={`Выбрать соперника ИИ: ${AI_LEVEL_NAMES[level]}, уровень ${level} из ${TOTAL_AI_LEVELS}`}
            title="Открыть всех соперников ИИ"
            disabled={disabled}
            data-testid="ai-portrait-btn"
            onClick={() => setListOpen(true)}
          >
            <AiAvatar level={level} size={68} />
          </button>
          <div className="level-info">
            <b className="level-title">{AI_LEVEL_NAMES[level]}</b>
            <p className="level-desc">{AI_LEVEL_NOTES[level]}</p>
            <div className="level-meta">
              <div className="level-dots" role="radiogroup" aria-label="Уровень сложности">
                {AI_LEVELS.map((l) => (
                  <label key={l} className={`level-dot${l <= level ? ' on' : ''}${l === level ? ' cur' : ''}`} title={`${AI_LEVEL_NAMES[l]} — уровень ${l} из ${TOTAL_AI_LEVELS}`}>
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
              <span className="level-badge" data-testid="ai-level-badge">
                Уровень {level} из {TOTAL_AI_LEVELS}
              </span>
            </div>
          </div>
        </div>
        <button
          type="button"
          className="btn icon level-step"
          aria-label="Следующий уровень"
          disabled={disabled || level >= AI_LEVELS[TOTAL_AI_LEVELS - 1]!}
          onClick={next}
        >
          <NextIcon />
        </button>
      </div>
      {listOpen && (
        <Modal className="modal ai-picker-modal" testId="ai-picker-modal" onClose={() => setListOpen(false)}>
          <ModalHead>
            <ModalTitle>Соперники ИИ</ModalTitle>
          </ModalHead>
          <div className="modal-body">
            <div className="ai-picker-list" role="radiogroup" aria-label="Все соперники ИИ">
              {AI_LEVELS.map((l, idx) => {
                const selected = l === level;
                return (
                  <button
                    key={l}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    className={`ai-picker-item${selected ? ' on' : ''}`}
                    data-autofocus={selected || undefined}
                    data-testid={`ai-option-${l}`}
                    onClick={() => {
                      onChange(l);
                      setListOpen(false);
                    }}
                    onKeyDown={(e) => onOptionKey(e, idx)}
                  >
                    <AiAvatar level={l} size={52} />
                    <span className="ai-picker-info">
                      <span className="ai-picker-head">
                        <b className="ai-picker-name">{AI_LEVEL_NAMES[l]}</b>
                        <span className="level-badge">
                          Уровень {l} из {TOTAL_AI_LEVELS}
                        </span>
                      </span>
                      <span className="ai-picker-desc">{AI_LEVEL_NOTES[l]}</span>
                    </span>
                    <span className="radio" aria-hidden />
                  </button>
                );
              })}
            </div>
          </div>
        </Modal>
      )}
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

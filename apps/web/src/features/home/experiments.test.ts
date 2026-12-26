import { beforeEach, describe, expect, it } from 'vitest';
import {
  EXPERIMENTS_KEY,
  getHomeMetricEvents,
  resetHomeMetricEvents,
  resolveHomeExperiments,
  trackHomeEvent,
} from './experiments';
import { FIRST_VISIT_KEY, modeActionHint, useFirstVisit } from './firstVisit';

beforeEach(() => {
  localStorage.clear();
  resetHomeMetricEvents();
  window.history.replaceState(null, '', '/');
  useFirstVisit.setState({ homeHintDismissed: false, matchHintDismissed: false });
});

describe('Эксперименты на главной (CHE-278)', () => {
  it('без флагов и оверрайдов всегда возвращает исходный вариант control', () => {
    const exp = resolveHomeExperiments();
    expect(exp.compactQuests).toBe('control');
    expect(exp.resumePrimary).toBe('control');
  });

  it('оверрайд закрепляется на пользователя в localStorage и не прыгает при перезагрузке', () => {
    window.history.replaceState(null, '', '/?exp_quests=compact&exp_resume=resume_primary');
    const first = resolveHomeExperiments();
    expect(first.compactQuests).toBe('compact');
    expect(first.resumePrimary).toBe('resume_primary');
    expect(localStorage.getItem(EXPERIMENTS_KEY)).not.toBeNull();

    // После ухода с query-параметров вариант остаётся закреплённым за пользователем.
    window.history.replaceState(null, '', '/');
    const second = resolveHomeExperiments();
    expect(second.bucketId).toBe(first.bucketId);
    expect(second.compactQuests).toBe('compact');
    expect(second.resumePrimary).toBe('resume_primary');
  });

  it('пишет метрики с вариантом эксперимента и временем от показа главной', () => {
    trackHomeEvent('home_view');
    trackHomeEvent('game_start', { mode: 'ai' });
    trackHomeEvent('first_move', { mode: 'ai', level: 1 });
    const list = getHomeMetricEvents();
    expect(list.map((e) => e.name)).toEqual(['home_view', 'game_start', 'first_move']);
    expect(list[2]!.msSinceHome).toBeGreaterThanOrEqual(0);
    expect(list[2]!.variants).toEqual({ compactQuests: 'control', resumePrimary: 'control' });
  });
});

describe('Первый визит (CHE-279)', () => {
  it('даёт релевантную русскую подсказку для каждого режима и сохраняет пропуск', () => {
    expect(modeActionHint('ai', false)).toContain('Начать партию');
    expect(modeActionHint('friend', false)).toContain('Создать ссылку');
    expect(modeActionHint('rated', false)).toContain('Создайте аккаунт');
    expect(modeActionHint('rated', true)).toContain('Найти соперника');

    useFirstVisit.getState().dismissHomeHint();
    useFirstVisit.getState().dismissMatchHint();
    const raw = JSON.parse(localStorage.getItem(FIRST_VISIT_KEY)!);
    expect(raw.state).toEqual({ homeHintDismissed: true, matchHintDismissed: true });
  });
});

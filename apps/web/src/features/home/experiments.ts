'use client';

import { useEffect, useState } from 'react';

export type QuestsVariant = 'control' | 'compact';
export type ResumeVariant = 'control' | 'resume_primary';

export interface HomeExperiments {
  bucketId: string;
  compactQuests: QuestsVariant;
  resumePrimary: ResumeVariant;
}

export const EXPERIMENTS_KEY = 'chess.exp.v1';

const DEFAULT_EXP: HomeExperiments = {
  bucketId: 'ssr',
  compactQuests: 'control',
  resumePrimary: 'control',
};

function hashBucket(id: string, salt: string): number {
  let h = 2166136261;
  const s = `${salt}:${id}`;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) % 100;
}

function makeBucketId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return `u-${Math.random().toString(36).slice(2, 10)}`;
}

/**
 * Читает и закрепляет за пользователем варианты двух последовательных экспериментов на главной (CHE-278).
 * Без флагов (`NEXT_PUBLIC_EXP_COMPACT_QUESTS=1` / `NEXT_PUBLIC_EXP_RESUME_PRIMARY=1`) и явного оверрайда
 * (`?exp_quests=compact`, `?exp_resume=resume_primary` или записи в `localStorage['chess.exp.v1']`) всегда
 * возвращается исходный вариант `control` — всеобщей раскатки нет.
 */
export function resolveHomeExperiments(): HomeExperiments {
  if (typeof window === 'undefined') return DEFAULT_EXP;

  let stored: Partial<HomeExperiments> = {};
  try {
    const raw = localStorage.getItem(EXPERIMENTS_KEY);
    if (raw) stored = JSON.parse(raw) as Partial<HomeExperiments>;
  } catch {
    stored = {};
  }

  const params = new URLSearchParams(window.location.search);
  const qOverride = params.get('exp_quests');
  const rOverride = params.get('exp_resume');

  const bucketId = typeof stored.bucketId === 'string' && stored.bucketId ? stored.bucketId : makeBucketId();
  const questsFlagOn = process.env.NEXT_PUBLIC_EXP_COMPACT_QUESTS === '1';
  const resumeFlagOn = process.env.NEXT_PUBLIC_EXP_RESUME_PRIMARY === '1';

  const compactQuests: QuestsVariant =
    qOverride === 'compact' || qOverride === 'control'
      ? qOverride
      : stored.compactQuests === 'compact' || stored.compactQuests === 'control'
        ? stored.compactQuests
        : questsFlagOn
          ? hashBucket(bucketId, 'che-278-quests') < 50
            ? 'compact'
            : 'control'
          : 'control';

  const resumePrimary: ResumeVariant =
    rOverride === 'resume_primary' || rOverride === 'control'
      ? rOverride
      : stored.resumePrimary === 'resume_primary' || stored.resumePrimary === 'control'
        ? stored.resumePrimary
        : resumeFlagOn
          ? hashBucket(bucketId, 'che-278-resume') < 50
            ? 'resume_primary'
            : 'control'
          : 'control';

  const resolved: HomeExperiments = { bucketId, compactQuests, resumePrimary };
  try {
    if (questsFlagOn || resumeFlagOn || qOverride || rOverride || stored.bucketId) {
      localStorage.setItem(EXPERIMENTS_KEY, JSON.stringify(resolved));
    }
  } catch {
    // private mode / storage full
  }
  return resolved;
}

export function useHomeExperiments(excluded = false): HomeExperiments {
  const [exp, setExp] = useState<HomeExperiments>(DEFAULT_EXP);
  useEffect(() => {
    if (excluded) return;
    const id = window.setTimeout(() => setExp(resolveHomeExperiments()), 0);
    return () => window.clearTimeout(id);
  }, [excluded]);
  return excluded ? DEFAULT_EXP : exp;
}

export type HomeMetricEventName =
  | 'home_view'
  | 'game_start'
  | 'first_move'
  | 'bonus_claim'
  | 'quest_claim'
  | 'resume_continue'
  | 'resume_next_move'
  | 'rated_auth_open'
  | 'start_error';

export interface HomeMetricEvent {
  name: HomeMetricEventName;
  ts: number;
  msSinceHome: number | null;
  variants: Pick<HomeExperiments, 'compactQuests' | 'resumePrimary'>;
  meta?: Record<string, string | number | boolean | null>;
}

const MAX_METRICS = 200;
let homeShownAt: number | null = null;
const events: HomeMetricEvent[] = [];

declare global {
  interface Window {
    __chessMetrics?: HomeMetricEvent[];
  }
}

export function trackHomeEvent(name: HomeMetricEventName, meta?: Record<string, string | number | boolean | null>): void {
  const now = Date.now();
  if (name === 'home_view') homeShownAt = now;
  const exp = typeof window !== 'undefined' ? resolveHomeExperiments() : DEFAULT_EXP;
  const entry: HomeMetricEvent = {
    name,
    ts: now,
    msSinceHome: homeShownAt !== null ? Math.max(0, now - homeShownAt) : null,
    variants: { compactQuests: exp.compactQuests, resumePrimary: exp.resumePrimary },
    ...(meta ? { meta } : {}),
  };
  events.push(entry);
  if (events.length > MAX_METRICS) events.shift();
  if (typeof window !== 'undefined') window.__chessMetrics = events;
}

export function getHomeMetricEvents(): readonly HomeMetricEvent[] {
  return events;
}

export function resetHomeMetricEvents(): void {
  events.length = 0;
  homeShownAt = null;
  if (typeof window !== 'undefined') window.__chessMetrics = events;
}

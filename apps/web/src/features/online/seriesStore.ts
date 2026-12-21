import type { Color, GameResult } from '@chess/contract';

const SERIES_KEY = 'chess.rematchSeries.v1';

export interface SeriesRecord {
  id: string;
  /** Результаты партий в серии от лица игрока: ключ — gameId, значение — очки игрока (1 | 0.5 | 0). */
  scores: Record<string, number>;
}

interface SeriesStoreData {
  gameToSeries: Record<string, string>;
  series: Record<string, SeriesRecord>;
}

function safeSession(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

function load(): SeriesStoreData {
  const st = safeSession();
  if (!st) return { gameToSeries: {}, series: {} };
  try {
    const raw = st.getItem(SERIES_KEY);
    if (!raw) return { gameToSeries: {}, series: {} };
    const parsed = JSON.parse(raw) as Partial<SeriesStoreData>;
    return {
      gameToSeries: parsed.gameToSeries ?? {},
      series: parsed.series ?? {},
    };
  } catch {
    return { gameToSeries: {}, series: {} };
  }
}

function save(data: SeriesStoreData): void {
  const st = safeSession();
  if (!st) return;
  try {
    st.setItem(SERIES_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

/** Связать партию-реванш с серией предыдущей партии. */
export function linkRematchSeries(prevGameId: string, nextGameId: string): void {
  const data = load();
  const seriesId = data.gameToSeries[prevGameId] ?? prevGameId;
  data.gameToSeries[prevGameId] = seriesId;
  data.gameToSeries[nextGameId] = seriesId;
  if (!data.series[seriesId]) {
    data.series[seriesId] = { id: seriesId, scores: {} };
  }
  save(data);
}

/** Записать исход завершённой онлайн-партии в её серию. */
export function recordSeriesResult(gameId: string, myColor: Color, result: GameResult): void {
  if (result === '*') return;
  const data = load();
  const seriesId = data.gameToSeries[gameId] ?? gameId;
  data.gameToSeries[gameId] = seriesId;
  const rec = data.series[seriesId] ?? { id: seriesId, scores: {} };
  const pts =
    result === '1/2-1/2'
      ? 0.5
      : (result === '1-0' && myColor === 'w') || (result === '0-1' && myColor === 'b')
        ? 1
        : 0;
  rec.scores[gameId] = pts;
  data.series[seriesId] = rec;
  save(data);
}

/** Получить счёт серии для текущей партии (null, если серия ещё не началась — меньше 1 завершённой игры). */
export function getSeriesScore(gameId: string): { me: number; opp: number; games: number } | null {
  const data = load();
  const seriesId = data.gameToSeries[gameId];
  if (!seriesId) return null;
  const rec = data.series[seriesId];
  if (!rec) return null;
  const vals = Object.values(rec.scores);
  if (vals.length === 0) return null;
  let me = 0;
  let opp = 0;
  for (const pts of vals) {
    me += pts;
    opp += 1 - pts;
  }
  return { me, opp, games: vals.length };
}

/** Формат счёта серии: «2 : 1» или «1.5 : 0.5». */
export function formatSeriesScore(me: number, opp: number): string {
  const f = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1));
  return `${f(me)} : ${f(opp)}`;
}

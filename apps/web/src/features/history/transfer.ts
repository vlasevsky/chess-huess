import { TIME_CONTROL_PRESETS, timeControlLabel, type SaveGameRequest, type TimeControl, type UUID } from '@chess/contract';
import { create } from 'zustand';
import { api, ApiRequestError, errorCode, getSession, subscribeSession } from '@/features/online/api';
import { onAiGameSavedOnServer } from '@/features/progress/progressSync';
import { ownServerId, readHistory, subscribeHistory, updateHistory, type HistoryEntry } from './historyStore';
import { isMoveTimes, takebacksOf } from './moveTimes';

/**
 * Партии с ИИ из браузера уезжают в аккаунт (контракт §3 «История и статистика»): после входа — вся
 * история гостя, дальше — каждая новая. Запись живёт в браузере, пока сервер не подтвердит, а повтор
 * с тем же id безопасен, поэтому обрыв на любом шаге ничего не теряет.
 */

/** `waiting` — сервер не ответил, попробуем ещё раз сами. */
export const useTransfer = create<{ status: 'idle' | 'running' | 'waiting' }>(() => ({ status: 'idle' }));

/** Сервер посмотрел партию и не принял: повторять то же самое бессмысленно. */
const REJECTED = new Set(['illegal_move', 'invalid_params', 'forbidden']);
const RETRY_MS = 15_000;
const RETRY_MAX_MS = 5 * 60_000;

const UUID_RE = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

const accountId = (): UUID | null => {
  const s = getSession();
  return s.status === 'account' ? s.profile.id : null;
};

const patch = (id: string, change: Partial<HistoryEntry>) =>
  updateHistory((list) => list.map((e) => (e.id === id ? { ...e, ...change } : e)));

/** Партия с ИИ этого аккаунта, которой ещё нет на сервере. Партии гостя ждут его же. */
export const isPending = (e: HistoryEntry, account: UUID): boolean =>
  e.mode === 'ai' && (e.owner === undefined || e.owner === account) && !e.sent && !e.rejected;

/** Старые записи хранят контроль времени только в подписи: «24 хода · 3+2». */
function timeControlOf(e: HistoryEntry): TimeControl | null {
  if (e.timeControl !== undefined) return e.timeControl;
  const label = e.meta.split(' · ').at(-1);
  return TIME_CONTROL_PRESETS.find((tc) => timeControlLabel(tc) === label) ?? null;
}

export function toSaveRequest(e: HistoryEntry): SaveGameRequest | null {
  const ai = (e.me === 'w' ? e.black : e.white).avatar;
  if (typeof ai !== 'object' || !e.endReason) return null;
  // Испорченное время не должно стоить игроку партии: уходит без него.
  const takebacks = takebacksOf(e.takebacks);
  return {
    aiLevel: ai.aiLevel,
    color: e.me,
    timeControl: timeControlOf(e),
    moves: e.ucis,
    result: e.result,
    endReason: e.endReason,
    finishedAt: e.playedAt,
    ...(isMoveTimes(e.moveTimesMs, e.ucis.length) ? { moveTimesMs: e.moveTimesMs } : {}),
    ...(takebacks === undefined ? {} : { takebacks }),
  };
}

/** Id партии на сервере. Свой придумываем до отправки и сохраняем: повтор обязан уйти с тем же. */
function serverIdOf(e: HistoryEntry): UUID | null {
  const own = ownServerId(e);
  if (UUID_RE.test(own)) return own;
  const b = crypto.getRandomValues(new Uint8Array(16));
  b[6] = (b[6]! & 0x0f) | 0x40;
  b[8] = (b[8]! & 0x3f) | 0x80;
  const hex = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  const id = hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5');
  return patch(e.id, { serverId: id }) ? id : null;
}

async function sendAll(me: UUID): Promise<void> {
  if (readHistory().some((e) => e.mode === 'ai' && e.owner === undefined)) {
    // Сначала закрепляем всё за аккаунтом: если перенос прервётся, остаток не уйдёт следующему игроку.
    updateHistory((list) => list.map((e) => (e.mode === 'ai' && e.owner === undefined ? { ...e, owner: me } : e)));
  }
  for (;;) {
    if (accountId() !== me) return;
    // Список читаем заново: пока шёл запрос, могла закончиться ещё одна партия.
    const e = readHistory().find((x) => isPending(x, me));
    if (!e) break;
    const req = toSaveRequest(e);
    const id = req && serverIdOf(e);
    let done: Partial<HistoryEntry> = { sent: true };
    if (!req) done = { rejected: true };
    else if (!id) throw new Error('Хранилище браузера недоступно');
    else {
      try {
        await api.saveGame(id, req);
        onAiGameSavedOnServer(id);
      } catch (err) {
        if (!REJECTED.has(errorCode(err))) throw err;
        console.warn('Партия не принята сервером', id, err);
        done = { rejected: true };
      }
    }
    if (!patch(e.id, done)) throw new Error('Хранилище браузера недоступно');
  }
  // Гость стал аккаунтом — его онлайн-партии уже на сервере, копия в браузере не нужна.
  // Вошёл в другой аккаунт — их там нет, запись остаётся гостю.
  for (const e of readHistory()) {
    if (e.mode !== 'online' || e.foreignTo === me) continue;
    if (accountId() !== me) return;
    try {
      await api.getGame(e.id);
      updateHistory((list) => list.filter((x) => x.id !== e.id));
    } catch (err) {
      if (errorCode(err) !== 'not_found') throw err;
      patch(e.id, { foreignTo: me });
    }
  }
}

const hasWork = (me: UUID) =>
  readHistory().some((e) => isPending(e, me) || (e.mode === 'online' && e.foreignTo !== me));

let running: Promise<void> | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;
let failures = 0;

function stopTimer() {
  if (timer) clearTimeout(timer);
  timer = null;
}

/** Отправляет всё, что ждёт. Не бросает; не вышло — повторит сама. */
export function transferHistory(): Promise<void> {
  if (running) return running;
  stopTimer();
  const me = accountId();
  if (!me || !hasWork(me)) {
    failures = 0;
    useTransfer.setState({ status: 'idle' });
    return Promise.resolve();
  }
  // Отдельной микрозадачей: запись в историю сразу зовёт нас снова, и `running` к этому времени уже стоит.
  running = Promise.resolve()
    .then(() => sendAll(me))
    .then(
      () => {
        failures = 0;
        useTransfer.setState({ status: 'idle' });
      },
      (e: unknown) => {
        console.warn('Партии пока не отправлены', e);
        const wait = Math.min(RETRY_MS * 2 ** failures++, RETRY_MAX_MS);
        const asked = e instanceof ApiRequestError ? (e.retryAfter ?? 0) * 1000 : 0;
        useTransfer.setState({ status: 'waiting' });
        timer = setTimeout(() => void transferHistory(), Math.max(wait, asked));
      },
    )
    .finally(() => {
      running = null;
      // Пока отправляли, вошёл другой игрок.
      if (accountId() !== me) void transferHistory();
    });
  useTransfer.setState({ status: 'running' });
  return running;
}

/** Следит за входом, новыми партиями и связью. Один на экран (`GuestBadge`). */
export function watchTransfer(): () => void {
  const start = () => void transferHistory();
  start();
  const off = [subscribeSession(start), subscribeHistory(start)];
  window.addEventListener('online', start);
  return () => {
    off.forEach((f) => f());
    window.removeEventListener('online', start);
    stopTimer();
  };
}

/** Только для тестов. */
export function __resetTransfer() {
  stopTimer();
  running = null;
  failures = 0;
  useTransfer.setState({ status: 'idle' });
}

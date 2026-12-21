import { Client } from '@stomp/stompjs';
import { gameActivityDestination, gameReactionDestination, gameTopic, type ActivityMessage, type GameEvent, type ReactionId } from '@chess/contract';
import { freshAccessToken, wsUrl } from './api';

export type SocketStatus = 'connecting' | 'online' | 'reconnecting';

/** Heart-beat STOMP в обе стороны, как у сервера (контракт §4, CHE-31). */
const HEARTBEAT_MS = 10_000;

export interface GameSocket {
  /** Сигнал активности `SEND /app/games/{id}/activity`; без связи — молча пропускается. */
  activity: (active: boolean) => void;
  /** Быстрая фраза-реакция `SEND /app/games/{id}/reaction`. */
  react?: (code: ReactionId) => void;
  close: () => void;
}

/**
 * Подписка на события партии (contract §4). Переподключается сама;
 * после каждого (пере)подключения зовёт onConnected — там клиент сверяет партию через GET
 * (порядок «подписка, потом GET» не теряет ход между ними).
 */
export function subscribeGame(
  gameId: string,
  handlers: {
    onEvent: (e: GameEvent) => void;
    onStatus: (s: SocketStatus) => void;
    onConnected: () => void;
  },
): GameSocket {
  let closed = false;
  const client = new Client({
    brokerURL: wsUrl(),
    reconnectDelay: 2000,
    heartbeatIncoming: HEARTBEAT_MS,
    heartbeatOutgoing: HEARTBEAT_MS,
    beforeConnect: async (c) => {
      c.connectHeaders = { Authorization: `Bearer ${await freshAccessToken()}` };
    },
    onConnect: () => {
      client.subscribe(gameTopic(gameId), (frame) => handlers.onEvent(JSON.parse(frame.body) as GameEvent));
      handlers.onStatus('online');
      handlers.onConnected();
    },
    onWebSocketClose: () => {
      if (!closed) handlers.onStatus('reconnecting');
    },
  });

  // Браузер сообщил, что сети нет: не ждём таймаута heart-beat, сразу рвём и переподключаемся.
  const offline = () => {
    if (closed) return;
    handlers.onStatus('reconnecting');
    client.forceDisconnect();
  };
  window.addEventListener('offline', offline);

  handlers.onStatus('connecting');
  client.activate();
  return {
    activity: (active) => {
      if (!client.connected) return;
      const body: ActivityMessage = { active };
      client.publish({ destination: gameActivityDestination(gameId), body: JSON.stringify(body) });
    },
    react: (code) => {
      if (!client.connected) return;
      client.publish({ destination: gameReactionDestination(gameId), body: JSON.stringify({ code }) });
    },
    close: () => {
      closed = true;
      window.removeEventListener('offline', offline);
      void client.deactivate();
    },
  };
}

/** Не чаще раза в 15 с шлём `{ active: true }` (контракт §4, «Активность»). */
export const ACTIVITY_THROTTLE_MS = 15_000;

/**
 * Сигналы активности: движение мыши, клавиши, касания и возврат на вкладку — `{ active: true }`
 * не чаще раза в 15 с; скрытие вкладки — сразу `{ active: false }`.
 * Возвращает `reset()` — звать после (пере)подключения: новая подписка уже считается активностью.
 */
export function trackActivity(send: (active: boolean) => void, now = () => Date.now()) {
  let last = now();
  let hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';

  const active = () => {
    // После скрытия возврат на вкладку сообщаем сразу: статус сменился.
    if (!hidden && now() - last < ACTIVITY_THROTTLE_MS) return;
    hidden = false;
    last = now();
    send(true);
  };
  const visibility = () => {
    if (document.visibilityState === 'hidden') {
      if (hidden) return;
      hidden = true;
      send(false);
    } else active();
  };

  const events = ['pointermove', 'pointerdown', 'keydown', 'touchstart'] as const;
  for (const e of events) window.addEventListener(e, active, { passive: true });
  document.addEventListener('visibilitychange', visibility);
  return {
    reset: () => {
      last = now();
    },
    stop: () => {
      for (const e of events) window.removeEventListener(e, active);
      document.removeEventListener('visibilitychange', visibility);
    },
  };
}

import { Client } from '@stomp/stompjs';
import { gameTopic, type GameEvent } from '@chess/contract';
import { freshAccessToken, wsUrl } from './api';

export type SocketStatus = 'connecting' | 'online' | 'reconnecting';

/**
 * Подписка на события партии (contract §4). Переподключается сама;
 * после каждого (пере)подключения зовёт onConnected — там клиент сверяет партию через GET.
 */
export function subscribeGame(
  gameId: string,
  handlers: {
    onEvent: (e: GameEvent) => void;
    onStatus: (s: SocketStatus) => void;
    onConnected: () => void;
  },
): () => void {
  const client = new Client({
    brokerURL: wsUrl(),
    reconnectDelay: 2000,
    heartbeatIncoming: 20000,
    heartbeatOutgoing: 20000,
    beforeConnect: async (c) => {
      c.connectHeaders = { Authorization: `Bearer ${await freshAccessToken()}` };
    },
    onConnect: () => {
      client.subscribe(gameTopic(gameId), (frame) => handlers.onEvent(JSON.parse(frame.body) as GameEvent));
      handlers.onStatus('online');
      handlers.onConnected();
    },
    onWebSocketClose: () => handlers.onStatus('reconnecting'),
  });
  handlers.onStatus('connecting');
  client.activate();
  return () => {
    void client.deactivate();
  };
}

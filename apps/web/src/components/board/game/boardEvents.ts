/**
 * События доски для будущего звука (CHE-39, AGENTS.md п. 7: в v1.0 звука нет, хуки есть).
 * Доска сообщает о сыгранном ходе один раз — в момент `playMove`. Позиция целиком
 * (`loadMoves`: восстановление, реконнект) событий не шлёт: пропущенные ходы не озвучиваются.
 */
export interface BoardMoveEvent {
  /** Номер полухода после хода (1 — первый ход белых). */
  ply: number;
  from: string;
  to: string;
  san: string;
  capture: boolean;
  castle: boolean;
  promotion: boolean;
  check: boolean;
  mate: boolean;
  /** Через сколько мс фигура встанет на клетку — синхронизировать звук постановки/взятия. */
  landsInMs: number;
}

type Listener = (event: BoardMoveEvent) => void;

const listeners = new Set<Listener>();

/** Подписка на ходы доски. Возвращает отписку. */
export function onBoardMove(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function emitBoardMove(event: BoardMoveEvent) {
  for (const listener of listeners) {
    try {
      listener(event);
    } catch (error) {
      // Слушатель (звук) не должен ломать ход.
      console.error(error);
    }
  }
}

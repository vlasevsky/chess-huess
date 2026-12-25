/** Сколько эмоция видна (CHE-254). */
export const EMOTE_MS = 3000;

/** Партия, в которой скрыты эмоции соперника. Одна запись: следующая партия начинается со всеми эмоциями. */
const KEY = 'chess.emotesHidden';

export function emotesHiddenIn(gameId: string): boolean {
  try {
    return localStorage.getItem(KEY) === gameId;
  } catch {
    return false;
  }
}

export function hideEmotesIn(gameId: string): void {
  try {
    localStorage.setItem(KEY, gameId);
  } catch {
    // Хранилище закрыто: скрыты до обновления вкладки.
  }
}

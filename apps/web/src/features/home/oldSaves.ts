/**
 * Записи, которые сайт больше не читает (CHE-222): незаконченная партия «вдвоём на одном экране» и итог последней партии.
 * Стираем у тех, кто играл раньше.
 */
const OLD_KEYS = ['chess.local', 'chess.lastGame'];

export function dropOldSaves(): void {
  try {
    for (const key of OLD_KEYS) localStorage.removeItem(key);
  } catch {
    // localStorage закрыт: стирать нечего
  }
}

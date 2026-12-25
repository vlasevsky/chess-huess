interface PersistedStore {
  /** Нет, если `localStorage` недоступен (Node, закрыт в браузере): тогда zustand не подключает сохранение. */
  persist?: { getOptions: () => { name?: string }; rehydrate: () => Promise<void> | void };
}

/** Перечитывает стор из `localStorage`. Без хранилища перечитывать нечего: стор живёт в памяти. */
export function rehydrate(store: PersistedStore): void {
  void store.persist?.rehydrate();
}

/**
 * Подхватывает запись стора из другой вкладки. Без этого вкладка со старым состоянием
 * второй раз выдаёт награду за день и затирает баланс мозгов.
 */
export function syncAcrossTabs(store: PersistedStore): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('storage', (e) => {
    if (e.key === store.persist?.getOptions().name && e.newValue !== null) rehydrate(store);
  });
  // Вкладка из кэша «назад/вперёд» пропустила события: иначе открытие магазина записало бы старый баланс (CHE-265).
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) rehydrate(store);
  });
}

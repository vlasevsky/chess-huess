interface PersistedStore {
  persist: { getOptions: () => { name?: string }; rehydrate: () => Promise<void> | void };
}

/**
 * Подхватывает запись стора из другой вкладки. Без этого вкладка со старым состоянием
 * второй раз выдаёт награду за день и затирает баланс мозгов.
 */
export function syncAcrossTabs(store: PersistedStore): void {
  if (typeof window === 'undefined') return;
  window.addEventListener('storage', (e) => {
    if (e.key === store.persist.getOptions().name && e.newValue !== null) void store.persist.rehydrate();
  });
}

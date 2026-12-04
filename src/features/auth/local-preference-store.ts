type LocalPreferenceStore<T extends string> = {
  getSnapshot: () => T;
  getServerSnapshot: () => T;
  set: (value: T) => void;
  subscribe: (onStoreChange: () => void) => () => void;
};

export function createLocalPreferenceStore<T extends string>(
  key: string,
  fallback: T,
  isValid: (value: string) => value is T,
): LocalPreferenceStore<T> {
  let currentValue = fallback;
  const listeners = new Set<() => void>();

  function getSnapshot(): T {
    try {
      const saved = window.localStorage.getItem(key);
      if (saved === null) return currentValue;
      if (isValid(saved)) {
        currentValue = saved;
        return saved;
      }
      return fallback;
    } catch {
      return currentValue;
    }
  }

  function subscribe(onStoreChange: () => void): () => void {
    listeners.add(onStoreChange);
    const handleStorage = (event: StorageEvent) => {
      if (event.key !== key && event.key !== null) return;
      currentValue = event.newValue !== null && isValid(event.newValue)
        ? event.newValue
        : fallback;
      onStoreChange();
    };
    window.addEventListener("storage", handleStorage);

    return () => {
      listeners.delete(onStoreChange);
      window.removeEventListener("storage", handleStorage);
    };
  }

  return {
    getSnapshot,
    getServerSnapshot: () => fallback,
    set(value) {
      currentValue = value;
      try {
        window.localStorage.setItem(key, value);
      } catch {
        // Keep the preference for this page session when persistence is unavailable.
      }
      listeners.forEach((listener) => listener());
    },
    subscribe,
  };
}

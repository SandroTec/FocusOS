const PREFIX = 'focusos.demo.data.';
const memory = new Map<string, string>();

/** Reads temporary demo state, falling back to fresh example data. */
export function readDemo<T>(key: string, fallback: () => T): T {
  try {
    const raw = sessionStorage.getItem(PREFIX + key) ?? memory.get(key);
    return raw ? JSON.parse(raw) as T : fallback();
  } catch { return fallback(); }
}

/** Keeps demo changes in this tab only, with an in-memory fallback. */
export function writeDemo<T>(key: string, value: T): void {
  const raw = JSON.stringify(value);
  memory.set(key, raw);
  try { sessionStorage.setItem(PREFIX + key, raw); } catch { /* Storage is optional. */ }
}

/** Clears temporary state when a visitor exits the demo. */
export function clearDemoData(): void {
  memory.clear();
  for (const key of ['activities', 'goals', 'definitions', 'projects', 'appearance', 'intro']) {
    try { sessionStorage.removeItem(PREFIX + key); } catch { /* Storage is optional. */ }
  }
}

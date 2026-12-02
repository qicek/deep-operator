import type { RunState } from './progress';

export const SAVE_KEY = 'deep-operator/run/v1';

export type Storage = { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void };

export function saveRun(store: Storage, s: RunState) {
  try {
    store.setItem(SAVE_KEY, JSON.stringify(s));
  } catch {
    // Brak miejsca lub tryb prywatny — gra działa dalej bez zapisu.
  }
}

export function loadRun(store: Storage): RunState | null {
  try {
    const raw = store.getItem(SAVE_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as RunState;
    return s && s.version === 1 && typeof s.seed === 'string' ? s : null;
  } catch {
    return null;
  }
}

export function clearRun(store: Storage) {
  try {
    store.removeItem(SAVE_KEY);
  } catch {
    /* nic */
  }
}

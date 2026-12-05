import { useSyncExternalStore } from "react";

const TICK_MS = 60_000;

// One interval shared by every subscriber (a list can show dozens of badges).
// It only runs while at least one component is mounted and reading the time.
let current = 0;
let timer: ReturnType<typeof setInterval> | null = null;
const listeners = new Set<() => void>();

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    current = Date.now();
    timer = setInterval(() => {
      current = Date.now();
      listeners.forEach((notify) => notify());
    }, TICK_MS);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0) {
      if (timer) clearInterval(timer);
      timer = null;
      current = 0; // the next mount starts from a fresh clock reading
    }
  };
}

function getSnapshot(): number {
  if (current === 0) current = Date.now();
  return current;
}

// The server has no meaningful "now": 0 tells consumers to render a neutral
// placeholder so server and first client render always match.
function getServerSnapshot(): number {
  return 0;
}

/**
 * Current time in epoch milliseconds, refreshed every 60 seconds. Returns 0
 * during server rendering and hydration only.
 */
export function useNow(): number {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}

import { apiClient } from "@/infrastructure/api/client";
import { authStorage } from "@/infrastructure/auth/tokenStorage";

/**
 * Saved list filters (search, filter chips, date range) — one JSON object per
 * screen ("scope"), stored per user on the server:
 *   GET    /saved-filters/          -> { filters: { [scope]: object } }
 *   PUT    /saved-filters/<scope>/  <- { filters: object }
 *   DELETE /saved-filters/<scope>/
 *
 * The app reads everything ONCE after sign-in and keeps it in memory, so a
 * screen opens already filtered; changes are written back in the background.
 */
export type SavedFilterMap = Record<string, unknown>;

const SAVE_DEBOUNCE_MS = 400;
const LOAD_TIMEOUT_MS = 4000;

let cache: SavedFilterMap = {};
let cacheOwner: string | null = null;
let loadPromise: Promise<void> | null = null;
const timers = new Map<string, number>();

function currentUserId(): string | null {
  return authStorage.getUser()?.id ?? null;
}

/** Drop everything remembered for a previous user (logout / switched account). */
function resetIfUserChanged(): void {
  const owner = currentUserId();
  if (owner === cacheOwner) return;
  timers.forEach((timer) => window.clearTimeout(timer));
  timers.clear();
  cache = {};
  loadPromise = null;
  cacheOwner = owner;
}

async function fetchAll(): Promise<void> {
  try {
    const { data } = await apiClient.get<{ filters?: SavedFilterMap }>("/saved-filters/");
    cache = data?.filters && typeof data.filters === "object" ? data.filters : {};
  } catch {
    // Filters are a convenience: if they can't be read the screens simply start unfiltered.
    cache = {};
  }
}

export const SavedFilterService = {
  /**
   * Loads every saved filter of the signed-in user (once per session).
   * Never rejects and never waits longer than a few seconds.
   */
  load(): Promise<void> {
    resetIfUserChanged();
    if (!loadPromise) {
      const request = fetchAll();
      const timeout = new Promise<void>((resolve) => window.setTimeout(resolve, LOAD_TIMEOUT_MS));
      loadPromise = Promise.race([request, timeout]);
    }
    return loadPromise;
  },

  /** Synchronous read of what is remembered for a screen (undefined = nothing saved). */
  get(scope: string): unknown {
    resetIfUserChanged();
    return cache[scope];
  },

  /**
   * Remember a screen's filters. `null` forgets them (the "Clear all" case).
   * The in-memory copy updates at once; the server write is debounced and keeps
   * running even if the screen is left before it fires.
   */
  set(scope: string, value: unknown | null): void {
    resetIfUserChanged();
    if (value === null) delete cache[scope];
    else cache[scope] = value;

    const pending = timers.get(scope);
    if (pending !== undefined) window.clearTimeout(pending);

    timers.set(
      scope,
      window.setTimeout(() => {
        timers.delete(scope);
        const request =
          value === null
            ? apiClient.delete(`/saved-filters/${scope}/`)
            : apiClient.put(`/saved-filters/${scope}/`, { filters: value });
        request.catch(() => {
          // Best effort: the filter still works for this session.
        });
      }, SAVE_DEBOUNCE_MS),
    );
  },

  /** Forget the in-memory copy (e.g. on logout). Server data is untouched. */
  reset(): void {
    timers.forEach((timer) => window.clearTimeout(timer));
    timers.clear();
    cache = {};
    loadPromise = null;
    cacheOwner = null;
  },
};

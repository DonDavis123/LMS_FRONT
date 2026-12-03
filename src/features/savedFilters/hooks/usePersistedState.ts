"use client";

import { useCallback, useRef, useState } from "react";
import { SavedFilterService } from "@/features/savedFilters/services/SavedFilterService";

/**
 * `useState` whose value is remembered per user on the server until it is
 * cleared (set back to `defaultValue`).
 *
 * - `scope` is the screen key, e.g. "leads" (a-z, 0-9, "_" or "-").
 * - `restore` turns whatever was saved into a valid value (or `null` to ignore it).
 * - `serialize` turns the value into the JSON that is saved.
 * Saved filters are read once after sign-in (dashboard layout), so the very
 * first render already has them: no flash of unfiltered data, no second fetch.
 */
export function usePersistedState<T>(
  scope: string,
  defaultValue: T,
  restore: (saved: unknown) => T | null,
  serialize: (value: T) => unknown = (value) => value,
): [T, (next: T | ((prev: T) => T)) => void] {
  const [value, setValue] = useState<T>(() => restore(SavedFilterService.get(scope)) ?? defaultValue);
  const latest = useRef(value);
  // The helpers may be re-created by the caller on every render; keep the setter stable.
  const config = useRef({ defaultValue, serialize });
  config.current = { defaultValue, serialize };

  const update = useCallback(
    (next: T | ((prev: T) => T)) => {
      const resolved = typeof next === "function" ? (next as (prev: T) => T)(latest.current) : next;
      latest.current = resolved;
      setValue(resolved);

      const { defaultValue: base, serialize: toJson } = config.current;
      const payload = toJson(resolved);
      const isDefault = JSON.stringify(payload) === JSON.stringify(toJson(base));
      SavedFilterService.set(scope, isDefault ? null : payload);
    },
    [scope],
  );

  return [value, update];
}

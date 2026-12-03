"use client";

import { useCallback, useMemo } from "react";
import type { FilterCondition } from "@/shared/components/FilterBar";
import {
  EMPTY_DATE_RANGE,
  detectPreset,
  presetRange,
  type DateRange,
  type DateRangePreset,
} from "@/shared/utils/dateRangeFilter";
import { usePersistedState } from "./usePersistedState";

export interface ListFilterState {
  search: string;
  filters: FilterCondition[];
  dateRange: DateRange;
}

const DEFAULT_STATE: ListFilterState = { search: "", filters: [], dateRange: EMPTY_DATE_RANGE };

const SEARCH_MAX_LENGTH = 100; // same limit as SearchBox / the backend
const RELATIVE_PRESETS: DateRangePreset[] = ["today", "yesterday", "last7", "month"];

function isCondition(value: unknown): value is FilterCondition {
  if (!value || typeof value !== "object") return false;
  const c = value as Record<string, unknown>;
  return typeof c.field === "string" && typeof c.operator === "string" && "value" in c;
}

function isoDay(value: unknown): string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : "";
}

/** Accepts only well-formed saved data, so an old/odd value can never break a screen. */
function restore(saved: unknown): ListFilterState | null {
  if (!saved || typeof saved !== "object") return null;
  const data = saved as Record<string, unknown>;

  const search = typeof data.search === "string" ? data.search.trim().slice(0, SEARCH_MAX_LENGTH) : "";
  const filters = Array.isArray(data.filters) ? data.filters.filter(isCondition) : [];

  // "Today" / "Last 7 days" etc. are saved by name and recalculated now, so they
  // don't silently turn into last week's dates.
  const preset = data.datePreset as DateRangePreset | undefined;
  let dateRange: DateRange = EMPTY_DATE_RANGE;
  if (preset && RELATIVE_PRESETS.includes(preset)) {
    dateRange = presetRange(preset);
  } else if (data.dateRange && typeof data.dateRange === "object") {
    const range = data.dateRange as Record<string, unknown>;
    dateRange = { from: isoDay(range.from), to: isoDay(range.to) };
  }

  return { search, filters, dateRange };
}

function serialize(state: ListFilterState): unknown {
  const preset = detectPreset(state.dateRange);
  const out: Record<string, unknown> = {};
  if (state.search) out.search = state.search;
  if (state.filters.length > 0) out.filters = state.filters;
  if (preset && RELATIVE_PRESETS.includes(preset)) out.datePreset = preset;
  else if (state.dateRange.from || state.dateRange.to) out.dateRange = state.dateRange;
  return out;
}

/**
 * Search text, filter chips and date range of a list screen, remembered until
 * the user clears them. Drop-in for the three `useState` calls the list pages
 * used to have; the setters keep the same shape (and are stable).
 */
export function usePersistedListFilters(scope: string) {
  const [state, setState] = usePersistedState<ListFilterState>(scope, DEFAULT_STATE, restore, serialize);
  const setSearch = useCallback((search: string) => setState((prev) => ({ ...prev, search })), [setState]);
  const setFilters = useCallback((filters: FilterCondition[]) => setState((prev) => ({ ...prev, filters })), [setState]);
  const setDateRange = useCallback((dateRange: DateRange) => setState((prev) => ({ ...prev, dateRange })), [setState]);

  return useMemo(
    () => ({
      search: state.search,
      filters: state.filters,
      dateRange: state.dateRange,
      setSearch,
      setFilters,
      setDateRange,
    }),
    [state, setSearch, setFilters, setDateRange],
  );
}

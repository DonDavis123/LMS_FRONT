"use client";

import { useCallback, useRef, useState } from "react";
import { SavedFilterService } from "@/features/savedFilters/services/SavedFilterService";
import type { SortDirection, SortState } from "@/shared/types/sort";

/**
 * Where a table was left: its page, rows per page and sort order, remembered
 * per user on the server (through the saved-filters API) so opening a record
 * and coming back lands on the same page of the same list, even after a reload
 * or restart.
 *
 * Every table shares ONE saved entry (`list-pages`, a map keyed by table), so
 * adding a table never uses up another of the user's saved-filter slots. The
 * sort is remembered with the page because page 2 of a different sort order is
 * a different set of rows.
 *
 * Only what differs from the defaults is stored: a table on page 1, with the
 * default page size and sort, leaves no trace. The setters are stable and keep
 * the `useState` shape, so `setPage(1)` after a filter change still works.
 */
const SCOPE = "list-pages";
const MAX_PAGE = 100_000;
const MAX_PAGE_SIZE = 200;
const MAX_KEY_LENGTH = 50;

interface Options {
  defaultPageSize: number;
  /** The table's sort when the user has not chosen one (default: none). */
  defaultSort?: SortState | null;
}

interface View {
  page: number;
  pageSize: number;
  sort: SortState | null;
}

function asRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

function validSort(value: unknown): SortState | null | undefined {
  if (value === null) return null; // an explicit "no sort"
  if (!value || typeof value !== "object") return undefined;
  const { field, direction } = value as { field?: unknown; direction?: unknown };
  if (typeof field !== "string" || !field || field.length > 60) return undefined;
  if (direction !== "asc" && direction !== "desc") return undefined;
  return { field, direction: direction as SortDirection };
}

/** Accepts only well-formed saved data, so an old/odd value can never break a screen. */
function restore(key: string, defaults: View): View {
  const saved = asRecord(asRecord(SavedFilterService.get(SCOPE))[key]);
  const page = Number(saved.page);
  const pageSize = Number(saved.pageSize);
  const sort = "sort" in saved ? validSort(saved.sort) : undefined;
  return {
    page: Number.isInteger(page) && page >= 1 && page <= MAX_PAGE ? page : defaults.page,
    pageSize: Number.isInteger(pageSize) && pageSize >= 1 && pageSize <= MAX_PAGE_SIZE ? pageSize : defaults.pageSize,
    sort: sort === undefined ? defaults.sort : sort,
  };
}

function sameSort(a: SortState | null, b: SortState | null): boolean {
  return (a?.field ?? null) === (b?.field ?? null) && (a?.direction ?? null) === (b?.direction ?? null);
}

function persist(key: string, view: View, defaults: View): void {
  // Read the latest map at write time: two tables (e.g. the Open and Completed
  // tabs of Tasks) can be on screen together and must not overwrite each other.
  const all = { ...asRecord(SavedFilterService.get(SCOPE)) };
  const entry: Record<string, unknown> = {};
  if (view.page > 1) entry.page = view.page;
  if (view.pageSize !== defaults.pageSize) entry.pageSize = view.pageSize;
  if (!sameSort(view.sort, defaults.sort)) entry.sort = view.sort;

  if (Object.keys(entry).length > 0) all[key] = entry;
  else delete all[key];
  SavedFilterService.set(SCOPE, Object.keys(all).length > 0 ? all : null);
}

export function usePersistedPagination(key: string, { defaultPageSize, defaultSort = null }: Options) {
  if (key.length > MAX_KEY_LENGTH) throw new Error("Pagination key is too long.");

  const defaults = useRef<View>({ page: 1, pageSize: defaultPageSize, sort: defaultSort });
  const [view, setView] = useState<View>(() => restore(key, defaults.current));
  // Several setters can run in one event (setPageSize then setPage(1)); the
  // ref makes each one build on the previous, not on a stale render.
  const latest = useRef(view);

  const apply = useCallback(
    (patch: Partial<View>) => {
      const next = { ...latest.current, ...patch };
      if (next.page === latest.current.page && next.pageSize === latest.current.pageSize && sameSort(next.sort, latest.current.sort)) {
        return;
      }
      latest.current = next;
      setView(next);
      persist(key, next, defaults.current);
    },
    [key],
  );

  const setPage = useCallback(
    (next: number | ((prev: number) => number)) => {
      const value = typeof next === "function" ? next(latest.current.page) : next;
      apply({ page: Math.max(1, Math.floor(value) || 1) });
    },
    [apply],
  );
  const setPageSize = useCallback((next: number) => apply({ pageSize: next }), [apply]);
  const setSort = useCallback((next: SortState | null) => apply({ sort: next }), [apply]);

  return { page: view.page, pageSize: view.pageSize, sort: view.sort, setPage, setPageSize, setSort };
}

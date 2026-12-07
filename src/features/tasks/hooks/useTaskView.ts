"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { usePersistedListFilters } from "@/features/savedFilters/hooks/usePersistedListFilters";
import { usePersistedPagination } from "@/features/savedFilters/hooks/usePersistedPagination";
import { TaskService } from "@/features/tasks/services/TaskService";
import type { Task } from "@/features/tasks/types/task.types";
import {
  COMPLETED_VIEW_FILTER,
  OPEN_VIEW_FILTER,
  stripViewConflicts,
  type TaskView,
} from "@/features/tasks/utils/taskView";
import type { FilterCondition } from "@/shared/components/FilterBar";
import type { PaginationMeta } from "@/shared/types/pagination";
import type { SortState } from "@/shared/types/sort";

const DEFAULT_PAGE_SIZE = 10;
const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  page_size: DEFAULT_PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

/**
 * List state for one tab of the Tasks page (rows, paging, sort and its own
 * remembered search / filters). Each tab calls this once, so the two tabs
 * never share state. Bump `refreshKey` to reload after a change made elsewhere.
 */
export function useTaskView(view: TaskView, refreshKey: number) {
  const { search, filters, setSearch, setFilters } = usePersistedListFilters(
    view === "open" ? "tasks-open" : "tasks-completed"
  );
  const [rows, setRows] = useState<Task[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  // Page, rows per page and sort are remembered per user on the server, one set
  // per tab, so coming back from a task lands on the same page of the same tab.
  const { page, setPage, pageSize, setPageSize, sort, setSort } = usePersistedPagination(
    view === "open" ? "tasks-open" : "tasks-completed",
    {
      defaultPageSize: DEFAULT_PAGE_SIZE,
      defaultSort: view === "completed" ? { field: "completed_at", direction: "desc" } : null,
    }
  );
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  // Typing, filtering and sorting can fire requests faster than the server
  // answers; only the newest request may update the table.
  const latestRequest = useRef(0);

  const requestFilters = useMemo<FilterCondition[]>(
    () => [
      ...stripViewConflicts(filters, view),
      view === "open" ? OPEN_VIEW_FILTER : COMPLETED_VIEW_FILTER,
    ],
    [filters, view]
  );

  const load = useCallback(
    async (requestedPage: number) => {
      const requestId = ++latestRequest.current;
      setIsLoading(true);
      setError(null);

      try {
        const response = await TaskService.getTasksPage({
          page: requestedPage,
          page_size: pageSize,
          filters: requestFilters,
          sort,
          search,
        });
        if (requestId !== latestRequest.current) return;

        // A task that left the last page (or a narrower search) can leave it
        // empty: move to the last valid page and load that instead.
        if (response.pagination.total_pages > 0 && requestedPage > response.pagination.total_pages) {
          setPage(response.pagination.total_pages);
          return;
        }

        setRows(response.results);
        setPagination(response.pagination);
      } catch {
        if (requestId !== latestRequest.current) return;
        setRows([]);
        setError("Couldn't load tasks.");
      } finally {
        if (requestId === latestRequest.current) setIsLoading(false);
      }
    },
    [pageSize, requestFilters, sort, search, setPage]
  );

  useEffect(() => {
    void load(page);
  }, [load, page, refreshKey]);

  // Stable identity: SearchBox debounces on this callback.
  const handleSearchChange = useCallback(
    (next: string) => {
      setSearch(next);
      setPage(1);
    },
    [setSearch, setPage]
  );

  const hasQuery = filters.length > 0 || search.length > 0;

  // Search and filters live in the page header (like Leads), not in the list.
  const toolbarProps = {
    search,
    onSearchChange: handleSearchChange,
    filters,
    onFiltersChange: (next: FilterCondition[]) => {
      setFilters(next);
      setPage(1);
    },
  };

  const listProps = {
    tasks: rows,
    isLoading,
    error,
    search,
    filters,
    sort,
    onSortChange: (next: SortState | null) => {
      setSort(next);
      setPage(1);
    },
    pageSize,
    pagination,
    onPageChange: (next: number) => {
      if (next >= 1 && next <= Math.max(1, pagination.total_pages)) setPage(next);
    },
    onPageSizeChange: (next: number) => {
      setPageSize(next);
      setPage(1);
    },
  };

  return { listProps, toolbarProps, setRows, pagination, isLoading, hasQuery };
}

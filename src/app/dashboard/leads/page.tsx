"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import LeadList from "@/features/leads/components/LeadList";
import { LeadService } from "@/features/leads/services/LeadService";
import type { Lead } from "@/features/leads/types/lead.types";
import type { FilterCondition } from "@/shared/components/FilterBar";
import type { PaginationMeta } from "@/shared/types/pagination";
import { withDateRange } from "@/shared/utils/dateRangeFilter";
import { usePersistedListFilters } from "@/features/savedFilters/hooks/usePersistedListFilters";
import { usePersistedPagination } from "@/features/savedFilters/hooks/usePersistedPagination";

const DEFAULT_PAGE_SIZE = 20;
const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  page_size: DEFAULT_PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

/** True when a Lead Status filter positively picks "Closed" (the only way closed leads are listed). */
function filtersSelectClosed(filters: FilterCondition[]): boolean {
  return filters.some((condition) => {
    if (condition.field !== "lead_status") return false;
    const values =
      condition.operator === "equals"
        ? [condition.value]
        : condition.operator === "in" && Array.isArray(condition.value)
        ? condition.value
        : [];
    return values.some((value) => typeof value === "string" && value.trim().toLowerCase() === "closed");
  });
}

function LeadsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [leads, setLeads] = useState<Lead[]>([]);
  // Search, filters and date range are remembered per user until cleared.
  const { search, filters, dateRange, setSearch, setFilters, setDateRange } = usePersistedListFilters("leads");
  // Page, rows per page and sort are remembered per user on the server, so coming back from a record lands on the same page.
  const { page, setPage, pageSize, setPageSize, sort, setSort } = usePersistedPagination("leads", { defaultPageSize: DEFAULT_PAGE_SIZE });
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [highlightId, setHighlightId] = useState<string | null>(null);

  const handleSearchChange = useCallback((next: string) => {
    setSearch(next);
    setPage(1);
  }, [setSearch, setPage]);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    LeadService.getLeadsPage({ page, page_size: pageSize, search, filters: withDateRange(filters, dateRange), sort })
      .then((data) => {
        if (cancelled) return;
        setLeads(data.results);
        setPagination(data.pagination);
        if (data.pagination.total_pages > 0 && page > data.pagination.total_pages) {
          setPage(data.pagination.total_pages);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load leads from the server.");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, pageSize, search, filters, dateRange, sort, refreshKey, setPage]);

  function showToast(message: string) {
    setToast(message);
    window.setTimeout(() => setToast(null), 3000);
  }

  // Deep link from a "leads need action" notification: apply the filter once, then clean the URL.
  useEffect(() => {
    if (searchParams.get("view") !== "needs-action") return;
    setFilters([
      ...filters.filter((c) => c.field !== "needs_action" && c.field !== "no_action"),
      { field: "needs_action", operator: "equals", value: true },
    ]);
    setPage(1);
    router.replace("/dashboard/leads");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  useEffect(() => {
    const createdId = searchParams.get("created");
    const message =
      createdId
        ? "Lead created successfully"
        : searchParams.get("updated") === "1"
        ? "Lead updated successfully"
        : searchParams.get("deletedMessage")
        ? decodeURIComponent(searchParams.get("deletedMessage") as string)
        : null;

    if (message) {
      showToast(message);
      router.replace("/dashboard/leads");
    }

    if (createdId && createdId !== "1") {
      setHighlightId(createdId);
      const timer = window.setTimeout(() => setHighlightId(null), 2000);
      return () => window.clearTimeout(timer);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  return (
    <>
      <LeadList
        leads={leads}
        refreshKey={refreshKey}
        isLoading={isLoading}
        error={error}
        highlightId={highlightId}
        search={search}
        onSearchChange={handleSearchChange}
        filters={filters}
        onFiltersChange={(next) => {
          setFilters(next);
          setPage(1);
        }}
        dateRange={dateRange}
        onDateRangeChange={(next) => {
          setDateRange(next);
          setPage(1);
        }}
        sort={sort}
        onSortChange={(next) => {
          setSort(next);
          setPage(1);
        }}
        pageSize={pageSize}
        pagination={pagination}
        onPageChange={setPage}
        onPageSizeChange={(next) => {
          setPageSize(next);
          setPage(1);
        }}
        onLeadDeleted={(_id, message) => {
          showToast(message);
          setRefreshKey((value) => value + 1);
        }}
        onLeadUpdated={(updated) => {
          setLeads((prev) => prev.map((lead) => (lead.id === updated.id ? updated : lead)));
          // A closed lead leaves the list unless the list is filtered on "Closed".
          if (updated.lead_status?.trim().toLowerCase() === "closed" && !filtersSelectClosed(filters)) {
            setRefreshKey((value) => value + 1);
          }
        }}
      />

      {toast && (
        <div className="fixed bottom-6 right-6 z-[60] flex items-center gap-2 rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm font-medium text-success shadow-lg animate-toast-in">
          <CheckCircle2 size={16} className="shrink-0 animate-pop-in" />
          {toast}
        </div>
      )}
    </>
  );
}

export default function LeadsPage() {
  return (
    <Suspense fallback={null}>
      <LeadsPageInner />
    </Suspense>
  );
}

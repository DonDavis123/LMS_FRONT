"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import AccountList from "@/features/accounts/components/AccountList";
import { AccountService } from "@/features/accounts/services/AccountService";
import type { Account } from "@/features/accounts/types/account.types";
import type { PaginationMeta } from "@/shared/types/pagination";
import { withDateRange } from "@/shared/utils/dateRangeFilter";
import { usePersistedListFilters } from "@/features/savedFilters/hooks/usePersistedListFilters";
import { usePersistedPagination } from "@/features/savedFilters/hooks/usePersistedPagination";

const DEFAULT_PAGE_SIZE = 10;
const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  page_size: DEFAULT_PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

function AccountsPageInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [accounts, setAccounts] = useState<Account[]>([]);
  // Search, filters and date range are remembered per user until cleared.
  const { search, filters, dateRange, setSearch, setFilters, setDateRange } = usePersistedListFilters("accounts");
  // Page, rows per page and sort are remembered per user on the server, so coming back from a record lands on the same page.
  const { page, setPage, pageSize, setPageSize, sort, setSort } = usePersistedPagination("accounts", { defaultPageSize: DEFAULT_PAGE_SIZE });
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

    AccountService.getAccountsPage({ page, page_size: pageSize, search, filters: withDateRange(filters, dateRange), sort })
      .then((data) => {
        if (cancelled) return;
        setAccounts(data.results);
        setPagination(data.pagination);
        if (data.pagination.total_pages > 0 && page > data.pagination.total_pages) {
          setPage(data.pagination.total_pages);
        }
      })
      .catch(() => {
        if (!cancelled) setError("Couldn't load companies from the server.");
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, pageSize, search, filters, dateRange, sort, refreshKey, setPage]);

  useEffect(() => {
    const createdId = searchParams.get("created");
    const message = createdId
      ? "Company created successfully"
      : searchParams.get("updated") === "1"
      ? "Company updated successfully"
      : null;

    if (message) {
      setToast(message);
      router.replace("/dashboard/accounts");

      if (createdId && createdId !== "1") {
        setHighlightId(createdId);
        window.setTimeout(() => setHighlightId(null), 2000);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  // Dismiss the toast on its own timer. It must not live in the effect above:
  // router.replace() changes searchParams, which re-runs that effect and would
  // cancel the timer before it fires, leaving the toast on screen forever.
  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <>
      <AccountList
        accounts={accounts}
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
        onAccountDeleted={() => setRefreshKey((value) => value + 1)}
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

export default function AccountsPage() {
  return (
    <Suspense fallback={null}>
      <AccountsPageInner />
    </Suspense>
  );
}

"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CheckCircle2 } from "lucide-react";
import CompanyCreateDialog from "@/features/platform/components/CompanyCreateDialog";
import CompanyList from "@/features/platform/components/CompanyList";
import { platformService } from "@/features/platform/services/platformService";
import type {
  CompanyStatus,
  CompanySummary,
  CreateCompanyResult,
} from "@/features/platform/types/platform.types";
import { COMPANY_STATUSES } from "@/features/platform/types/platform.types";
import type { PaginationMeta } from "@/shared/types/pagination";
import { extractApiError } from "@/shared/utils/apiError";
import { usePersistedPagination } from "@/features/savedFilters/hooks/usePersistedPagination";
import { usePersistedState } from "@/features/savedFilters/hooks/usePersistedState";

const DEFAULT_PAGE_SIZE = 10;
const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  page_size: DEFAULT_PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

interface CompanyFilters {
  search: string;
  status: CompanyStatus | "";
}

const DEFAULT_COMPANY_FILTERS: CompanyFilters = { search: "", status: "" };

function restoreCompanyFilters(saved: unknown): CompanyFilters | null {
  if (!saved || typeof saved !== "object") return null;
  const data = saved as Record<string, unknown>;
  const search = typeof data.search === "string" ? data.search.trim().slice(0, 100) : "";
  const status = COMPANY_STATUSES.find((value) => value === data.status) ?? "";
  return { search, status };
}

function serializeCompanyFilters(value: CompanyFilters): unknown {
  const out: Record<string, unknown> = {};
  if (value.search) out.search = value.search;
  if (value.status) out.status = value.status;
  return out;
}

export default function PlatformCompaniesPage() {
  const [companies, setCompanies] = useState<CompanySummary[]>([]);
  // Search and status are remembered per user (with the page below), so the page
  // you come back to is a page of the same list.
  const [{ search, status }, setCompanyFilters] = usePersistedState<CompanyFilters>(
    "platform-companies",
    DEFAULT_COMPANY_FILTERS,
    restoreCompanyFilters,
    serializeCompanyFilters,
  );
  const setSearch = useCallback((next: string) => setCompanyFilters((prev) => ({ ...prev, search: next })), [setCompanyFilters]);
  const setStatus = useCallback((next: CompanyStatus | "") => setCompanyFilters((prev) => ({ ...prev, status: next })), [setCompanyFilters]);
  // Page, rows per page and sort are remembered per user on the server, so coming back from a record lands on the same page.
  const { page, setPage, pageSize, setPageSize, sort, setSort } = usePersistedPagination("platform-companies", { defaultPageSize: DEFAULT_PAGE_SIZE });
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    platformService
      .getCompaniesPage({ page, page_size: pageSize, search, status, sort })
      .then((data) => {
        if (cancelled) return;
        setCompanies(data.results);
        setPagination(data.pagination);
        if (data.pagination.total_pages > 0 && page > data.pagination.total_pages) {
          setPage(data.pagination.total_pages);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(extractApiError(err, "Couldn't load companies from the server."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [page, pageSize, search, status, sort, refreshKey, setPage]);

  function showToast(message: string) {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    setToast(message);
    toastTimer.current = window.setTimeout(() => setToast(null), 3000);
  }

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  const handleSearchChange = useCallback((next: string) => {
    setSearch(next);
    setPage(1);
  }, [setSearch, setPage]);

  function handleCreated(result: CreateCompanyResult) {
    setIsCreateOpen(false);
    showToast(`${result.company.name} was created`);
    // The default order is newest first, so page 1 shows the new company.
    setPage(1);
    setRefreshKey((value) => value + 1);
  }

  return (
    <>
      <CompanyList
        companies={companies}
        isLoading={isLoading}
        error={error}
        search={search}
        onSearchChange={handleSearchChange}
        status={status}
        onStatusChange={(next) => {
          setStatus(next);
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
        onRetry={() => setRefreshKey((value) => value + 1)}
        onCreateClick={() => setIsCreateOpen(true)}
      />

      <CompanyCreateDialog
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onCreated={handleCreated}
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

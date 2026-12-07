"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, CheckCheck } from "lucide-react";
import { CALLS_ENABLED } from "@/features/calls/config";
import CallList from "@/features/calls/components/CallList";
import PlannedCalls from "@/features/calls/components/PlannedCalls";
import CallForm from "@/features/calls/components/CallForm";
import Modal from "@/shared/components/Modal";
import SearchBox from "@/shared/components/SearchBox";
import FilterBar from "@/shared/components/FilterBar";
import SegmentedControl, { type SegmentOption } from "@/shared/components/SegmentedControl";
import { CreateButtonLabel, createButtonClass } from "@/shared/components/FormLayout";
import { useCountUp } from "@/shared/hooks/useCountUp";
import { useCallFilterFields } from "@/features/calls/hooks/useCallFilterFields";
import { CallService } from "@/features/calls/services/CallService";
import type { Call, CallRecordRow, CreateCallPayload, UpdateCallPayload } from "@/features/calls/types/call.types";
import type { PendingRecording } from "@/features/calls/types/callRecording.types";
import { callLoggedMessage } from "@/features/calls/utils/callFormat";
import type { FilterCondition } from "@/shared/components/FilterBar";
import { usePersistedListFilters } from "@/features/savedFilters/hooks/usePersistedListFilters";
import type { PaginationMeta } from "@/shared/types/pagination";
import { usePersistedPagination } from "@/features/savedFilters/hooks/usePersistedPagination";

type CallsView = "planned" | "completed";

type ModalState = { mode: "create" } | { mode: "edit"; call: Call } | null;

const DEFAULT_PAGE_SIZE = 10;

// The table below "Planned Calls" lists calls that are already done: planned
// calls have their own section, so they are left out here.
const DONE_CALLS_FILTER: FilterCondition = {
  field: "status",
  operator: "in",
  value: ["Completed", "Missed"],
};

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  page_size: DEFAULT_PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

export default function CallsPage() {
  const router = useRouter();
  // One row per lead / contact (not one per call).
  const [rows, setRows] = useState<CallRecordRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const { search, filters, setSearch, setFilters } = usePersistedListFilters("calls");
  // Page, rows per page and sort are remembered per user on the server, so coming back from a record lands on the same page.
  const { page, setPage, pageSize, setPageSize, sort, setSort } = usePersistedPagination("calls", { defaultPageSize: DEFAULT_PAGE_SIZE });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [modalState, setModalState] = useState<ModalState>(null);
  const [toast, setToast] = useState<string | null>(null);
  // One card, two views: upcoming calls and calls that already happened.
  const [view, setView] = useState<CallsView>("planned");
  const [plannedTotal, setPlannedTotal] = useState<number | null>(null);
  // Bumped whenever a call changes so the Planned Calls section reloads too.
  const [plannedRefreshKey, setPlannedRefreshKey] = useState(0);
  // Typing, filtering and sorting can fire requests faster than the server
  // answers; only the newest request may update the table.
  const latestRequest = useRef(0);

  const load = useCallback(
    async (requestedPage = page) => {
      const requestId = ++latestRequest.current;
      setIsLoading(true);
      setError(null);

      try {
        const response = await CallService.getCallRecordsPage(requestedPage, pageSize, sort, [...filters, DONE_CALLS_FILTER], search);
        if (requestId !== latestRequest.current) return;

        // A record deleted from the last page (or a narrower search) can leave
        // it empty: move to the last valid page and load that instead.
        if (response.pagination.total_pages > 0 && requestedPage > response.pagination.total_pages) {
          setPage(response.pagination.total_pages);
          return;
        }

        setRows(response.results);
        setPagination(response.pagination);
        setPage(response.pagination.page);
      } catch {
        if (requestId !== latestRequest.current) return;
        setRows([]);
        setError("Couldn't load calls.");
      } finally {
        if (requestId === latestRequest.current) setIsLoading(false);
      }
    },
    [page, pageSize, sort, filters, search, setPage],
  );

  // Stable identity: SearchBox debounces on this callback.
  const handleSearchChange = useCallback((next: string) => {
    setSearch(next);
    setPage(1);
  }, [setSearch, setPage]);

  useEffect(() => {
    if (!CALLS_ENABLED) {
      router.replace("/dashboard");
      return;
    }
    void load(page);
  }, [page, load, router]);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  async function handleCreate(payload: CreateCallPayload, recording?: PendingRecording | null) {
    const { recordingError } = await CallService.createCallWithRecording(payload, recording);
    setToast(callLoggedMessage(recordingError));
    setModalState(null);
    setPage(1);
    setPlannedRefreshKey((value) => value + 1);
    await load(1);
  }

  async function handleUpdate(call: Call, payload: UpdateCallPayload) {
    await CallService.updateCall(call.id, payload);
    setToast("Call updated successfully");
    setModalState(null);
    setPlannedRefreshKey((value) => value + 1);
    await load(page);
  }

  const filterFields = useCallFilterFields();
  const hasQuery = filters.length > 0 || search.length > 0;
  const shownPlanned = useCountUp(plannedTotal ?? 0);
  const shownCompleted = useCountUp(pagination.total);
  const viewOptions: SegmentOption<CallsView>[] = [
    {
      value: "planned",
      label: (
        <span className="inline-flex items-center gap-1.5">
          <CalendarClock size={14} aria-hidden="true" />
          Planned
        </span>
      ),
      badge: plannedTotal === null ? undefined : shownPlanned,
    },
    {
      value: "completed",
      label: (
        <span className="inline-flex items-center gap-1.5">
          <CheckCheck size={14} aria-hidden="true" />
          Completed
        </span>
      ),
      // With a search or filter the total no longer means "all completed", so no badge then.
      badge: hasQuery || (isLoading && pagination.total === 0) ? undefined : shownCompleted,
    },
  ];

  if (!CALLS_ENABLED) return null;

  return (
    <>
      <div className="lp-card lp-list-page">
        <div className="lp-list-head flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-3 py-2.5 sm:px-4">
          <div className="lp-head-title order-1 min-w-0">
            <h1 className="font-serif text-lg leading-tight text-fg">Calls</h1>
            <p className="text-xs text-ink-soft">
              {view === "planned" ? "Upcoming calls, soonest first" : "Completed and missed calls, latest per lead or contact"}
            </p>
          </div>
          {/* Same arrangement as Leads / Contacts: search + filter in the header (completed view only;
              Planned has neither). The tabs come last in the DOM (so the phone layout styles the
              search box) but are shown first. */}
          <div className="lp-head-tools order-3 flex w-full min-w-0 flex-wrap items-center gap-2 sm:order-2 sm:w-auto sm:flex-1 sm:px-2">
            {view === "completed" && (
              <>
                <SearchBox value={search} onSearchChange={handleSearchChange} placeholder="Search calls" ariaLabel="Search calls" />
                <FilterBar
                  fields={filterFields}
                  filters={filters}
                  onChange={(next) => {
                    setFilters(next);
                    setPage(1);
                  }}
                />
              </>
            )}
            <div className="order-first max-w-full overflow-x-auto sm:mr-1">
              <SegmentedControl options={viewOptions} value={view} onChange={setView} label="Calls view" mode="toggle" size="sm" />
            </div>
          </div>
          <div className="lp-head-actions order-2 ml-auto flex gap-2 sm:order-3">
            <button type="button" onClick={() => setModalState({ mode: "create" })} className={createButtonClass}>
              <CreateButtonLabel>Log a Call</CreateButtonLabel>
            </button>
          </div>
        </div>

        {/* Both views stay mounted so the tab counts stay current; only the active one is shown. */}
        <div className={view === "planned" ? "flex min-h-0 flex-1 flex-col animate-tab-panel" : "hidden"}>
      <PlannedCalls
        onTotalChange={setPlannedTotal}
        onCreateClick={() => setModalState({ mode: "create" })}
        refreshKey={plannedRefreshKey}
        onEditClick={(call) => setModalState({ mode: "edit", call })}
        onOpenClick={(call) => router.push(`/dashboard/calls/${call.id}`)}
        onDeleted={() => void load(page)}
      />

        </div>

        <div className={view === "completed" ? "flex min-h-0 flex-1 flex-col animate-tab-panel" : "hidden"}>
      <CallList
        onCreateClick={() => setModalState({ mode: "create" })}
        rows={rows}
        pagination={pagination}
        isLoading={isLoading}
        error={error}
        onEditClick={(call) => setModalState({ mode: "edit", call })}
        onOpenClick={(call) => router.push(`/dashboard/calls/${call.id}`)}
        onPageChange={(nextPage) => {
          if (nextPage >= 1 && nextPage <= Math.max(1, pagination.total_pages)) setPage(nextPage);
        }}
        onRefresh={() => load(page)}
        search={search}
        filters={filters}
        sort={sort}
        onSortChange={(next) => {
          setSort(next);
          setPage(1);
        }}
        pageSize={pageSize}
        onPageSizeChange={(next) => {
          setPageSize(next);
          setPage(1);
        }}
      />
        </div>
      </div>

      <Modal isOpen={modalState !== null} onClose={() => setModalState(null)}>
        {modalState?.mode === "create" && (
          <CallForm mode="create" onSubmit={handleCreate} onCancel={() => setModalState(null)} />
        )}
        {modalState?.mode === "edit" && (
          <CallForm
            mode="edit"
            initialCall={modalState.call}
            onSubmit={(payload) => handleUpdate(modalState.call, payload)}
            onCancel={() => setModalState(null)}
          />
        )}
      </Modal>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 animate-toast-in rounded-md border border-line bg-surface px-4 py-2.5 text-sm font-medium text-fg shadow-lg">
          {toast}
        </div>
      )}
    </>
  );
}

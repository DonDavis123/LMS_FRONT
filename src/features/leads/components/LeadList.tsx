"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { CheckCircle2, Upload } from "lucide-react";
import type { Lead, LeadStatus } from "@/features/leads/types/lead.types";
import { useLeadPicklists } from "@/features/picklists/hooks/useLeadPicklists";
import { toStatusOptions } from "@/features/picklists/utils/optionHelpers";
import { getOptionColorStyle } from "@/shared/utils/optionColors";
import { LeadService } from "@/features/leads/services/LeadService";
import LeadStatusChangeModal from "@/features/leads/components/LeadStatusChangeModal";
import { useLeadStatusChange } from "@/features/leads/hooks/useLeadStatusChange";
import { userService } from "@/features/users/services/userService";
import RecordActionsMenu from "@/shared/components/RecordActionsMenu";
import BulkDeleteBar from "@/shared/components/BulkDeleteBar";
import SelectionIndicator from "@/shared/components/SelectionIndicator";
import ModernStatusSelect from "@/shared/components/ModernStatusSelect";
import SortableHeader from "@/shared/components/SortableHeader";
import SegmentedControl, { type SegmentOption } from "@/shared/components/SegmentedControl";
import LeadFollowUpBadge from "@/features/leads/components/LeadFollowUpBadge";
import { useCountUp } from "@/shared/hooks/useCountUp";
import { useNow } from "@/shared/hooks/useNow";
import type { SortState } from "@/shared/types/sort";
import SearchBox from "@/shared/components/SearchBox";
import DateRangeFilter from "@/shared/components/DateRangeFilter";
import { hasDateRange, withDateRange, type DateRange } from "@/shared/utils/dateRangeFilter";
import FilterBar, { type FilterCondition, type FilterFieldConfig } from "@/shared/components/FilterBar";
import { isAdmin, type LeadOwnerOption } from "@/features/auth/types/auth.types";
import { authStorage } from "@/infrastructure/auth/tokenStorage";
import ExportMenu from "@/features/exports/components/ExportMenu";

import { confirmDelete } from "@/shared/utils/confirmDelete";
import { openRowOnClick, openRowOnKey, rowFocusClass } from "@/shared/utils/rowOpen";
import { notifyError } from "@/shared/utils/notify";
import { formatDateTime } from "@/shared/utils/formatDate";
import { useSelectionKeyboard } from "@/shared/hooks/useSelectionKeyboard";
import { useBulkMail } from "@/features/mailing/hooks/useBulkMail";
import RowCallButton from "@/features/calls/components/RowCallButton";
import ServerPagination from "@/shared/components/ServerPagination";
import type { PaginationMeta } from "@/shared/types/pagination";
import { CreateButtonLabel, createButtonClass } from "@/shared/components/FormLayout";

interface LeadListProps {
  leads: Lead[];
  isLoading: boolean;
  error: string | null;
  highlightId?: string | null;
  search: string;
  onSearchChange: (search: string) => void;
  filters: FilterCondition[];
  onFiltersChange: (filters: FilterCondition[]) => void;
  dateRange: DateRange;
  onDateRangeChange: (range: DateRange) => void;
  sort: SortState | null;
  onSortChange: (sort: SortState | null) => void;
  pageSize: number;
  pagination: PaginationMeta;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onLeadDeleted: (id: string, message: string) => void;
  onLeadUpdated: (lead: Lead) => void;
  /** Bumped by the page whenever the data is reloaded, so the quick-view counts reload too. */
  refreshKey?: number;
}

type QuickView = "all" | "needs-action" | "no-activity";

const NEEDS_ACTION_FIELD = "needs_action";
const NO_ACTION_FIELD = "no_action";

function hasFlag(filters: FilterCondition[], field: string): boolean {
  return filters.some((c) => c.field === field && c.operator === "equals" && c.value === true);
}

function flagFilter(field: string): FilterCondition {
  return { field, operator: "equals", value: true };
}
const ROW_REMOVE_MS = 200;

function toChoices(values: readonly string[]) {
  return values.map((v) => ({ value: v, label: v }));
}

export default function LeadList({
  leads,
  isLoading,
  error,
  highlightId,
  search,
  onSearchChange,
  filters,
  onFiltersChange,
  dateRange,
  onDateRangeChange,
  sort,
  onSortChange,
  pageSize,
  pagination,
  onPageChange,
  onPageSizeChange,
  onLeadDeleted,onLeadUpdated,
  refreshKey = 0,
}: LeadListProps) {
  const router = useRouter();
  const now = useNow();
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  // The company's own Lead Source / Status / Industry / Rating options.
  const { options: picklists, colors: picklistColors } = useLeadPicklists();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  // Picking a status opens the note / due date dialog; the row shows a spinner while it saves.
  const statusChange = useLeadStatusChange({ onChanged: onLeadUpdated });
  const updatingStatusId = statusChange.savingLeadId;
  // Only admins see "Import" and "Export" (the server enforces the same rule).
  // Read once on mount so server and client markup match.
  const [isAdminUser, setIsAdminUser] = useState(false);
  // Every role can convert the leads it can see (a Relationship Manager: their own).
  const canConvert = true;

  useEffect(() => {
    const user = authStorage.getUser();
    setIsAdminUser(isAdmin(user));
  }, []);

  // The export holds what the list shows: same search, filters and sort, all pages.
  // The date range is applied as a created_at filter alongside the FilterBar filters,
  // so exports and "select all matching" mail use exactly what the list shows.
  const allFilters = useMemo(() => withDateRange(filters, dateRange), [filters, dateRange]);
  const isFiltered = filters.length > 0 || search.length > 0 || hasDateRange(dateRange);
  const exportQuery = useMemo(() => ({ search, filters: allFilters, sort }), [search, allFilters, sort]);

  useEffect(() => {
    userService.getLeadOwners().then(setOwners).catch(() => setOwners([]));
  }, []);

  const fields = useMemo<FilterFieldConfig[]>(
    () => [
      { field: "name", label: "Lead Name", type: "text" },
      { field: "company_name", label: "Company", type: "text" },
      { field: "email", label: "Email", type: "text" },
      { field: "phone", label: "Phone", type: "text" },
      { field: "city", label: "City", type: "text" },
      { field: "lead_source", label: "Lead Source", type: "choice", choices: toChoices(picklists.lead_source) },
      { field: "lead_status", label: "Lead Status", type: "choice", choices: toChoices(picklists.lead_status) },
      { field: "rating", label: "Rating", type: "choice", choices: toChoices(picklists.rating) },
      { field: "industry", label: "Industry", type: "choice", choices: toChoices(picklists.industry) },
      { field: "owner", label: "Lead Owner", type: "uuid", choices: owners.map((o) => ({ value: o.id, label: o.name })) },
      { field: "annual_revenue", label: "Annual Revenue", type: "number" },
    ],
    [owners, picklists]
  );

  const pageItems = leads;

  // Quick views are just shortcuts for two FilterBar conditions, so the view is
  // derived from `filters` and can never drift from what the FilterBar shows.
  const needsOn = hasFlag(filters, NEEDS_ACTION_FIELD);
  const noneOn = hasFlag(filters, NO_ACTION_FIELD);
  const quickView: QuickView = needsOn && !noneOn ? "needs-action" : noneOn && !needsOn ? "no-activity" : "all";

  // The two quick-view flags are shown by the segmented buttons, so the FilterBar
  // neither lists them as chips nor offers them in "Add filter"; they are kept
  // in `filters` and re-attached whenever the FilterBar changes something.
  const isQuickFlag = (c: FilterCondition) => c.field === NEEDS_ACTION_FIELD || c.field === NO_ACTION_FIELD;
  const barFilters = useMemo(() => filters.filter((c) => !isQuickFlag(c)), [filters]);
  function handleBarChange(next: FilterCondition[]) {
    onFiltersChange([...next, ...filters.filter(isQuickFlag)]);
  }

  function handleQuickView(next: QuickView) {
    const rest = filters.filter((c) => c.field !== NEEDS_ACTION_FIELD && c.field !== NO_ACTION_FIELD);
    if (next === "all") onFiltersChange(rest);
    else onFiltersChange([...rest, flagFilter(next === "needs-action" ? NEEDS_ACTION_FIELD : NO_ACTION_FIELD)]);
  }

  // Two cheap calls (page_size 1) just for `pagination.total`. null = not loaded yet or failed.
  const [counts, setCounts] = useState<{ needs: number | null; none: number | null }>({ needs: null, none: null });
  const [countsLoading, setCountsLoading] = useState(true);
  useEffect(() => {
    let cancelled = false;
    setCountsLoading(true);
    const total = (field: string) =>
      LeadService.getLeadsPage({ page: 1, page_size: 1, filters: [flagFilter(field)] })
        .then((data) => data.pagination.total)
        .catch(() => null);
    Promise.all([total(NEEDS_ACTION_FIELD), total(NO_ACTION_FIELD)]).then(([needs, none]) => {
      if (cancelled) return;
      setCounts({ needs, none });
      setCountsLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [refreshKey]);
  const shownNeeds = useCountUp(counts.needs ?? 0);
  const shownNone = useCountUp(counts.none ?? 0);
  const quickOptions: SegmentOption<QuickView>[] = [
    { value: "all", label: "All" },
    { value: "needs-action", label: "Needs action", badge: counts.needs === null ? undefined : shownNeeds, badgeTone: "danger" },
    { value: "no-activity", label: "No activity", badge: counts.none === null ? undefined : shownNone },
  ];

  const bulkMail = useBulkMail({
    entity: "leads",
    selectedIds,
    pageIds: leads.map((row) => row.id),
    search,
    filters: allFilters,
    total: pagination.total,
  });

  // Delete only ever applies to ticked rows, never to "all matching".
  useSelectionKeyboard(selectionMode && !bulkMail.allMatching, selectedIds.size, handleBulkDelete);

  function toggleSelectAll() {
    setSelectedIds((current) => {
      const next = new Set(current);
      const allSelected = leads.length > 0 && leads.every((row) => next.has(row.id));
      if (allSelected) leads.forEach((row) => next.delete(row.id));
      else leads.forEach((row) => next.add(row.id));
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    if (!await confirmDelete(`Delete ${ids.length} selected leads? This can't be undone.`)) return;
    setBulkDeleting(true);
    try {
      const results = await Promise.allSettled(ids.map((id) => LeadService.deleteLead(id)));
      const deleted = results.reduce((count, result) => count + (result.status === "fulfilled" ? 1 : 0), 0);
      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          onLeadDeleted(ids[index], result.value);
        }
      });
      setSelectedIds(new Set());
      setSelectionMode(false);
      if (deleted < ids.length) notifyError(`${deleted} deleted. ${ids.length - deleted} could not be deleted.`);
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleDelete(lead: Lead) {
    if (!await confirmDelete(`Delete ${lead.name || lead.email}? This can't be undone.`)) return;
    setDeletingId(lead.id);
    try {
      const message = await LeadService.deleteLead(lead.id);
      // Play the fade/collapse animation before the row actually leaves —
      // removing it from `leads` immediately would just make it vanish.
      setRemovingId(lead.id);
      window.setTimeout(() => {
        onLeadDeleted(lead.id, message);
        setRemovingId(null);
      }, ROW_REMOVE_MS);
    } catch {
      notifyError("Couldn't delete this lead. Try again.");
    } finally {
      setDeletingId(null);
    }
  }


  function handleStatusChange(lead: Lead, status: LeadStatus) {
    statusChange.requestChange(lead, status);
  }

  return (
    <div className="lp-card lp-list-page">
      <div className="lp-list-head flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-3 py-2 sm:px-4">
        <div className="lp-head-title order-1 min-w-0">
          <h1 className="font-serif text-lg leading-tight text-fg">Leads</h1>
          <p className="text-xs text-ink-soft">
            {pagination.total} total {pagination.total === 1 ? "lead" : "leads"}
          </p>
        </div>
        <div className="lp-head-tools order-3 flex w-full min-w-0 flex-wrap items-center gap-2 sm:order-2 sm:w-auto sm:flex-1 sm:px-2">
          <SearchBox value={search} onSearchChange={onSearchChange} placeholder="Search name, email, company or phone" ariaLabel="Search leads" />
          <FilterBar
            fields={fields}
            filters={barFilters}
            onChange={handleBarChange}
          />
        </div>
        <div className="lp-head-actions order-2 ml-auto flex gap-2 sm:order-3">
          {isAdminUser && (
            <Link
              href="/dashboard/leads/import"
              className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium text-fg transition hover:bg-paper active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
            >
              <Upload size={14} aria-hidden="true" />
              Import
            </Link>
          )}
          {isAdminUser && (
            <ExportMenu entity="leads" noun="leads" query={exportQuery} total={pagination.total} disabled={isLoading} />
          )}
          <Link
            href="/dashboard/leads/new"
            className={createButtonClass}
          >
            <CreateButtonLabel>Create Lead</CreateButtonLabel>
          </Link>
        </div>
      </div>
      <DateRangeFilter value={dateRange} onChange={onDateRangeChange} />

      <div className="flex min-h-[3.25rem] items-center gap-3 border-b border-line bg-surface px-3 py-2 sm:px-4">
        <div className="max-w-full overflow-x-auto">
          <SegmentedControl
            options={quickOptions}
            value={quickView}
            onChange={handleQuickView}
            label="Lead quick views"
            mode="toggle"
            size="sm"
            busy={isLoading}
          />
        </div>
        {countsLoading && <span aria-hidden="true" className="h-5 w-16 shrink-0 animate-shimmer rounded-full" />}
      </div>

      {error && (
        <p className="border-b border-line bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>
      )}

      <BulkDeleteBar
        count={selectedIds.size}
        onDelete={handleBulkDelete}
        onClear={() => { setSelectedIds(new Set()); setSelectionMode(false); }}
        deleting={bulkDeleting}
        onSendMail={bulkMail.openBulkMail}
        selectAllMatching={bulkMail.selectAllMatching}
      />
      {bulkMail.dialog}
      <LeadStatusChangeModal statusChange={statusChange} />

      {isLoading ? (
        <LeadListSkeleton />
      ) : pageItems.length === 0 ? (
        <EmptyState
          hasFilters={isFiltered}
          caughtUp={quickView === "needs-action" && filters.length === 1 && search.length === 0 && !hasDateRange(dateRange)}
        />
      ) : (
        <>
          <div className="lp-table-scroll">
            <table className="w-full min-w-[1020px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold uppercase tracking-wide text-ink-soft">
                  <th className="w-10 px-4 py-3" aria-label="Selection and actions">
                    {selectionMode && (
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={leads.length > 0 && leads.every((row) => selectedIds.has(row.id))}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-line accent-slate"
                      />
                    )}
                  </th>
                  <SortableHeader label="Lead Name" field="name" sort={sort} onSortChange={onSortChange} />
                  <th className="px-4 py-3">Phone</th>
                  <SortableHeader label="Email" field="email" sort={sort} onSortChange={onSortChange} />
                  <SortableHeader label="Lead Source" field="lead_source" sort={sort} onSortChange={onSortChange} />
                  <SortableHeader label="Lead Status" field="lead_status" sort={sort} onSortChange={onSortChange} />
                  <SortableHeader label="Follow-up" field="next_action_due_at" sort={sort} onSortChange={onSortChange} />
                  <SortableHeader label="Lead Owner" field="owner" sort={sort} onSortChange={onSortChange} />
                  <SortableHeader label="Created" field="created_at" sort={sort} onSortChange={onSortChange} />
                  <th className="lp-sticky-end px-4 py-3">Calls</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((lead) => (
                  <tr
                    key={lead.id}
                    data-record-row={lead.id}
                    onClick={(event) => {
                      if (!selectionMode) { openRowOnClick(event, () => router.push(`/dashboard/leads/${lead.id}`)); return; }
                      const target = event.target as HTMLElement;
                      if (target.closest('button[aria-label="Record actions"]')) return;
                      event.preventDefault();
                      setSelectedIds((current) => {
                        const next = new Set(current);
                        if (next.has(lead.id)) next.delete(lead.id); else next.add(lead.id);
                        return next;
                      });
                    }}
                    tabIndex={0}
                    onKeyDown={(event) => { if (!selectionMode) openRowOnKey(event, () => router.push(`/dashboard/leads/${lead.id}`)); }}
                    className={`group cursor-pointer ${rowFocusClass} border-b border-line last:border-0 hover:bg-paper hover:shadow-[inset_2px_0_0_var(--color-amber)] ${
                      removingId === lead.id ? "animate-row-remove" : ""
                    } ${highlightId === lead.id ? "animate-row-highlight" : ""}`}
                  >
                    <td className="relative px-4 py-3">
                      {now !== 0 && lead.next_action_due_at && new Date(lead.next_action_due_at).getTime() <= now && (
                        <span aria-hidden="true" className="pointer-events-none absolute inset-y-0 left-0 w-[3px] bg-danger max-md:hidden" />
                      )}
                      <div className="flex items-center gap-2">
                        {selectionMode && <SelectionIndicator selected={selectedIds.has(lead.id)} />}
                        <RecordActionsMenu
                        onEdit={() => router.push(`/dashboard/leads/${lead.id}/edit`)}
                        onDelete={() => handleDelete(lead)}
                        onSelect={() => setSelectionMode(true)}
                        onConvert={canConvert ? () => router.push(`/dashboard/leads/${lead.id}/convert`) : undefined}
                        onSendMail={() => bulkMail.composeSingle({
                          recordType: "LEAD",
                          recordId: lead.id,
                          name: lead.name,
                          email: lead.email,
                        })}
                        sendMailDisabled={!lead.email}
                        recordId={lead.id}
                        disabled={deletingId === lead.id}
                      />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                      <Link
                        href={`/dashboard/leads/${lead.id}`}
                        onClick={(event) => {
                          if (selectionMode) {
                            event.preventDefault();
                            event.stopPropagation();
                            setSelectedIds((current) => {
                              const next = new Set(current);
                              const id = lead.id;
                              if (next.has(id)) next.delete(id); else next.add(id);
                              return next;
                            });
                          }
                        }}
                        className="font-medium text-slate hover:underline"
                      >
                        {lead.name || "(No name)"}
                      </Link>
                      {lead.name_pending && (
                        <span className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full border border-line bg-paper px-2.5 py-0.5 text-[11px] font-medium leading-5 text-ink-soft">
                          Name pending
                        </span>
                      )}
                      </div>
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{lead.phone || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{lead.email || "—"}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`inline-flex items-center whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${
                          getOptionColorStyle(picklistColors.lead_source?.[lead.lead_source])?.pill ?? "bg-slate-light text-slate"
                        }`}
                      >
                        {lead.lead_source}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      <ModernStatusSelect
                        value={lead.lead_status || "None"}
                        disabled={updatingStatusId === lead.id}
                        ariaLabel={`Change status for ${lead.name || "lead"}`}
                        onChange={(next) => handleStatusChange(lead, next as LeadStatus)}
                        options={toStatusOptions(picklists.lead_status, lead.lead_status || "None", picklistColors.lead_status)}
                      />
                    </td>
                    <td className="px-4 py-3">
                      <LeadFollowUpBadge dueAt={lead.next_action_due_at} />
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{lead.owner?.name ?? "Unassigned"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{formatDateTime(lead.created_at) || "—"}</td>
                    <td className="lp-sticky-end px-4 py-3">
                      <RowCallButton
                        kind="lead"
                        recordId={lead.id}
                        recordName={lead.name || "(No name)"}
                        related={{ personType: "lead", personId: lead.id, personLabel: lead.name || "", accountId: "", accountLabel: "" }}
                      />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <ServerPagination
            pagination={pagination}
            pageSize={pageSize}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </>
      )}

    </div>
  );
}

function LeadListSkeleton() {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="h-10 animate-shimmer rounded-md" />
      ))}
    </div>
  );
}

function EmptyState({ hasFilters, caughtUp }: { hasFilters: boolean; caughtUp: boolean }) {
  if (caughtUp) {
    return (
      <div className="flex flex-col items-center gap-3 px-4 py-16 text-center animate-scale-in">
        <div className="flex h-12 w-12 items-center justify-center rounded-full bg-success/15 text-success">
          <CheckCircle2 size={24} aria-hidden="true" className="animate-pop-in" />
        </div>
        <p className="font-serif text-lg text-fg">All caught up</p>
        <p className="max-w-sm text-sm text-ink-soft">
          Every lead has a planned or recent follow-up. New alerts will appear here when one is missed.
        </p>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-16 text-center animate-scale-in">
      <p className="font-serif text-lg text-fg">
        {hasFilters ? "No leads match your search or filters" : "No leads yet"}
      </p>
      <p className="max-w-sm text-sm text-ink-soft">
        {hasFilters
          ? "Try a different search term, remove a filter, or widen the date range."
          : "Start building your pipeline by creating your first lead."}
      </p>
      {!hasFilters && (
        <Link
          href="/dashboard/leads/new"
          className={`mt-1 ${createButtonClass} !px-4 !py-2`}
        >
          <CreateButtonLabel>Create Lead</CreateButtonLabel>
        </Link>
      )}
    </div>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Upload } from "lucide-react";
import type { Lead, LeadStatus } from "@/features/leads/types/lead.types";
import { useLeadPicklists } from "@/features/picklists/hooks/useLeadPicklists";
import { toStatusOptions } from "@/features/picklists/utils/optionHelpers";
import { getOptionColorStyle } from "@/shared/utils/optionColors";
import { LeadService } from "@/features/leads/services/LeadService";
import { userService } from "@/features/users/services/userService";
import RecordActionsMenu from "@/shared/components/RecordActionsMenu";
import BulkDeleteBar from "@/shared/components/BulkDeleteBar";
import SelectionIndicator from "@/shared/components/SelectionIndicator";
import ModernStatusSelect from "@/shared/components/ModernStatusSelect";
import SortableHeader from "@/shared/components/SortableHeader";
import type { SortState } from "@/shared/types/sort";
import SearchBox from "@/shared/components/SearchBox";
import DateRangeFilter from "@/shared/components/DateRangeFilter";
import { hasDateRange, withDateRange, type DateRange } from "@/shared/utils/dateRangeFilter";
import FilterBar, { type FilterCondition, type FilterFieldConfig } from "@/shared/components/FilterBar";
import { isAdmin, isRelationshipManager, type LeadOwnerOption } from "@/features/auth/types/auth.types";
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
  onLeadDeleted,onLeadUpdated
}: LeadListProps) {
  const router = useRouter();
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  // The company's own Lead Source / Status / Industry / Rating options.
  const { options: picklists, colors: picklistColors } = useLeadPicklists();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [removingId, setRemovingId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  // Only admins see "Import" and "Export" (the server enforces the same rule).
  // Read once on mount so server and client markup match.
  const [isAdminUser, setIsAdminUser] = useState(false);
  // Converting creates companies and deals, which a Relationship Manager cannot manage.
  const [canConvert, setCanConvert] = useState(false);

  useEffect(() => {
    const user = authStorage.getUser();
    setIsAdminUser(isAdmin(user));
    setCanConvert(!isRelationshipManager(user));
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


  async function handleStatusChange(lead: Lead, status: LeadStatus) {
    if (status === lead.lead_status || updatingStatusId) return;
    setUpdatingStatusId(lead.id);
    try {
      await LeadService.updateLead(lead.id, { lead_status: status });
      const updated = await LeadService.getLead(lead.id);
      onLeadUpdated(updated);
    } catch (error) {
      console.error("Failed to update lead status:", error);
      notifyError("Couldn't update the lead status. Try again.");
    } finally {
      setUpdatingStatusId(null);
    }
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
          <SearchBox value={search} onSearchChange={onSearchChange} placeholder="Search name, email or company" ariaLabel="Search leads" />
          <FilterBar
            fields={fields}
            filters={filters}
            onChange={onFiltersChange}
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

      {isLoading ? (
        <LeadListSkeleton />
      ) : pageItems.length === 0 ? (
        <EmptyState hasFilters={isFiltered} />
      ) : (
        <>
          <div className="lp-table-scroll">
            <table className="w-full min-w-[900px] text-left text-sm">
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
                    <td className="px-4 py-3">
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
                        <span className="ml-2 rounded-full bg-paper px-2.5 py-1 text-xs font-medium text-ink-soft">
                          Name pending
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{lead.phone || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{lead.email || "—"}</td>
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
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

function EmptyState({ hasFilters }: { hasFilters: boolean }) {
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

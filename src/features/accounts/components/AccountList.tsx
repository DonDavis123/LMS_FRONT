"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type Account } from "@/features/accounts/types/account.types";
import { AccountService } from "@/features/accounts/services/AccountService";
import { userService } from "@/features/users/services/userService";
import RecordActionsMenu from "@/shared/components/RecordActionsMenu";
import BulkDeleteBar from "@/shared/components/BulkDeleteBar";
import SelectionIndicator from "@/shared/components/SelectionIndicator";
import SortableHeader from "@/shared/components/SortableHeader";
import type { SortState } from "@/shared/types/sort";
import SearchBox from "@/shared/components/SearchBox";
import DateRangeFilter from "@/shared/components/DateRangeFilter";
import { hasDateRange, withDateRange, type DateRange } from "@/shared/utils/dateRangeFilter";
import FilterBar, { type FilterCondition, type FilterFieldConfig } from "@/shared/components/FilterBar";
import { isRelationshipManager, type LeadOwnerOption } from "@/features/auth/types/auth.types";
import { authService } from "@/features/auth/services/authService";
import ExportMenu from "@/features/exports/components/ExportMenu";

import { confirmDelete } from "@/shared/utils/confirmDelete";
import { openRowOnClick, openRowOnKey, rowFocusClass } from "@/shared/utils/rowOpen";
import { notifyError } from "@/shared/utils/notify";
import { useSelectionKeyboard } from "@/shared/hooks/useSelectionKeyboard";
import { useBulkMail } from "@/features/mailing/hooks/useBulkMail";
import RowCallButton from "@/features/calls/components/RowCallButton";
import ServerPagination from "@/shared/components/ServerPagination";
import type { PaginationMeta } from "@/shared/types/pagination";
import { CreateButtonLabel, createButtonClass } from "@/shared/components/FormLayout";

interface AccountListProps {
  accounts: Account[];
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
  onAccountDeleted: (id: string) => void;
}
const ROW_REMOVE_MS = 200;

export default function AccountList({
  accounts,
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
  onAccountDeleted,
}: AccountListProps) {
  const router = useRouter();
  // A Relationship Manager can view every company but not create, edit, delete or export them.
  const [readOnly] = useState(() => isRelationshipManager(authService.getSessionUser()));
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [removingId, setRemovingId] = useState<string | null>(null);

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
      { field: "account_name", label: "Company Name", type: "text" },
      { field: "account_number", label: "Company Number", type: "text" },
      { field: "account_type", label: "Company Type", type: "text" },
      { field: "billing_city", label: "Billing City", type: "text" },
      { field: "billing_country", label: "Billing Country", type: "text" },
      { field: "annual_revenue", label: "Annual Revenue", type: "number" },
      {
        field: "account_owner",
        label: "Company Owner",
        type: "uuid",
        choices: owners.map((o) => ({ value: o.id, label: o.name })),
      },
    ],
    [owners]
  );

  const pageItems = accounts;

  const bulkMail = useBulkMail({
    entity: "accounts",
    selectedIds,
    pageIds: accounts.map((row) => row.id),
    search,
    filters: allFilters,
    total: pagination.total,
  });

  // Delete only ever applies to ticked rows, never to "all matching".
  useSelectionKeyboard(selectionMode && !bulkMail.allMatching, selectedIds.size, handleBulkDelete);

  function toggleSelectAll() {
    setSelectedIds((current) => {
      const next = new Set(current);
      const allSelected = accounts.length > 0 && accounts.every((row) => next.has(row.id));
      if (allSelected) accounts.forEach((row) => next.delete(row.id));
      else accounts.forEach((row) => next.add(row.id));
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    if (!await confirmDelete(`Delete ${ids.length} selected companies? This can't be undone.`)) return;
    setBulkDeleting(true);
    try {
      const results = await Promise.allSettled(ids.map((id) => AccountService.deleteAccount(id)));
      const deleted = results.reduce((count, result) => count + (result.status === "fulfilled" ? 1 : 0), 0);
      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          onAccountDeleted(ids[index]);
        }
      });
      setSelectedIds(new Set());
      setSelectionMode(false);
      if (deleted < ids.length) notifyError(`${deleted} deleted. ${ids.length - deleted} could not be deleted.`);
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleDelete(account: Account) {
    if (!await confirmDelete(`Delete ${account.account_name}?`)) return;
    try {
      await AccountService.deleteAccount(account.id);
      setRemovingId(account.id);
      window.setTimeout(() => {
        onAccountDeleted(account.id);
        setRemovingId(null);
      }, ROW_REMOVE_MS);
    } catch {
      notifyError("Couldn't delete this company. Try again.");
    }
  }


  return (
    <div className="lp-card lp-list-page">
      <div className="lp-list-head flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-3 py-2.5 sm:px-4">
        <div className="lp-head-title order-1 min-w-0">
          <h1 className="font-serif text-lg leading-tight text-fg">Companies</h1>
          <p className="text-xs text-ink-soft">
            {pagination.total} total {accounts.length === 1 ? "company" : "companies"}
          </p>
        </div>
        <div className="lp-head-tools order-3 flex w-full min-w-0 flex-wrap items-center gap-2 sm:order-2 sm:w-auto sm:flex-1 sm:px-2">
          <SearchBox value={search} onSearchChange={onSearchChange} placeholder="Search name, website or phone" ariaLabel="Search companies" />
          <FilterBar
            fields={fields}
            filters={filters}
            onChange={onFiltersChange}
          />
        </div>
        <div className="lp-head-actions order-2 ml-auto flex gap-2 sm:order-3">
          {!readOnly && (
            <>
              <ExportMenu entity="accounts" noun="companies" query={exportQuery} total={pagination.total} disabled={isLoading} />
              <Link
                href="/dashboard/accounts/new"
                className={createButtonClass}
              >
                <CreateButtonLabel>Create Company</CreateButtonLabel>
              </Link>
            </>
          )}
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
        <div className="space-y-3 p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-10 animate-shimmer rounded-md" />
          ))}
        </div>
      ) : pageItems.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-16 text-center animate-scale-in">
          <p className="font-serif text-lg text-fg">
            {isFiltered ? "No companies match your search or filters" : "No companies yet"}
          </p>
          <p className="max-w-sm text-sm text-ink-soft">
            {isFiltered
              ? "Try a different search term, remove a filter, or widen the date range."
              : "Companies you do business with show up here."}
          </p>
          {!isFiltered && !readOnly && (
            <Link
              href="/dashboard/accounts/new"
              className={`mt-1 ${createButtonClass} !px-4 !py-2`}
            >
              <CreateButtonLabel>Create Company</CreateButtonLabel>
            </Link>
          )}
        </div>
      ) : (
        <>
          <div className="lp-table-scroll">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold uppercase tracking-wide text-ink-soft">
                  <th className="w-10 px-4 py-3" aria-label="Selection and actions">
                    {selectionMode && (
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={accounts.length > 0 && accounts.every((row) => selectedIds.has(row.id))}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-line accent-slate"
                      />
                    )}
                  </th>
                  <SortableHeader label="Company Name" field="account_name" sort={sort} onSortChange={onSortChange} />
                  <SortableHeader label="Website" field="website" sort={sort} onSortChange={onSortChange} />
                  <th className="px-4 py-3">Phone</th>
                  <SortableHeader label="Industry" field="industry" sort={sort} onSortChange={onSortChange} />
                  <SortableHeader label="Company Owner" field="account_owner" sort={sort} onSortChange={onSortChange} />
                  <th className="lp-sticky-end px-4 py-3">Calls</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((account) => (
                  <tr
                    key={account.id}
                    data-record-row={account.id}
                    onClick={(event) => {
                      if (!selectionMode) { openRowOnClick(event, () => router.push(`/dashboard/accounts/${account.id}`)); return; }
                      const target = event.target as HTMLElement;
                      if (target.closest('button[aria-label="Record actions"]')) return;
                      event.preventDefault();
                      setSelectedIds((current) => {
                        const next = new Set(current);
                        if (next.has(account.id)) next.delete(account.id); else next.add(account.id);
                        return next;
                      });
                    }}
                    tabIndex={0}
                    onKeyDown={(event) => { if (!selectionMode) openRowOnKey(event, () => router.push(`/dashboard/accounts/${account.id}`)); }}
                    className={`group cursor-pointer ${rowFocusClass} border-b border-line last:border-0 hover:bg-paper hover:shadow-[inset_2px_0_0_var(--color-amber)] ${
                      removingId === account.id ? "animate-row-remove" : ""
                    } ${highlightId === account.id ? "animate-row-highlight" : ""}`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {selectionMode && <SelectionIndicator selected={selectedIds.has(account.id)} />}
                        {!readOnly && (
                          <RecordActionsMenu
                            onEdit={() => router.push(`/dashboard/accounts/${account.id}?edit=1`)}
                            onDelete={() => handleDelete(account)}
                            onSelect={() => setSelectionMode(true)}
                            recordId={account.id}
                          />
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/accounts/${account.id}`}
                        onClick={(event) => {
                          if (selectionMode) {
                            event.preventDefault();
                            event.stopPropagation();
                            setSelectedIds((current) => {
                              const next = new Set(current);
                              const id = account.id;
                              if (next.has(id)) next.delete(id); else next.add(id);
                              return next;
                            });
                          }
                        }}
                        className="font-medium text-slate hover:underline"
                      >
                        {account.account_name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{account.website || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{account.phone || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{account.industry || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{account.account_owner_name ?? "Unassigned"}</td>
                    <td className="lp-sticky-end px-4 py-3">
                      <RowCallButton
                        kind="account"
                        recordId={account.id}
                        recordName={account.account_name || "(No name)"}
                        related={{ personType: "", personId: "", personLabel: "", accountId: account.id, accountLabel: account.account_name || "" }}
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

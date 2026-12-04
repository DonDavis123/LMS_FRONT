"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { Contact } from "@/features/contacts/types/contact.types";
import { ContactService } from "@/features/contacts/services/ContactService";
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
import type { LeadOwnerOption } from "@/features/auth/types/auth.types";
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

interface ContactListProps {
  contacts: Contact[];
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
  onContactDeleted: (id: string) => void;
}
const ROW_REMOVE_MS = 200;

export default function ContactList({
  contacts,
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
  onContactDeleted,
}: ContactListProps) {
  const router = useRouter();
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
      { field: "name", label: "Contact Name", type: "text" },
      { field: "account_name", label: "Company", type: "text" },
      { field: "email", label: "Email", type: "text" },
      { field: "phone", label: "Phone", type: "text" },
      { field: "mobile", label: "Mobile", type: "text" },
      { field: "department", label: "Department", type: "text" },
      { field: "mailing_city", label: "City", type: "text" },
      {
        field: "contact_owner_id",
        label: "Contact Owner",
        type: "uuid",
        choices: owners.map((o) => ({ value: o.id, label: o.name })),
      },
      { field: "email_opt_out", label: "Email Opt Out", type: "boolean" },
      { field: "date_of_birth", label: "Date of Birth", type: "date" },
    ],
    [owners]
  );

  const pageItems = contacts;

  const bulkMail = useBulkMail({
    entity: "contacts",
    selectedIds,
    pageIds: contacts.map((row) => row.id),
    search,
    filters: allFilters,
    total: pagination.total,
  });

  // Delete only ever applies to ticked rows, never to "all matching".
  useSelectionKeyboard(selectionMode && !bulkMail.allMatching, selectedIds.size, handleBulkDelete);

  function toggleSelectAll() {
    setSelectedIds((current) => {
      const next = new Set(current);
      const allSelected = contacts.length > 0 && contacts.every((row) => next.has(row.id));
      if (allSelected) contacts.forEach((row) => next.delete(row.id));
      else contacts.forEach((row) => next.add(row.id));
      return next;
    });
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    if (!await confirmDelete(`Delete ${ids.length} selected contacts? This can't be undone.`)) return;
    setBulkDeleting(true);
    try {
      const results = await Promise.allSettled(ids.map((id) => ContactService.deleteContact(id)));
      const deleted = results.reduce((count, result) => count + (result.status === "fulfilled" ? 1 : 0), 0);
      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          onContactDeleted(ids[index]);
        }
      });
      setSelectedIds(new Set());
      setSelectionMode(false);
      if (deleted < ids.length) notifyError(`${deleted} deleted. ${ids.length - deleted} could not be deleted.`);
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleDelete(contact: Contact) {
    if (!await confirmDelete(`Delete ${contact.name}?`)) return;
    try {
      await ContactService.deleteContact(contact.id);
      setRemovingId(contact.id);
      window.setTimeout(() => {
        onContactDeleted(contact.id);
        setRemovingId(null);
      }, ROW_REMOVE_MS);
    } catch {
      notifyError("Couldn't delete this contact. Try again.");
    }
  }


  return (
    <div className="lp-card lp-list-page">
      <div className="lp-list-head flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-3 py-2.5 sm:px-4">
        <div className="lp-head-title order-1 min-w-0">
          <h1 className="font-serif text-lg leading-tight text-fg">Contacts</h1>
          <p className="text-xs text-ink-soft">
            {pagination.total} total {contacts.length === 1 ? "contact" : "contacts"}
          </p>
        </div>
        <div className="lp-head-tools order-3 flex w-full min-w-0 flex-wrap items-center gap-2 sm:order-2 sm:w-auto sm:flex-1 sm:px-2">
          <SearchBox value={search} onSearchChange={onSearchChange} placeholder="Search name, email or phone" ariaLabel="Search contacts" />
          <FilterBar
            fields={fields}
            filters={filters}
            onChange={onFiltersChange}
          />
        </div>
        <div className="lp-head-actions order-2 ml-auto flex gap-2 sm:order-3">
          <ExportMenu entity="contacts" noun="contacts" query={exportQuery} total={pagination.total} disabled={isLoading} />
          <Link
            href="/dashboard/contacts/new"
            className={createButtonClass}
          >
            <CreateButtonLabel>Create Contact</CreateButtonLabel>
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
        <div className="space-y-3 p-4">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-10 animate-shimmer rounded-md" />
          ))}
        </div>
      ) : pageItems.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-16 text-center animate-scale-in">
          <p className="font-serif text-lg text-fg">
            {isFiltered ? "No contacts match your search or filters" : "No contacts yet"}
          </p>
          <p className="max-w-sm text-sm text-ink-soft">
            {isFiltered
              ? "Try a different search term, remove a filter, or widen the date range."
              : "Contacts you convert from leads, or add directly, show up here."}
          </p>
          {!isFiltered && (
            <Link
              href="/dashboard/contacts/new"
              className={`mt-1 ${createButtonClass} !px-4 !py-2`}
            >
              <CreateButtonLabel>Create Contact</CreateButtonLabel>
            </Link>
          )}
        </div>
      ) : (
        <>
          <div className="lp-table-scroll">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold uppercase tracking-wide text-ink-soft">
                  <th className="w-10 px-4 py-3" aria-label="Selection and actions">
                    {selectionMode && (
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={contacts.length > 0 && contacts.every((row) => selectedIds.has(row.id))}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-line accent-slate"
                      />
                    )}
                  </th>
                  <SortableHeader label="Contact Name" field="name" sort={sort} onSortChange={onSortChange} />
                  <SortableHeader label="Company" field="account" sort={sort} onSortChange={onSortChange} />
                  <SortableHeader label="Email" field="email" sort={sort} onSortChange={onSortChange} />
                  <th className="px-4 py-3">Phone</th>
                  <SortableHeader label="Contact Owner" field="contact_owner" sort={sort} onSortChange={onSortChange} />
                  <th className="lp-sticky-end px-4 py-3">Calls</th>
                </tr>
              </thead>
              <tbody>
                {pageItems.map((contact) => (
                  <tr
                    key={contact.id}
                    data-record-row={contact.id}
                    onClick={(event) => {
                      if (!selectionMode) { openRowOnClick(event, () => router.push(`/dashboard/contacts/${contact.id}`)); return; }
                      const target = event.target as HTMLElement;
                      if (target.closest('button[aria-label="Record actions"]')) return;
                      event.preventDefault();
                      setSelectedIds((current) => {
                        const next = new Set(current);
                        if (next.has(contact.id)) next.delete(contact.id); else next.add(contact.id);
                        return next;
                      });
                    }}
                    tabIndex={0}
                    onKeyDown={(event) => { if (!selectionMode) openRowOnKey(event, () => router.push(`/dashboard/contacts/${contact.id}`)); }}
                    className={`group cursor-pointer ${rowFocusClass} border-b border-line last:border-0 hover:bg-paper hover:shadow-[inset_2px_0_0_var(--color-amber)] ${
                      removingId === contact.id ? "animate-row-remove" : ""
                    } ${highlightId === contact.id ? "animate-row-highlight" : ""}`}
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        {selectionMode && <SelectionIndicator selected={selectedIds.has(contact.id)} />}
                        <RecordActionsMenu
                        onEdit={() => router.push(`/dashboard/contacts/${contact.id}?edit=1`)}
                        onDelete={() => handleDelete(contact)}
                        onSelect={() => setSelectionMode(true)}
                        onSendMail={() => bulkMail.composeSingle({
                          recordType: "CONTACT",
                          recordId: contact.id,
                          name: contact.name,
                          email: contact.email,
                          emailOptOut: contact.email_opt_out,
                        })}
                        sendMailDisabled={!contact.email}
                        recordId={contact.id}
                      />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <Link
                        href={`/dashboard/contacts/${contact.id}`}
                        onClick={(event) => {
                          if (selectionMode) {
                            event.preventDefault();
                            event.stopPropagation();
                            setSelectedIds((current) => {
                              const next = new Set(current);
                              const id = contact.id;
                              if (next.has(id)) next.delete(id); else next.add(id);
                              return next;
                            });
                          }
                        }}
                        className="font-medium text-slate hover:underline"
                      >
                        {contact.name}
                      </Link>
                    </td>
                    <td className="px-4 py-3 text-ink-soft">{contact.account_name || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{contact.email || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{contact.phone || "—"}</td>
                    <td className="px-4 py-3 text-ink-soft">{contact.contact_owner_name ?? "Unassigned"}</td>
                    <td className="lp-sticky-end px-4 py-3">
                      <RowCallButton
                        kind="contact"
                        recordId={contact.id}
                        recordName={contact.name || "(No name)"}
                        related={{ personType: "contact", personId: contact.id, personLabel: contact.name || "", accountId: contact.account_id ?? "", accountLabel: contact.account_name ?? "" }}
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

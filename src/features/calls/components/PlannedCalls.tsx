"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CalendarClock } from "lucide-react";
import LeadFollowUpBadge from "@/features/leads/components/LeadFollowUpBadge";
import { CreateButtonLabel, createButtonClass } from "@/shared/components/FormLayout";
import RecordActionsMenu from "@/shared/components/RecordActionsMenu";
import ServerPagination from "@/shared/components/ServerPagination";
import type { PaginationMeta } from "@/shared/types/pagination";
import type { Call } from "@/features/calls/types/call.types";
import { CallService } from "@/features/calls/services/CallService";
import CallOutcomeBadge from "@/features/calls/components/CallOutcomeBadge";
import CallDirectionIcon from "@/features/calls/components/CallDirectionIcon";
import { formatCallDateTime, recordLabel } from "@/features/calls/utils/callFormat";
import { confirmDelete } from "@/shared/utils/confirmDelete";
import { openRowOnClick, openRowOnKey, rowFocusClass } from "@/shared/utils/rowOpen";
import { notifyError } from "@/shared/utils/notify";

const DEFAULT_PAGE_SIZE = 10;

const EMPTY_PAGINATION: PaginationMeta = {
  page: 1,
  page_size: DEFAULT_PAGE_SIZE,
  total: 0,
  total_pages: 0,
};

interface PlannedCallsProps {
  /** Change this value to reload the section (after a call is logged / edited). */
  refreshKey: number;
  onEditClick: (call: Call) => void;
  onOpenClick: (call: Call) => void;
  /** Called after a planned call is deleted so the page can reload its other table. */
  onDeleted?: () => void;
  /** Reports the total number of planned calls (for the tab badge on the page). */
  onTotalChange?: (total: number) => void;
  /** Shown in the empty state so the first planned call is one click away. */
  onCreateClick?: () => void;
}

/**
 * Calls that are scheduled but not made yet, the soonest first. Shown above the
 * table of calls that already happened.
 */
export default function PlannedCalls({ refreshKey, onEditClick, onOpenClick, onDeleted, onTotalChange, onCreateClick }: PlannedCallsProps) {
  const [calls, setCalls] = useState<Call[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const latestRequest = useRef(0);

  const load = useCallback(async () => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    setError(null);
    try {
      const response = await CallService.getCallsPage(
        page,
        pageSize,
        { field: "call_start_time", direction: "asc" },
        [{ field: "status", operator: "equals", value: "Planned" }],
      );
      if (requestId !== latestRequest.current) return;
      if (response.pagination.total_pages > 0 && page > response.pagination.total_pages) {
        setPage(response.pagination.total_pages);
        return;
      }
      setCalls(response.results);
      setPagination(response.pagination);
    } catch {
      if (requestId !== latestRequest.current) return;
      setCalls([]);
      setError("Couldn't load planned calls.");
    } finally {
      if (requestId === latestRequest.current) setIsLoading(false);
    }
  }, [page, pageSize]);

  useEffect(() => {
    void load();
  }, [load, refreshKey]);

  useEffect(() => {
    if (!isLoading && !error) onTotalChange?.(pagination.total);
  }, [isLoading, error, pagination.total, onTotalChange]);

  async function handleDelete(call: Call) {
    const name = call.lead_name || call.contact_name || "this record";
    if (!(await confirmDelete(`Delete the planned call with ${name}? This can't be undone.`))) return;
    setDeletingId(call.id);
    try {
      await CallService.deleteCall(call.id);
      await load();
      onDeleted?.();
    } catch {
      notifyError("Couldn't delete this call. Try again.");
    } finally {
      setDeletingId(null);
    }
  }

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label="Planned calls">

      {error && <p className="border-b border-line bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      {isLoading && calls.length === 0 ? (
        <div className="space-y-3 p-4">
          {Array.from({ length: 2 }).map((_, i) => (
            <div key={i} className="h-10 animate-shimmer rounded-md" />
          ))}
        </div>
      ) : calls.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-14 text-center animate-scale-in">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-light text-slate">
            <CalendarClock size={22} aria-hidden="true" className="animate-pop-in" />
          </div>
          <p className="font-serif text-lg text-fg">Nothing planned</p>
          <p className="max-w-sm text-sm text-ink-soft">Schedule your next call and it will show up here, soonest first.</p>
          {onCreateClick && (
            <button type="button" onClick={onCreateClick} className={`mt-1 ${createButtonClass} !px-4 !py-2`}>
              <CreateButtonLabel>Plan a call</CreateButtonLabel>
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="lp-table-scroll">
            <table className="w-full min-w-[900px] border-separate border-spacing-0 text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold uppercase tracking-wide text-ink-soft">
                  <th className="w-10 px-4 py-3" aria-label="Actions" />
                  <th className="px-4 py-3">Related To</th>
                  <th className="px-4 py-3">Planned For</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Owner</th>
                  <th className="px-4 py-3">Notes</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {calls.map((call) => {
                  const isLead = Boolean(call.lead_id);
                  const name = call.lead_name || call.contact_name || "Unknown";
                  return (
                    <tr
                      key={call.id}
                      onClick={(event) => openRowOnClick(event, () => onOpenClick(call))}
                      tabIndex={0}
                      onKeyDown={(event) => openRowOnKey(event, () => onOpenClick(call))}
                      className={`group cursor-pointer ${rowFocusClass} hover:bg-paper hover:shadow-[inset_2px_0_0_var(--color-amber)]`}
                    >
                      <td className="px-4 py-3">
                        <RecordActionsMenu
                          onEdit={() => onEditClick(call)}
                          onDelete={() => handleDelete(call)}
                          recordId={call.id}
                          disabled={deletingId === call.id}
                        />
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-3">
                          <CallDirectionIcon callType={call.call_type} className="h-8 w-8 transition-transform duration-200 group-hover:scale-110" size={15} />
                          <div className="min-w-0">
                            <span className="block max-w-[220px] truncate font-medium text-slate group-hover:underline">{name}</span>
                            <p className="truncate text-xs text-ink-soft">
                              {recordLabel(isLead ? "LEAD" : "CONTACT")}
                              {call.account_name ? ` · ${call.account_name}` : ""}
                            </p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <span className="block whitespace-nowrap text-fg">{formatCallDateTime(call.call_start_time)}</span>
                        <span className="mt-1 inline-block">
                          <LeadFollowUpBadge dueAt={call.call_start_time} />
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        <CallOutcomeBadge outcome={call.outcome} status={call.status} />
                        <p className="mt-1 text-xs text-ink-soft">{call.call_type}</p>
                      </td>
                      <td className="px-4 py-3 text-ink-soft">{call.owner_name ?? "Unassigned"}</td>
                      <td className="max-w-[240px] px-4 py-3 text-ink-soft">
                        <span className="block truncate" title={call.description ?? undefined}>
                          {call.description || "—"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ServerPagination
            pagination={pagination}
            pageSize={pageSize}
            onPageChange={(next) => {
              if (next >= 1 && next <= Math.max(1, pagination.total_pages)) setPage(next);
            }}
            onPageSizeChange={(next) => {
              setPageSize(next);
              setPage(1);
            }}
          />
        </>
      )}
    </section>
  );
}

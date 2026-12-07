"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, CheckCircle2, RefreshCw, Settings } from "lucide-react";
import CountryFlag from "@/shared/components/CountryFlag";
import DateRangeFilter from "@/shared/components/DateRangeFilter";
import SearchBox from "@/shared/components/SearchBox";
import ServerPagination from "@/shared/components/ServerPagination";
import Spinner from "@/shared/components/Spinner";
import { Tabs, type TabItem } from "@/shared/components/Tabs";
import type { PaginationMeta } from "@/shared/types/pagination";
import { splitPhone } from "@/shared/utils/countryCodes";
import { hasDateRange, type DateRange } from "@/shared/utils/dateRangeFilter";
import { usePersistedListFilters } from "@/features/savedFilters/hooks/usePersistedListFilters";
import { usePersistedPagination } from "@/features/savedFilters/hooks/usePersistedPagination";
import { usePersistedState } from "@/features/savedFilters/hooks/usePersistedState";
import { extractApiError } from "@/shared/utils/apiError";
import { WhatsAppService } from "@/features/whatsapp/services/WhatsAppService";
import type {
  BulkAction,
  BulkSelection,
  CompanyConnection,
  InboxCounts,
  InboxKeyword,
  InboxRow,
  InboxState,
  MatchedRecord,
} from "@/features/whatsapp/types/whatsapp.types";
import { withReturnTo } from "@/shared/utils/returnTo";
import { formatIst } from "@/features/whatsapp/utils/formatIst";
import { notifyWhatsAppChanged, onWhatsAppNewLeads } from "@/features/whatsapp/hooks/useWhatsAppStatus";
import { useInboxSelection } from "@/features/whatsapp/hooks/useInboxSelection";
import KeywordFilter from "@/features/whatsapp/components/KeywordFilter";
import WhatsAppBulkBar from "@/features/whatsapp/components/WhatsAppBulkBar";
import BulkActionModal from "@/features/whatsapp/components/BulkActionModal";
import ApproveChatModal from "@/features/whatsapp/components/ApproveChatModal";
import MergeChatModal from "@/features/whatsapp/components/MergeChatModal";
import RejectChatModal, { REJECT_REASON_LABEL } from "@/features/whatsapp/components/RejectChatModal";

const WHATSAPP_RETURN_PATH = "/dashboard/whatsapp";

const MATCHED_RECORD_ROUTE: Record<MatchedRecord["type"], string> = {
  lead: "leads",
  contact: "contacts",
  account: "accounts",
};

const DEFAULT_PAGE_SIZE = 20;
const EMPTY_PAGINATION: PaginationMeta = { page: 1, page_size: DEFAULT_PAGE_SIZE, total: 0, total_pages: 0 };
const EMPTY_COUNTS: InboxCounts = { pending: 0, approved: 0, rejected: 0, merged: 0, client: 0 };

const TAB_ORDER: { value: InboxState; label: string }[] = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "merged", label: "Merged" },
  { value: "rejected", label: "Rejected" },
  { value: "client", label: "Clients" },
];

/**
 * What is remembered for the inbox besides the search and the dates: the tab
 * you were on and the keyword. One set for all five tabs, so a filter applied
 * on Pending is still applied when you switch to Approved, and everything is
 * restored after a reload / restart (saved per user on the server).
 */
interface InboxView {
  state: InboxState;
  keyword: string;
}

const DEFAULT_VIEW: InboxView = { state: "pending", keyword: "" };
const KEYWORD_MAX_LENGTH = 100;

function restoreView(saved: unknown): InboxView | null {
  if (!saved || typeof saved !== "object") return null;
  const data = saved as Record<string, unknown>;
  const state = TAB_ORDER.find((tab) => tab.value === data.state)?.value ?? DEFAULT_VIEW.state;
  const keyword = typeof data.keyword === "string" ? data.keyword.trim().slice(0, KEYWORD_MAX_LENGTH) : "";
  return { state, keyword };
}

function serializeView(view: InboxView): unknown {
  const out: Record<string, unknown> = {};
  if (view.state !== DEFAULT_VIEW.state) out.state = view.state;
  if (view.keyword) out.keyword = view.keyword;
  return out;
}

const EMPTY_TEXT: Record<InboxState, string> = {
  pending: "No chats are waiting for review.",
  approved: "No approved chats yet.",
  merged: "No merged chats yet.",
  rejected: "No rejected chats.",
  client: "No chats from existing clients.",
};

interface ToastState {
  kind: "success" | "error";
  message: string;
}

interface MergeTarget {
  chat: InboxRow;
  lead: MatchedRecord | null;
}

/**
 * Admin/superadmin inbox: WhatsApp chats waiting to be verified one at a time
 * (approve / reject / merge / restore). The backend owns every rule.
 */
export default function WhatsAppInbox() {
  const [connection, setConnection] = useState<CompanyConnection | null>(null);
  const [isConnectionLoading, setIsConnectionLoading] = useState(true);
  const [connectionError, setConnectionError] = useState<string | null>(null);
  const [connectionReloadKey, setConnectionReloadKey] = useState(0);

  const tabsRef = useRef<HTMLDivElement>(null);
  // Search and dates are off by default (every chat shows). Search, dates, keyword
  // and the active tab are remembered across tabs, reloads and restarts.
  const { search, dateRange, setSearch, setDateRange } = usePersistedListFilters("whatsapp");
  const [view, setView] = usePersistedState<InboxView>("whatsapp-view", DEFAULT_VIEW, restoreView, serializeView);
  const { state, keyword } = view;
  const [keywordOptions, setKeywordOptions] = useState<InboxKeyword[]>([]);
  // Set once the keyword options have been fetched (or failed), so a saved
  // keyword is only judged against the real list.
  const [keywordsLoaded, setKeywordsLoaded] = useState(false);
  // Page and rows per page are remembered per user on the server, so coming back
  // from a lead lands on the same page of the same tab.
  const { page, setPage, pageSize, setPageSize } = usePersistedPagination("whatsapp", { defaultPageSize: DEFAULT_PAGE_SIZE });

  const [rows, setRows] = useState<InboxRow[]>([]);
  const [pagination, setPagination] = useState<PaginationMeta>(EMPTY_PAGINATION);
  const [counts, setCounts] = useState<InboxCounts>(EMPTY_COUNTS);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [refreshKey, setRefreshKey] = useState(0);

  const [approveTarget, setApproveTarget] = useState<InboxRow | null>(null);
  const [rejectTarget, setRejectTarget] = useState<InboxRow | null>(null);
  const [mergeTarget, setMergeTarget] = useState<MergeTarget | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);
  const [bulkSelection, setBulkSelection] = useState<BulkSelection | null>(null);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((kind: ToastState["kind"], message: string) => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    setToast({ kind, message });
    toastTimer.current = window.setTimeout(() => setToast(null), kind === "error" ? 5000 : 3000);
  }, []);

  // On phones the five tabs scroll sideways: keep the active one in view.
  useEffect(() => {
    tabsRef.current
      ?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')
      ?.scrollIntoView({ inline: "center", block: "nearest", behavior: "smooth" });
  }, [state]);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  // Whether the feature is on, and the defaults used to prefill the approve form.
  useEffect(() => {
    let cancelled = false;
    setIsConnectionLoading(true);
    setConnectionError(null);

    WhatsAppService.getConnection()
      .then((data) => {
        if (!cancelled) setConnection(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) setConnectionError(extractApiError(err, "Couldn't load the WhatsApp settings from the server."));
      })
      .finally(() => {
        if (!cancelled) setIsConnectionLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [connectionReloadKey]);

  const isEnabled = connection?.is_enabled === true;

  // The keyword filter's options. Best effort: if the keyword service is not
  // set up or is down, the filter is simply not shown and the inbox still works.
  useEffect(() => {
    if (!isEnabled) return;
    let cancelled = false;
    WhatsAppService.getInboxKeywords()
      .then((options) => {
        if (cancelled) return;
        setKeywordOptions(options);
        setKeywordsLoaded(true);
      })
      .catch(() => {
        if (cancelled) return;
        setKeywordOptions([]);
        setKeywordsLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, [isEnabled]);

  // A saved keyword that no longer exists (or whose filter is hidden because the
  // keyword service is down) would filter the inbox invisibly: drop it.
  useEffect(() => {
    if (!keywordsLoaded || !keyword) return;
    const lower = keyword.toLowerCase();
    if (!keywordOptions.some((option) => option.keyword.toLowerCase() === lower)) {
      setView((prev) => ({ ...prev, keyword: "" }));
    }
  }, [keywordsLoaded, keywordOptions, keyword, setView]);

  useEffect(() => {
    if (!isEnabled) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);

    WhatsAppService.getInbox({
      state,
      search,
      page,
      page_size: pageSize,
      date_from: dateRange.from || undefined,
      date_to: dateRange.to || undefined,
      keyword: keyword || undefined,
    })
      .then((data) => {
        if (cancelled) return;
        setRows(data.results);
        setPagination(data.pagination);
        setCounts(data.counts);
        if (data.pagination.total_pages > 0 && page > data.pagination.total_pages) {
          setPage(data.pagination.total_pages);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(extractApiError(err, "Couldn't load the inbox from the server."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEnabled, state, search, dateRange, keyword, page, pageSize, refreshKey, setPage]);

  // A sync just added chats (the notification bell heard about it): reload the
  // list and counts. Only the list reloads here, because the bell has already
  // refreshed the sidebar badge.
  useEffect(() => onWhatsAppNewLeads(() => setRefreshKey((value) => value + 1)), []);

  const handleSearchChange = useCallback((next: string) => {
    setSearch(next);
    setPage(1);
  }, [setSearch, setPage]);

  const handleKeywordChange = useCallback((next: string) => {
    setView((prev) => ({ ...prev, keyword: next }));
    setPage(1);
  }, [setView, setPage]);

  const handleDateRangeChange = useCallback((next: DateRange) => {
    setDateRange(next);
    setPage(1);
  }, [setDateRange, setPage]);

  /** After any change: refresh the list, the counts and the sidebar badge. */
  const afterAction = useCallback(() => {
    setRefreshKey((value) => value + 1);
    notifyWhatsAppChanged();
  }, []);

  async function handleRestore(chat: InboxRow) {
    if (restoringId) return;
    setRestoringId(chat.id);
    try {
      await WhatsAppService.restoreChat(chat.id);
      showToast("success", `${chat.phone} restored to Pending`);
      afterAction();
    } catch (err) {
      showToast("error", extractApiError(err, "Couldn't restore this chat. Try again."));
    } finally {
      setRestoringId(null);
    }
  }

  const isPendingTab = state === "pending";
  const pageIds = useMemo(() => rows.map((row) => row.id), [rows]);
  const selectionFilters = useMemo(
    () => ({
      search,
      date_from: dateRange.from || undefined,
      date_to: dateRange.to || undefined,
      keyword: keyword || undefined,
    }),
    [search, dateRange.from, dateRange.to, keyword],
  );
  const selection = useInboxSelection({
    enabled: isPendingTab,
    pageIds,
    total: pagination.total,
    filters: selectionFilters,
    resetKey: `${state}|${search}|${dateRange.from}|${dateRange.to}|${keyword}|${pageSize}`,
  });

  function openBulk(action: BulkAction) {
    setBulkSelection(selection.buildSelection(action));
  }

  const tabs: TabItem<InboxState>[] = TAB_ORDER.map((tab) => ({
    value: tab.value,
    label: `${tab.label} (${counts[tab.value]})`,
  }));

  const isFiltered = search.length > 0 || hasDateRange(dateRange) || keyword.length > 0;
  const showActions = state === "pending" || state === "rejected";
  const showLead = state === "approved" || state === "merged";
  const canApprove = connection?.is_configured === true;

  if (isConnectionLoading) {
    return (
      <div className="lp-card lp-list-page">
        <InboxSkeleton />
      </div>
    );
  }

  if (connectionError || !connection) {
    return (
      <div className="lp-card flex items-center justify-between gap-3 bg-danger-soft px-4 py-3 text-sm text-danger">
        <p>{connectionError ?? "Couldn't load the WhatsApp settings from the server."}</p>
        <button
          type="button"
          onClick={() => setConnectionReloadKey((value) => value + 1)}
          className="flex shrink-0 items-center gap-1.5 rounded-md border border-danger/30 px-2.5 py-1 text-xs font-semibold transition hover:bg-surface"
        >
          <RefreshCw size={12} />
          Retry
        </button>
      </div>
    );
  }

  if (!connection.is_enabled) {
    return (
      <div className="lp-card px-6 py-10 text-center">
        <p className="font-serif text-lg text-fg">WhatsApp is not enabled</p>
        <p className="mt-1 text-sm text-ink-soft">
          WhatsApp is not enabled for your company. Contact your platform administrator.
        </p>
      </div>
    );
  }

  return (
    <div className="lp-card lp-list-page">
      <div className="lp-list-head lp-wa-head flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-3 py-2 sm:px-4">
        <div className="lp-head-title order-1 min-w-0">
          <h1 className="font-serif text-lg leading-tight text-fg">WhatsApp Inbox</h1>
          <p className="text-xs text-ink-soft">
            {pagination.total} {pagination.total === 1 ? "chat" : "chats"} in this tab
          </p>
        </div>
        <div className="lp-head-tools order-3 flex w-full min-w-0 flex-wrap items-center gap-2 sm:order-2 sm:w-auto sm:flex-1 sm:px-2 min-[1700px]:order-3">
          <SearchBox
            value={search}
            onSearchChange={handleSearchChange}
            placeholder="Search phone, name or message"
            ariaLabel="Search WhatsApp chats"
          />
        </div>
        <div className="lp-head-actions order-2 ml-auto flex gap-2 sm:order-3 min-[1700px]:order-4">
          <Link
            href="/dashboard/whatsapp/settings"
            aria-label="WhatsApp settings"
            title="Settings"
            className="lp-wa-settings inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium text-fg transition hover:bg-paper active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
          >
            <Settings size={14} aria-hidden="true" />
            <span className="lp-wa-settings__label">Settings</span>
          </Link>
        </div>
        {/* Tabs share the header bar on wide screens (saves a whole row of
            vertical space for the table) and drop to their own row below
            that. shrink-0 + vertical padding: the row has overflow-x-auto,
            so without them the card's flex column can squeeze the tabs or
            clip the active thumb's shadow / focus ring. */}
        <div ref={tabsRef} className="lp-wa-tabs order-4 w-full shrink-0 overflow-x-auto py-1 min-[1700px]:order-2 min-[1700px]:w-auto min-[1700px]:overflow-visible [&>div]:mt-0">
          <Tabs
            tabs={tabs}
            active={state}
            onChange={(next) => {
              setView((prev) => ({ ...prev, state: next }));
              setPage(1);
            }}
          />
        </div>
      </div>
      <DateRangeFilter
        value={dateRange}
        onChange={handleDateRangeChange}
        label="First message"
        trailing={<KeywordFilter options={keywordOptions} value={keyword} onChange={handleKeywordChange} />}
      />

      {!connection.is_configured && (
        <p role="status" className="shrink-0 border-y border-amber/40 bg-amber/10 px-4 py-3 text-sm text-fg">
          An owner must be set in{" "}
          <Link href="/dashboard/whatsapp/settings" className="font-medium text-slate hover:underline">
            WhatsApp settings
          </Link>{" "}
          before chats can be approved.
        </p>
      )}

      {error && <p className="shrink-0 border-b border-line bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>}

      {isPendingTab && (
        <WhatsAppBulkBar
          count={selection.selectedCount}
          total={selection.total}
          pageSelected={selection.pageSelected}
          allMatching={selection.allMatching}
          onSelectAllMatching={selection.selectAllMatching}
          onClear={selection.clear}
          onApprove={() => openBulk("approve")}
          onReject={() => openBulk("reject")}
        />
      )}

      {isLoading ? (
        <div className="min-h-[14rem] flex-1 overflow-hidden">
          <InboxSkeleton />
        </div>
      ) : rows.length === 0 ? (
        <div className="flex min-h-[14rem] flex-1 items-center justify-center">
          <EmptyState
            text={isFiltered ? "No chats match your search, dates or keyword." : EMPTY_TEXT[state]}
            isSearch={isFiltered}
          />
        </div>
      ) : (
        <>
          <div className="lp-table-scroll">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead>
                <tr className="border-b border-line text-xs font-semibold uppercase tracking-wide text-ink-soft">
                  {isPendingTab && (
                    <th className="w-10 px-4 py-2">
                      <input
                        type="checkbox"
                        checked={selection.pageSelected}
                        ref={(el) => {
                          if (el) el.indeterminate = selection.pagePartlySelected;
                        }}
                        onChange={selection.togglePage}
                        aria-label="Select all chats on this page"
                        className="h-4 w-4 cursor-pointer accent-slate"
                      />
                    </th>
                  )}
                  <th className="px-4 py-2">Phone</th>
                  <th className="px-4 py-2">First message</th>
                  <th className="px-4 py-2">Arrived</th>
                  <th className="px-4 py-2">Name</th>
                  {showLead && <th className="px-4 py-2">Lead</th>}
                  <th className="px-4 py-2">Flags</th>
                  {showActions && (
                    <th className="lp-sticky-end px-4 py-2" aria-label="Actions">
                      Actions
                    </th>
                  )}
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <InboxTableRow
                    key={row.id}
                    row={row}
                    state={state}
                    showLead={showLead}
                    showActions={showActions}
                    selectable={isPendingTab}
                    selected={selection.isSelected(row.id)}
                    onToggleSelect={() => selection.toggleRow(row.id)}
                    canApprove={canApprove}
                    isRestoring={restoringId === row.id}
                    onApprove={() => setApproveTarget(row)}
                    onReject={() => setRejectTarget(row)}
                    onMerge={() => setMergeTarget({ chat: row, lead: null })}
                    onRestore={() => void handleRestore(row)}
                  />
                ))}
              </tbody>
            </table>
          </div>

          <ServerPagination
            pagination={pagination}
            pageSize={pageSize}
            onPageChange={setPage}
            onPageSizeChange={(next) => {
              setPageSize(next);
              setPage(1);
            }}
          />
        </>
      )}

      {bulkSelection && (
        <BulkActionModal
          selection={bulkSelection}
          connection={connection}
          onClose={(changed) => {
            setBulkSelection(null);
            if (changed) {
              selection.clear();
              afterAction();
            }
          }}
        />
      )}

      {approveTarget && (
        <ApproveChatModal
          key={approveTarget.id}
          chat={approveTarget}
          connection={connection}
          onClose={() => setApproveTarget(null)}
          onApproved={(leadName) => {
            setApproveTarget(null);
            showToast("success", `Approved — lead "${leadName}" created`);
            afterAction();
          }}
          onChanged={afterAction}
          onMergeInstead={(chat, lead) => {
            setApproveTarget(null);
            setMergeTarget({ chat, lead });
          }}
        />
      )}

      {rejectTarget && (
        <RejectChatModal
          key={rejectTarget.id}
          chat={rejectTarget}
          onClose={() => setRejectTarget(null)}
          onRejected={() => {
            const phone = rejectTarget.phone;
            setRejectTarget(null);
            showToast("success", `${phone} rejected`);
            afterAction();
          }}
        />
      )}

      {mergeTarget && (
        <MergeChatModal
          key={mergeTarget.chat.id}
          chat={mergeTarget.chat}
          initialLead={mergeTarget.lead ? { id: mergeTarget.lead.id, name: mergeTarget.lead.name } : null}
          onClose={() => setMergeTarget(null)}
          onMerged={(leadName) => {
            setMergeTarget(null);
            showToast("success", `Message added to ${leadName || "the lead"}`);
            afterAction();
          }}
        />
      )}

      <div aria-live="polite" role="status">
        {toast && (
          <div
            className={`fixed bottom-6 right-6 z-[60] flex max-w-[calc(100vw-3rem)] items-center gap-2 rounded-md border px-4 py-3 text-sm font-medium shadow-lg animate-toast-in ${
              toast.kind === "success"
                ? "border-success/30 bg-success-soft text-success"
                : "border-danger/30 bg-danger-soft text-danger"
            }`}
          >
            {toast.kind === "success" ? (
              <CheckCircle2 size={16} className="shrink-0 animate-pop-in" />
            ) : (
              <AlertCircle size={16} className="shrink-0" />
            )}
            {toast.message}
          </div>
        )}
      </div>
    </div>
  );
}

function InboxTableRow({
  row,
  state,
  showLead,
  showActions,
  selectable,
  selected,
  onToggleSelect,
  canApprove,
  isRestoring,
  onApprove,
  onReject,
  onMerge,
  onRestore,
}: {
  row: InboxRow;
  state: InboxState;
  showLead: boolean;
  showActions: boolean;
  selectable: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  canApprove: boolean;
  isRestoring: boolean;
  onApprove: () => void;
  onReject: () => void;
  onMerge: () => void;
  onRestore: () => void;
}) {
  const { country, national } = splitPhone(row.phone);
  const rejectReason = row.reject_reason ? REJECT_REASON_LABEL[row.reject_reason] ?? row.reject_reason : "";

  return (
    <tr className="border-b border-line align-top last:border-0 hover:bg-paper">
      {selectable && (
        <td className="w-10 px-4 py-3">
          <input
            type="checkbox"
            checked={selected}
            onChange={onToggleSelect}
            aria-label={`Select ${row.phone}`}
            className="h-4 w-4 cursor-pointer accent-slate"
          />
        </td>
      )}
      <td className="whitespace-nowrap px-4 py-3">
        <span className="flex items-center gap-2 font-medium text-fg">
          <CountryFlag iso={country.iso} />
          {row.phone.startsWith("+") ? `+${country.dial} ${national}` : row.phone}
        </span>
      </td>
      <td className="max-w-xs px-4 py-3 text-ink-soft">
        <p className="line-clamp-2 break-words" title={row.first_message}>
          {row.first_message || "—"}
        </p>
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-ink-soft">{formatIst(row.first_message_at) || "—"}</td>
      <td className="px-4 py-3 text-fg">{row.temp_name || "—"}</td>
      {showLead && (
        <td className="px-4 py-3">
          {row.lead ? (
            <Link href={`/dashboard/leads/${row.lead.id}`} className="font-medium text-slate hover:underline">
              {row.lead.name || "(No name)"}
            </Link>
          ) : (
            <span className="text-ink-soft">—</span>
          )}
        </td>
      )}
      <td className="min-w-[10rem] px-4 py-3">
        <div className="flex flex-wrap items-center gap-1.5">
          {row.possible_duplicate && (
            row.matched_record && row.matched_record.name != null ? (
              <Link
                href={withReturnTo(
                  `/dashboard/${MATCHED_RECORD_ROUTE[row.matched_record.type]}/${row.matched_record.id}`,
                  WHATSAPP_RETURN_PATH,
                )}
                title={`Open matching ${row.matched_record.type}: ${row.matched_record.name || "(No name)"}`}
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-amber/20 px-2.5 py-1 text-xs font-medium text-amber-dark hover:bg-amber/30 hover:underline"
              >
                Possible duplicate
              </Link>
            ) : (
              <span
                title={row.matched_record ? "The matching record no longer exists" : undefined}
                className="inline-flex shrink-0 items-center whitespace-nowrap rounded-full bg-amber/20 px-2.5 py-1 text-xs font-medium text-amber-dark"
              >
                Possible duplicate
              </span>
            )
          )}
          {state === "client" && (
            <span className="text-sm text-fg">{row.matched_record?.name || "Existing client"}</span>
          )}
          {state === "rejected" && rejectReason && (
            <span title={row.reject_note || undefined} className="inline-flex max-w-full items-center rounded-full bg-paper px-2.5 py-1 text-xs font-medium text-ink-soft">
              {rejectReason}
            </span>
          )}
          {!row.possible_duplicate && state !== "client" && !(state === "rejected" && rejectReason) && (
            <span className="text-ink-soft">—</span>
          )}
        </div>
      </td>
      {showActions && (
        <td className="lp-sticky-end px-4 py-3">
          <div className="flex flex-wrap items-center gap-2">
            {state === "pending" && (
              <>
                <button
                  type="button"
                  onClick={onApprove}
                  disabled={!canApprove}
                  title={canApprove ? undefined : "An owner must be set in WhatsApp settings first"}
                  className="rounded-md bg-ink px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-ink-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
                >
                  Approve
                </button>
                <button
                  type="button"
                  onClick={onReject}
                  className="rounded-md border border-danger/40 bg-danger-soft px-3 py-1.5 text-xs font-semibold text-danger transition hover:opacity-90 active:scale-[0.98]"
                >
                  Reject
                </button>
                <button
                  type="button"
                  onClick={onMerge}
                  className="rounded-md border border-line px-3 py-1.5 text-xs font-medium text-fg transition hover:bg-paper active:scale-[0.98]"
                >
                  Merge
                </button>
              </>
            )}
            {state === "rejected" && (
              <button
                type="button"
                onClick={onRestore}
                disabled={isRestoring}
                className="flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-xs font-medium text-fg transition hover:bg-paper active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isRestoring && <Spinner size="sm" />}
                Restore
              </button>
            )}
          </div>
        </td>
      )}
    </tr>
  );
}

function InboxSkeleton() {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: 5 }).map((_, i) => (
        <div key={i} className="h-10 animate-shimmer rounded-md" />
      ))}
    </div>
  );
}

function EmptyState({ text, isSearch }: { text: string; isSearch: boolean }) {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-16 text-center animate-scale-in">
      <p className="font-serif text-lg text-fg">{isSearch ? "No matching chats" : "Nothing here"}</p>
      <p className="max-w-sm text-sm text-ink-soft">{text}</p>
    </div>
  );
}

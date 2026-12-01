"use client";

import { Check, X } from "lucide-react";

interface WhatsAppBulkBarProps {
  count: number;
  /** How many pending chats match the search and filters (all pages). */
  total: number;
  /** Every row on the page is ticked, so the "select all matching" offer is shown. */
  pageSelected: boolean;
  /** The selection already means "every pending chat matching". */
  allMatching: boolean;
  onSelectAllMatching: () => void;
  onClear: () => void;
  onApprove: () => void;
  onReject: () => void;
  disabled?: boolean;
}

/** Same look as `BulkDeleteBar`, with Approve / Reject instead of Delete. */
export default function WhatsAppBulkBar({
  count,
  total,
  pageSelected,
  allMatching,
  onSelectAllMatching,
  onClear,
  onApprove,
  onReject,
  disabled = false,
}: WhatsAppBulkBarProps) {
  if (!count) return null;
  return (
    <div className="lp-list-head lp-bulk flex flex-wrap items-center justify-between gap-x-3 gap-y-2 border-b border-line bg-paper px-4 py-2">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span className="text-sm font-medium text-fg">
          {allMatching ? `All ${total.toLocaleString()} matching selected` : `${count} selected`}
        </span>
        {!allMatching && pageSelected && total > count && (
          <button
            type="button"
            onClick={onSelectAllMatching}
            className="text-sm font-medium text-slate hover:underline"
          >
            Select all {total.toLocaleString()} matching
          </button>
        )}
      </div>
      <div className="flex items-center gap-2">
        <button type="button" onClick={onClear} disabled={disabled} className="inline-flex items-center gap-1.5 rounded-md border border-line px-3 py-1.5 text-sm hover:bg-surface disabled:opacity-50">
          <X size={14} /> Clear
        </button>
        <button type="button" onClick={onApprove} disabled={disabled} className="inline-flex items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 text-sm font-semibold text-white hover:bg-ink-2 disabled:opacity-50">
          <Check size={14} /> Approve selected
        </button>
        <button type="button" onClick={onReject} disabled={disabled} className="inline-flex items-center gap-1.5 rounded-md bg-danger px-3 py-1.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
          <X size={14} /> Reject selected
        </button>
      </div>
    </div>
  );
}

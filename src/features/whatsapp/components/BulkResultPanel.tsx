"use client";

import { useState } from "react";
import { AlertCircle, CheckCircle2, ChevronDown, ChevronRight } from "lucide-react";
import Spinner from "@/shared/components/Spinner";
import { extractApiError } from "@/shared/utils/apiError";
import { WhatsAppService } from "@/features/whatsapp/services/WhatsAppService";
import type {
  BulkAction,
  BulkExecuteResult,
  BulkUndoResult,
} from "@/features/whatsapp/types/whatsapp.types";

interface BulkResultPanelProps {
  action: BulkAction;
  result: BulkExecuteResult;
  onClose: () => void;
}

const shortId = (id: string) => (id.length > 8 ? id.slice(0, 8) : id);

/** What a finished bulk action did, with a way to undo the whole batch. */
export default function BulkResultPanel({ action, result, onClose }: BulkResultPanelProps) {
  const [showFailures, setShowFailures] = useState(false);
  const [confirmingUndo, setConfirmingUndo] = useState(false);
  const [isUndoing, setIsUndoing] = useState(false);
  const [undoError, setUndoError] = useState<string | null>(null);
  const [undoResult, setUndoResult] = useState<BulkUndoResult | null>(null);

  const done = action === "approve" ? result.created : result.rejected;
  const canUndo = Boolean(result.batch_id) && done > 0 && !undoResult;

  async function handleUndo() {
    if (isUndoing) return;
    setIsUndoing(true);
    setUndoError(null);
    try {
      setUndoResult(await WhatsAppService.bulkUndo(result.batch_id));
      setConfirmingUndo(false);
    } catch (err) {
      setUndoError(extractApiError(err, "Couldn't undo this batch. Try again."));
      setConfirmingUndo(false);
    } finally {
      setIsUndoing(false);
    }
  }

  const stats: { label: string; value: number; tone?: "danger" }[] = [
    { label: action === "approve" ? "Leads created" : "Chats rejected", value: done },
    { label: "Possible duplicates skipped", value: result.possible_duplicates_skipped },
    { label: "Clients skipped", value: result.clients_skipped },
    { label: "Failed", value: result.failed, tone: result.failed > 0 ? "danger" : undefined },
  ];

  return (
    <div className="flex min-h-0 flex-col">
      <div className="border-b border-line px-5 py-4 pr-12">
        <h2 id="wa-bulk-title" className="flex items-center gap-2 font-serif text-lg text-fg">
          <CheckCircle2 size={18} className="text-success" aria-hidden="true" />
          {action === "approve" ? "Bulk approve finished" : "Bulk reject finished"}
        </h2>
      </div>

      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <dl className="grid grid-cols-2 gap-2">
          {stats.map((stat) => (
            <div key={stat.label} className="rounded-md border border-line bg-paper/60 px-3 py-2">
              <dt className="text-xs text-ink-soft">{stat.label}</dt>
              <dd className={`text-lg font-semibold ${stat.tone === "danger" ? "text-danger" : "text-fg"}`}>
                {stat.value.toLocaleString()}
              </dd>
            </div>
          ))}
        </dl>

        {result.failures.length > 0 && (
          <div className="rounded-md border border-line">
            <button
              type="button"
              onClick={() => setShowFailures((value) => !value)}
              aria-expanded={showFailures}
              className="flex w-full items-center gap-1.5 px-3 py-2 text-left text-sm font-medium text-fg hover:bg-paper"
            >
              {showFailures ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
              {result.failures.length} failed {result.failures.length === 1 ? "chat" : "chats"}
            </button>
            {showFailures && (
              <ul className="max-h-48 divide-y divide-line overflow-y-auto border-t border-line text-sm">
                {result.failures.map((failure, index) => (
                  <li key={`${failure.chat_id}-${index}`} className="flex gap-3 px-3 py-2">
                    <code className="shrink-0 text-xs text-ink-soft" title={failure.chat_id}>
                      {shortId(failure.chat_id)}
                    </code>
                    <span className="min-w-0 break-words text-fg">{failure.reason}</span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {undoResult && (
          <div role="status" className="space-y-2 rounded-md border border-line bg-paper/60 px-3 py-3 text-sm text-fg">
            <p className="font-medium">
              Undone: {undoResult.undone.toLocaleString()} {undoResult.undone === 1 ? "chat" : "chats"} back in Pending.
            </p>
            {undoResult.not_undone.length > 0 && (
              <div>
                <p className="text-danger">
                  Not undone: {undoResult.not_undone.length.toLocaleString()}
                </p>
                <ul className="mt-1 max-h-40 divide-y divide-line overflow-y-auto rounded-md border border-line bg-surface">
                  {undoResult.not_undone.map((item, index) => (
                    <li key={`${item.chat_id}-${index}`} className="flex gap-3 px-3 py-2">
                      <code className="shrink-0 text-xs text-ink-soft" title={`Chat ${item.chat_id}`}>
                        {shortId(item.chat_id)}
                      </code>
                      <span className="min-w-0 break-words">{item.reason}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {undoError && (
          <p role="alert" className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
            <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
            {undoError}
          </p>
        )}

        {confirmingUndo && (
          <div role="alertdialog" aria-label="Confirm undo" className="space-y-2 rounded-md border border-amber/40 bg-amber/10 px-3 py-3 text-sm text-fg">
            <p>
              {action === "approve"
                ? `Undo this batch? The ${done.toLocaleString()} leads it created are removed and the chats return to Pending. Leads that have changed since may not be undone.`
                : `Undo this batch? The ${done.toLocaleString()} rejected chats return to Pending.`}
            </p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => void handleUndo()}
                disabled={isUndoing}
                className="flex items-center gap-2 rounded-md bg-danger px-3 py-1.5 text-xs font-semibold text-white hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
              >
                {isUndoing && <Spinner size="sm" className="border-white/30 border-t-white" />}
                Yes, undo
              </button>
              <button
                type="button"
                onClick={() => setConfirmingUndo(false)}
                disabled={isUndoing}
                className="rounded-md border border-line bg-surface px-3 py-1.5 text-xs font-medium text-fg hover:bg-paper disabled:opacity-60"
              >
                Keep batch
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
        {canUndo && !confirmingUndo && (
          <button
            type="button"
            onClick={() => setConfirmingUndo(true)}
            className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper"
          >
            Undo this batch
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          disabled={isUndoing}
          className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-ink-2 disabled:opacity-60"
        >
          Done
        </button>
      </div>
    </div>
  );
}

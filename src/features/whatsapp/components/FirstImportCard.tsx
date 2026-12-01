"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { CheckCircle2, RefreshCw } from "lucide-react";
import { WhatsAppService } from "@/features/whatsapp/services/WhatsAppService";
import type { FirstImportPreview } from "@/features/whatsapp/types/whatsapp.types";
import { formatIst } from "@/features/whatsapp/utils/formatIst";
import Modal from "@/shared/components/Modal";
import Spinner from "@/shared/components/Spinner";
import { extractApiError } from "@/shared/utils/apiError";

interface FirstImportCardProps {
  /** The import was confirmed in this session: show the success state instead of the preview. */
  confirmed: boolean;
  /** Called after a successful confirm so the parent can refresh the connection and logs. */
  onConfirmed: () => void;
  /** Called after "Refresh preview" ran a sync so the parent can refresh the logs. */
  onSynced: () => void;
}

function readStatus(error: unknown): number | null {
  const status = (error as { response?: { status?: number } } | null)?.response?.status;
  return typeof status === "number" ? status : null;
}

/**
 * Shown while the first import is unconfirmed: a preview of what the first
 * sync would bring into the inbox, and the button that confirms it.
 */
export default function FirstImportCard({ confirmed, onConfirmed, onSynced }: FirstImportCardProps) {
  const [preview, setPreview] = useState<FirstImportPreview | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [isHidden, setIsHidden] = useState(false);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [isConfirming, setIsConfirming] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (confirmed) return;
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);

    WhatsAppService.getFirstImportPreview()
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        // 409 = the import was already confirmed: nothing to show.
        if (readStatus(error) === 409) {
          setIsHidden(true);
          return;
        }
        setLoadError(extractApiError(error, "Couldn't load the import preview."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [confirmed, reloadKey]);

  const handleRefresh = useCallback(async () => {
    if (isRefreshing) return;
    setIsRefreshing(true);
    setActionError(null);
    try {
      await WhatsAppService.syncNow();
      onSynced();
      setReloadKey((value) => value + 1);
    } catch (error) {
      // e.g. 409 while a sync is already running.
      setActionError(extractApiError(error, "Couldn't refresh the preview. Try again."));
    } finally {
      setIsRefreshing(false);
    }
  }, [isRefreshing, onSynced]);

  async function handleConfirm() {
    if (isConfirming) return;
    setIsConfirming(true);
    setActionError(null);
    try {
      await WhatsAppService.confirmFirstImport();
      setIsConfirmOpen(false);
      onConfirmed();
    } catch (error) {
      setIsConfirmOpen(false);
      if (readStatus(error) === 409) {
        // Confirmed elsewhere: just refresh the screen.
        onConfirmed();
      } else {
        setActionError(extractApiError(error, "Couldn't confirm the import. Try again."));
      }
    } finally {
      setIsConfirming(false);
    }
  }

  if (confirmed) {
    return (
      <section aria-labelledby="wa-first-import-title" className="lp-card overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-4">
          <div className="flex items-start gap-2">
            <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-success" />
            <div>
              <h2 id="wa-first-import-title" className="text-base font-semibold text-fg">
                First import confirmed
              </h2>
              <p className="text-sm text-ink-soft">Your WhatsApp chats are now in the inbox, ready to review.</p>
            </div>
          </div>
          <Link
            href="/dashboard/whatsapp"
            className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-2 active:scale-[0.98]"
          >
            Open WhatsApp inbox
          </Link>
        </div>
      </section>
    );
  }

  if (isHidden) return null;

  const count = preview?.would_create ?? 0;

  return (
    <section aria-labelledby="wa-first-import-title" className="lp-card overflow-hidden">
      <div className="border-b border-line px-4 py-3">
        <h2 id="wa-first-import-title" className="text-base font-semibold text-fg">
          First import
        </h2>
        <p className="text-sm text-ink-soft">
          Nothing has entered the inbox yet. Check what the first sync found, then confirm to import it.
        </p>
      </div>

      <div className="space-y-4 p-4">
        {isLoading ? (
          <div className="animate-pulse space-y-3" aria-hidden="true">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              {[0, 1, 2, 3].map((item) => (
                <div key={item} className="h-16 rounded-md bg-paper" />
              ))}
            </div>
          </div>
        ) : loadError || !preview ? (
          <div className="flex items-center justify-between gap-3 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
            <p>{loadError ?? "Couldn't load the import preview."}</p>
            <button
              type="button"
              onClick={() => setReloadKey((value) => value + 1)}
              className="flex shrink-0 items-center gap-1.5 rounded-md border border-danger/30 px-2.5 py-1 text-xs font-semibold transition hover:bg-surface"
            >
              <RefreshCw size={12} />
              Retry
            </button>
          </div>
        ) : (
          <>
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <StatTile label="Found" value={preview.found} />
              <StatTile label="Will enter inbox" value={preview.would_create} />
              <StatTile label="Already clients" value={preview.clients} />
              <StatTile label="Possible duplicates" value={preview.possible_merges} />
            </dl>
            <p className="text-xs text-ink-soft">
              Preview from {formatIst(preview.generated_at)}
              {preview.invalid > 0 ? ` · ${preview.invalid} chat${preview.invalid === 1 ? "" : "s"} skipped as invalid` : ""}
            </p>
          </>
        )}

        {actionError && (
          <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
            {actionError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
          <button
            type="button"
            onClick={() => void handleRefresh()}
            disabled={isRefreshing || isConfirming}
            className="flex items-center gap-2 rounded-md border border-line px-4 py-2 text-sm font-medium text-fg transition hover:bg-paper disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isRefreshing ? <Spinner size="sm" /> : <RefreshCw size={14} />}
            Refresh preview
          </button>
          <button
            type="button"
            onClick={() => setIsConfirmOpen(true)}
            disabled={!preview || isLoading || isRefreshing || isConfirming}
            className="rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            Confirm import
          </button>
        </div>
      </div>

      <Modal
        isOpen={isConfirmOpen}
        onClose={() => {
          if (!isConfirming) setIsConfirmOpen(false);
        }}
        maxWidthClass="max-w-md"
        ariaLabelledBy="wa-confirm-import-title"
      >
        <div className="space-y-4 p-6">
          <h3 id="wa-confirm-import-title" className="pr-8 font-serif text-lg text-fg">
            Import {count} chat{count === 1 ? "" : "s"} into the inbox?
          </h3>
          <p className="text-sm text-ink-soft">You can still reject any of them.</p>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setIsConfirmOpen(false)}
              disabled={isConfirming}
              className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleConfirm()}
              disabled={isConfirming}
              className="flex items-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isConfirming && <Spinner size="sm" className="border-white/30 border-t-white" />}
              Confirm import
            </button>
          </div>
        </div>
      </Modal>
    </section>
  );
}

function StatTile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-md border border-line bg-paper/60 px-3 py-2">
      <dt className="text-xs font-medium text-ink-soft">{label}</dt>
      <dd className="mt-0.5 text-xl font-semibold text-fg">{value}</dd>
    </div>
  );
}

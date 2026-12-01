"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import Link from "next/link";
import Modal from "@/shared/components/Modal";
import OwnerPicker from "@/shared/components/OwnerPicker";
import Select, { type SelectOption } from "@/shared/components/Select";
import Spinner from "@/shared/components/Spinner";
import { extractApiError } from "@/shared/utils/apiError";
import { userService } from "@/features/users/services/userService";
import type { LeadOwnerOption } from "@/features/auth/types/auth.types";
import { usePicklists } from "@/features/picklists/hooks/useLeadPicklists";
import { toSelectOptions } from "@/features/picklists/utils/optionHelpers";
import { WhatsAppService } from "@/features/whatsapp/services/WhatsAppService";
import type {
  BulkApproveSettings,
  BulkExecutePayload,
  BulkExecuteResult,
  BulkPreview,
  BulkRejectSettings,
  BulkSelection,
  CompanyConnection,
  RejectReason,
} from "@/features/whatsapp/types/whatsapp.types";
import { readInboxError } from "@/features/whatsapp/utils/inboxErrors";
import { REJECT_REASON_LABEL } from "@/features/whatsapp/components/RejectChatModal";
import BulkResultPanel from "@/features/whatsapp/components/BulkResultPanel";

interface BulkActionModalProps {
  /** Built when the modal opens; the modal never changes it. Its `action` picks approve or reject. */
  selection: BulkSelection;
  connection: CompanyConnection;
  /** `changed` is true once a batch ran (or was undone): the caller refreshes and clears the selection. */
  onClose: (changed: boolean) => void;
}

const SYSTEM_NONE = "None";
const NOTE_MAX_LENGTH = 500;

const REASON_OPTIONS: SelectOption[] = (Object.keys(REJECT_REASON_LABEL) as RejectReason[]).map((value) => ({
  value,
  label: REJECT_REASON_LABEL[value],
}));

const inputClass =
  "w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-base text-fg shadow-sm outline-none transition focus:border-slate focus:ring-4 focus:ring-slate/15 disabled:opacity-60 sm:text-sm";

const plural = (count: number, one: string, many: string) =>
  `${count.toLocaleString()} ${count === 1 ? one : many}`;

/** Counted, confirmed bulk approve / reject for the Pending tab. */
export default function BulkActionModal({ selection, connection, onClose }: BulkActionModalProps) {
  const action = selection.action;
  const isApprove = action === "approve";
  const picklists = usePicklists("leads");

  const [preview, setPreview] = useState<BulkPreview | null>(null);
  const [isPreviewLoading, setIsPreviewLoading] = useState(true);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewKey, setPreviewKey] = useState(0);
  const [countChanged, setCountChanged] = useState(false);

  // Approve settings
  const [ownerId, setOwnerId] = useState("");
  const [ownerLabel, setOwnerLabel] = useState("");
  const [leadStatus, setLeadStatus] = useState(connection.default_status ?? "");
  const [leadSource, setLeadSource] = useState(connection.lead_source ?? "");
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [ownersError, setOwnersError] = useState<string | null>(null);

  // Reject settings
  const [reason, setReason] = useState<RejectReason | "">("");
  const [note, setNote] = useState("");

  const [isSaving, setIsSaving] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<BulkExecuteResult | null>(null);
  // The result panel can undo the batch; either way the list has changed.
  const changed = result !== null;

  useEffect(() => {
    let cancelled = false;
    setIsPreviewLoading(true);
    setPreviewError(null);
    WhatsAppService.bulkPreview(selection)
      .then((data) => {
        if (!cancelled) setPreview(data);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setPreview(null);
          setPreviewError(extractApiError(err, "Couldn't count the selected chats. Try again."));
        }
      })
      .finally(() => {
        if (!cancelled) setIsPreviewLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selection, previewKey]);

  useEffect(() => {
    if (!isApprove) return;
    let cancelled = false;
    userService
      .getLeadOwners()
      .then((data) => {
        if (!cancelled) setOwners(Array.isArray(data) ? data : []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setOwnersError(extractApiError(err, "Couldn't load the list of owners."));
      });
    return () => {
      cancelled = true;
    };
  }, [isApprove]);

  const statusOptions = useMemo<SelectOption[]>(
    () =>
      toSelectOptions(
        picklists.options.lead_status.filter((value) => value !== SYSTEM_NONE),
        connection.default_status,
      ),
    [picklists.options.lead_status, connection.default_status],
  );
  const sourceOptions = useMemo<SelectOption[]>(
    () =>
      toSelectOptions(
        picklists.options.lead_source.filter((value) => value !== SYSTEM_NONE),
        connection.lead_source,
      ),
    [picklists.options.lead_source, connection.lead_source],
  );

  const needsOwner = isApprove && !connection.is_configured && !ownerId;
  const trimmedNote = note.trim();
  const rejectIncomplete = !isApprove && (!reason || (reason === "OTHER" && !trimmedNote));
  const actionable = preview?.actionable ?? 0;
  const overCap = preview?.over_cap === true;
  const canConfirm =
    !!preview && !isPreviewLoading && !isSaving && !overCap && actionable > 0 && !needsOwner && !rejectIncomplete;

  function handleClose() {
    if (isSaving) return;
    onClose(changed);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canConfirm || !preview) return;

    let settings: BulkApproveSettings | BulkRejectSettings;
    if (isApprove) {
      const approve: BulkApproveSettings = ownerId ? { owner_id: ownerId } : { use_default_assignment: true };
      if (leadStatus && leadStatus !== (connection.default_status ?? "")) approve.lead_status = leadStatus;
      if (leadSource && leadSource !== (connection.lead_source ?? "")) approve.lead_source = leadSource;
      settings = approve;
    } else {
      settings = trimmedNote ? { reason: reason as RejectReason, note: trimmedNote } : { reason: reason as RejectReason };
    }

    setIsSaving(true);
    setSubmitError(null);
    setCountChanged(false);
    try {
      const payload = { ...selection, ...settings, confirm_count: preview.actionable } as BulkExecutePayload;
      setResult(await WhatsAppService.bulkExecute(payload));
    } catch (err) {
      const parsed = readInboxError(err, "Couldn't complete the bulk action. Try again.");
      if (parsed.status === 409 && parsed.code === "COUNT_CHANGED") {
        // The numbers moved since the preview: show the fresh ones and let the user confirm again.
        setCountChanged(true);
        setPreviewKey((value) => value + 1);
      } else {
        setSubmitError(parsed.message);
      }
    } finally {
      setIsSaving(false);
    }
  }

  if (result) {
    return (
      <Modal isOpen onClose={handleClose} maxWidthClass="max-w-lg" ariaLabelledBy="wa-bulk-title">
        <BulkResultPanel action={action} result={result} onClose={handleClose} />
      </Modal>
    );
  }

  const confirmLabel = `${isApprove ? "Approve" : "Reject"} ${plural(actionable, "chat", "chats")}`;

  return (
    <Modal isOpen onClose={handleClose} maxWidthClass="max-w-lg" ariaLabelledBy="wa-bulk-title">
      <form onSubmit={(event) => void handleSubmit(event)} noValidate className="flex min-h-0 flex-col">
        <div className="border-b border-line px-5 py-4 pr-12">
          <h2 id="wa-bulk-title" className="font-serif text-lg text-fg">
            {isApprove ? "Approve selected chats" : "Reject selected chats"}
          </h2>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {isPreviewLoading ? (
            <div className="flex items-center gap-2 text-sm text-ink-soft">
              <Spinner size="sm" /> Counting the selected chats…
            </div>
          ) : previewError ? (
            <div role="alert" className="flex items-center justify-between gap-3 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              <p>{previewError}</p>
              <button
                type="button"
                onClick={() => setPreviewKey((value) => value + 1)}
                className="shrink-0 rounded-md border border-danger/30 px-2.5 py-1 text-xs font-semibold hover:bg-surface"
              >
                Retry
              </button>
            </div>
          ) : preview ? (
            <div className="space-y-2 text-sm text-fg">
              {countChanged && (
                <p role="status" className="rounded-md border border-amber/40 bg-amber/10 px-3 py-2">
                  The numbers changed while you were reviewing. Check the updated counts and confirm again.
                </p>
              )}
              <p>{previewSentence(isApprove, preview)}</p>
              {preview.skipped_not_pending > 0 && (
                <p className="text-ink-soft">
                  {plural(preview.skipped_not_pending, "chat is", "chats are")} no longer pending and will be skipped.
                </p>
              )}
              {preview.over_cap && (
                <p role="alert" className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-danger">
                  <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                  Too many to process at once. Narrow the filter (max {preview.cap.toLocaleString()}).
                </p>
              )}
              {!preview.over_cap && preview.actionable === 0 && (
                <p className="text-ink-soft">None of the selected chats can be {isApprove ? "approved" : "rejected"}.</p>
              )}
            </div>
          ) : null}

          {isApprove ? (
            <>
              {!connection.is_configured && (
                <p role="status" className="rounded-md border border-amber/40 bg-amber/10 px-3 py-2 text-sm text-fg">
                  No default owner is set. Choose an owner below, or set one in{" "}
                  <Link href="/dashboard/whatsapp/settings" className="font-medium text-slate hover:underline">
                    WhatsApp settings
                  </Link>
                  .
                </p>
              )}

              <div>
                <span className="mb-1.5 block text-sm font-medium text-fg">Owner</span>
                <OwnerPicker
                  owners={owners}
                  value={ownerId}
                  label={ownerLabel}
                  placeholder="Use default assignment"
                  onChange={(id, label) => {
                    setOwnerId(id);
                    setOwnerLabel(label);
                  }}
                />
                {ownerId ? (
                  <button
                    type="button"
                    onClick={() => {
                      setOwnerId("");
                      setOwnerLabel("");
                    }}
                    className="mt-1 text-xs font-medium text-slate hover:underline"
                  >
                    Use default assignment
                  </button>
                ) : (
                  <p className="mt-1 text-xs text-ink-soft">The company&apos;s single owner or rotation is used.</p>
                )}
                {ownersError && <p className="mt-1 text-xs text-danger">{ownersError}</p>}
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <span className="mb-1.5 block text-sm font-medium text-fg">Lead status</span>
                  <Select
                    value={leadStatus}
                    options={statusOptions}
                    onChange={setLeadStatus}
                    placeholder="Select a status"
                    ariaLabel="Lead status"
                    disabled={isSaving}
                  />
                </div>
                <div>
                  <span className="mb-1.5 block text-sm font-medium text-fg">Lead source</span>
                  <Select
                    value={leadSource}
                    options={sourceOptions}
                    onChange={setLeadSource}
                    placeholder="Select a source"
                    ariaLabel="Lead source"
                    disabled={isSaving}
                  />
                </div>
              </div>
            </>
          ) : (
            <>
              <div>
                <span className="mb-1.5 block text-sm font-medium text-fg">Reason</span>
                <Select
                  value={reason}
                  options={REASON_OPTIONS}
                  onChange={(value) => setReason(value as RejectReason)}
                  placeholder="Select a reason"
                  ariaLabel="Reject reason"
                  disabled={isSaving}
                />
              </div>
              <div>
                <label htmlFor="wa-bulk-note" className="mb-1.5 block text-sm font-medium text-fg">
                  Note{reason === "OTHER" ? "" : " (optional)"}
                </label>
                <textarea
                  id="wa-bulk-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={NOTE_MAX_LENGTH}
                  rows={3}
                  disabled={isSaving}
                  className={`${inputClass} resize-none`}
                />
                {reason === "OTHER" && <p className="mt-1 text-xs text-ink-soft">A note is required for &quot;Other&quot;.</p>}
              </div>
            </>
          )}

          {submitError && (
            <p role="alert" className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
              {submitError}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            onClick={handleClose}
            disabled={isSaving}
            className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={!canConfirm}
            className={`flex items-center gap-2 rounded-md px-4 py-2 text-sm font-semibold text-white transition active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60 ${
              isApprove ? "bg-ink hover:bg-ink-2" : "bg-danger hover:opacity-90"
            }`}
          >
            {isSaving && <Spinner size="sm" className="border-white/30 border-t-white" />}
            {confirmLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

/** "Approve 120: 112 become leads, 5 possible duplicates are skipped, 3 clients are skipped" */
function previewSentence(isApprove: boolean, preview: BulkPreview): string {
  const head = `${isApprove ? "Approve" : "Reject"} ${preview.total_matched.toLocaleString()}`;
  if (!isApprove) {
    return `${head}: ${plural(preview.actionable, "chat is", "chats are")} rejected.`;
  }
  const dupes = preview.possible_duplicates_skipped;
  const clients = preview.skipped_clients;
  return (
    `${head}: ${plural(preview.will_create, "becomes a lead", "become leads")}, ` +
    `${plural(dupes, "possible duplicate is", "possible duplicates are")} skipped, ` +
    `${plural(clients, "client is", "clients are")} skipped.`
  );
}

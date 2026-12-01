"use client";

import { useState, type FormEvent } from "react";
import Modal from "@/shared/components/Modal";
import Select, { type SelectOption } from "@/shared/components/Select";
import Spinner from "@/shared/components/Spinner";
import { extractApiError } from "@/shared/utils/apiError";
import { WhatsAppService } from "@/features/whatsapp/services/WhatsAppService";
import type { InboxRow, RejectReason } from "@/features/whatsapp/types/whatsapp.types";

export const REJECT_REASON_LABEL: Record<RejectReason, string> = {
  JOB_APPLICANT: "Job applicant",
  SPAM: "Spam",
  NOT_INTERESTED: "Not interested",
  OTHER: "Other",
};

const REASON_OPTIONS: SelectOption[] = (Object.keys(REJECT_REASON_LABEL) as RejectReason[]).map((value) => ({
  value,
  label: REJECT_REASON_LABEL[value],
}));

const NOTE_MAX_LENGTH = 500;

interface RejectChatModalProps {
  chat: InboxRow;
  onClose: () => void;
  onRejected: () => void;
}

/** Reject a pending chat with a reason; a note is required for "Other". */
export default function RejectChatModal({ chat, onClose, onRejected }: RejectChatModalProps) {
  const [reason, setReason] = useState<RejectReason | "">("");
  const [note, setNote] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    if (!reason) {
      setError("Choose a reason.");
      return;
    }
    const trimmed = note.trim();
    if (reason === "OTHER" && !trimmed) {
      setError("Add a note explaining the reason.");
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      await WhatsAppService.rejectChat(chat.id, trimmed ? { reason, note: trimmed } : { reason });
      onRejected();
    } catch (err) {
      setError(extractApiError(err, "Couldn't reject this chat. Try again."));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal isOpen onClose={() => (isSaving ? undefined : onClose())} maxWidthClass="max-w-md" ariaLabelledBy="wa-reject-title">
      <form onSubmit={(event) => void handleSubmit(event)} noValidate className="flex min-h-0 flex-col">
        <div className="border-b border-line px-5 py-4 pr-12">
          <h2 id="wa-reject-title" className="font-serif text-lg text-fg">
            Reject chat
          </h2>
          <p className="text-sm text-ink-soft">{chat.phone} will not become a lead. You can restore it later.</p>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <p className="mb-1 text-xs font-medium text-ink-soft">First message</p>
            <p className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-line bg-paper/60 px-3 py-2 text-sm text-fg">
              {chat.first_message || "—"}
            </p>
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-medium text-fg">Reason</span>
            <Select
              value={reason}
              options={REASON_OPTIONS}
              onChange={(value) => {
                setReason(value as RejectReason);
                if (error) setError(null);
              }}
              placeholder="Select a reason"
              ariaLabel="Reject reason"
              disabled={isSaving}
            />
          </div>

          <div>
            <label htmlFor="wa-reject-note" className="mb-1.5 block text-sm font-medium text-fg">
              Note{reason === "OTHER" ? "" : " (optional)"}
            </label>
            <textarea
              id="wa-reject-note"
              value={note}
              onChange={(event) => {
                setNote(event.target.value);
                if (error) setError(null);
              }}
              maxLength={NOTE_MAX_LENGTH}
              rows={3}
              disabled={isSaving}
              className="w-full resize-none rounded-lg border border-line bg-surface px-3.5 py-2.5 text-base text-fg shadow-sm outline-none transition focus:border-slate focus:ring-4 focus:ring-slate/15 disabled:opacity-60 sm:text-sm"
            />
            {reason === "OTHER" && <p className="mt-1 text-xs text-ink-soft">A note is required for &quot;Other&quot;.</p>}
          </div>

          {error && (
            <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="flex items-center gap-2 rounded-md bg-danger px-4 py-2 text-sm font-semibold text-white transition hover:opacity-90 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving && <Spinner size="sm" className="border-white/30 border-t-white" />}
            Reject
          </button>
        </div>
      </form>
    </Modal>
  );
}

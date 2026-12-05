"use client";

import { useState, type FormEvent } from "react";
import { ShieldCheck } from "lucide-react";
import Modal from "@/shared/components/Modal";
import Spinner from "@/shared/components/Spinner";
import { ModalFormHeader, inputClass, secondaryButtonClass } from "@/shared/components/FormLayout";
import { extractApiError } from "@/shared/utils/apiError";

export const VERIFICATION_NOTE_MAX_LENGTH = 1000;

interface VerifyTasksDialogProps {
  /** Number of tasks being verified (1 = single task). */
  count: number;
  /** Subject shown for a single task. */
  subject?: string;
  onClose: () => void;
  /** Runs the verification. Throw to keep the dialog open and show the error. */
  onConfirm: (note: string) => Promise<void>;
}

/**
 * Admin dialog to verify one task or a selection. Rendered only while a
 * verification is being asked for, so its state starts fresh every time.
 */
export default function VerifyTasksDialog({ count, subject, onClose, onConfirm }: VerifyTasksDialogProps) {
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const single = count === 1;
  const title = single ? "Verify task" : `Verify ${count} tasks`;

  function close() {
    if (!submitting) onClose();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(note);
    } catch (err) {
      setError(extractApiError(err, "Couldn't verify. Try again."));
      setSubmitting(false);
    }
  }

  return (
    <Modal isOpen onClose={close} maxWidthClass="max-w-md" ariaLabelledBy="verify-tasks-title">
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <ModalFormHeader
          id="verify-tasks-title"
          title={title}
          subtitle={single && subject ? subject : "Close finished work."}
          icon={<ShieldCheck size={19} />}
          tone="slate"
        />
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <p className="text-sm text-ink-soft">Verified tasks are closed and locked. You can reopen them later.</p>
          {error && (
            <p role="alert" className="mt-3 animate-shake rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-3 text-sm text-danger">
              {error}
            </p>
          )}
          <label htmlFor="verify-note" className="mb-1.5 mt-4 block text-[13px] font-semibold tracking-wide text-fg">
            Note <span className="font-normal text-ink-soft">(optional)</span>
          </label>
          <textarea
            id="verify-note"
            autoFocus
            value={note}
            maxLength={VERIFICATION_NOTE_MAX_LENGTH}
            onChange={(event) => setNote(event.target.value)}
            disabled={submitting}
            placeholder="Anything worth recording about this check"
            className={`${inputClass} min-h-[88px] resize-y`}
          />
          <p className="mt-1 text-right text-xs text-ink-soft" aria-live="off">
            {note.length}/{VERIFICATION_NOTE_MAX_LENGTH}
          </p>
        </div>
        <div className="flex shrink-0 justify-end gap-3 border-t border-line px-5 py-3">
          <button type="button" onClick={close} disabled={submitting} className={secondaryButtonClass}>
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="inline-flex items-center gap-2 rounded-lg bg-ink px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-ink-2 active:scale-[0.98] disabled:opacity-60"
          >
            {submitting ? <Spinner size="sm" className="border-white/30 border-t-white" /> : <ShieldCheck size={15} aria-hidden="true" />}
            {submitting ? "Verifying…" : "Verify"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

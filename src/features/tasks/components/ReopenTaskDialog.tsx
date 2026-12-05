"use client";

import { useState, type FormEvent } from "react";
import { RotateCcw } from "lucide-react";
import Modal from "@/shared/components/Modal";
import Select from "@/shared/components/Select";
import Spinner from "@/shared/components/Spinner";
import { ModalFormHeader, secondaryButtonClass } from "@/shared/components/FormLayout";
import { extractApiError } from "@/shared/utils/apiError";
import { OPEN_TASK_STATUSES, type OpenTaskStatus } from "@/features/tasks/types/task.types";

interface ReopenTaskDialogProps {
  subject: string;
  onClose: () => void;
  /** Runs the reopen. Throw to keep the dialog open and show the error. */
  onConfirm: (status: OpenTaskStatus) => Promise<void>;
}

/** Small admin dialog: pick the open status a verified task goes back to (default "In Progress"). */
export default function ReopenTaskDialog({ subject, onClose, onConfirm }: ReopenTaskDialogProps) {
  const [status, setStatus] = useState<OpenTaskStatus>("In Progress");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function close() {
    if (!submitting) onClose();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      await onConfirm(status);
    } catch (err) {
      setError(extractApiError(err, "Couldn't reopen this task. Try again."));
      setSubmitting(false);
    }
  }

  return (
    <Modal isOpen onClose={close} maxWidthClass="max-w-md" ariaLabelledBy="reopen-task-title">
      <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
        <ModalFormHeader
          id="reopen-task-title"
          title="Reopen task"
          subtitle={subject}
          icon={<RotateCcw size={19} />}
          tone="slate"
        />
        <div className="min-h-0 flex-1 px-5 py-4">
          <p className="text-sm text-ink-soft">The task is unlocked and moves back to the Open tab.</p>
          {error && (
            <p role="alert" className="mt-3 animate-shake rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-3 text-sm text-danger">
              {error}
            </p>
          )}
          <p className="mb-1.5 mt-4 text-[13px] font-semibold tracking-wide text-fg">Move to status</p>
          <Select
            value={status}
            onChange={(next) => setStatus(next as OpenTaskStatus)}
            ariaLabel="Status after reopening"
            disabled={submitting}
            options={OPEN_TASK_STATUSES.map((value) => ({ value, label: value }))}
          />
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
            {submitting ? <Spinner size="sm" className="border-white/30 border-t-white" /> : <RotateCcw size={15} aria-hidden="true" />}
            {submitting ? "Reopening…" : "Reopen"}
          </button>
        </div>
      </form>
    </Modal>
  );
}

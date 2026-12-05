"use client";

import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent, type ReactNode } from "react";
import { AlertCircle, ArrowRight, CalendarClock, Check, Info, RefreshCcw } from "lucide-react";
import Modal from "@/shared/components/Modal";
import Spinner from "@/shared/components/Spinner";
import { DateTimeInput } from "@/shared/components/DateInput";
import { ModalFormHeader, inputClass, primaryButtonClass, secondaryButtonClass } from "@/shared/components/FormLayout";
import { useNow } from "@/shared/hooks/useNow";
import { isoToLocalInputValue } from "@/shared/utils/dateTime";
import { getOptionColorStyle } from "@/shared/utils/optionColors";
import { useLeadPicklists } from "@/features/picklists/hooks/useLeadPicklists";
import { effectiveOptionColor, leadStatusRequiresDueDate } from "@/features/picklists/utils/optionHelpers";
import type { LeadStatusChange } from "@/features/leads/hooks/useLeadStatusChange";
import {
  FOLLOW_UP_PRESETS,
  STATUS_NOTE_MAX_LENGTH,
  describeFollowUp,
  isPastValue,
  isTerminalStatus,
  presetValue,
  type FollowUpChoice,
  type FollowUpPresetId,
} from "@/features/leads/utils/followUpPresets";
import "@/features/leads/styles/status-change.css";

const TITLE_ID = "lead-status-change-title";
/** The counter turns red once this many characters are used. */
const NOTE_WARN_AT = Math.floor(STATUS_NOTE_MAX_LENGTH * 0.9);

const NOTE_PLACEHOLDERS: Record<string, string> = {
  contacted: "What did you talk about? What should happen next?",
  "attempted to contact": "How did you try to reach them? When will you try again?",
  "contact in future": "Why later? What should you bring up when you call?",
  "not contacted": "Why hasn't this lead been contacted yet? Who will reach out?",
  "pre-qualified": "What made this lead a fit? What is the next step?",
  closed: "How did this end? Anything worth remembering?",
  "junk lead": "Why is this lead junk?",
  "lost lead": "Why was this lead lost? Anything to learn from it?",
  "not qualified": "Why isn't this lead a fit?",
};
const DEFAULT_NOTE_PLACEHOLDER = "What happened? What should the next step be?";

function notePlaceholder(status: string): string {
  return NOTE_PLACEHOLDERS[status.trim().toLowerCase()] ?? DEFAULT_NOTE_PLACEHOLDER;
}

function StatusPill({ status, colors }: { status: string; colors: Record<string, string> }) {
  const style = getOptionColorStyle(effectiveOptionColor("lead_status", status, colors[status]));
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-semibold ${
        style?.pill ?? "bg-slate-light text-slate"
      }`}
    >
      <span aria-hidden="true" className={`h-2 w-2 shrink-0 rounded-full ${style?.dot ?? "bg-slate"}`} />
      <span className="truncate">{status}</span>
    </span>
  );
}

interface ChipProps {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}

function Chip({ active, onClick, children }: ChipProps) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm font-medium outline-none transition-[background-color,border-color,color,box-shadow,transform] duration-200 focus-visible:ring-2 focus-visible:ring-slate/50 active:scale-95 max-sm:min-h-11 ${
        active
          ? "border-ink bg-ink text-white shadow-sm dark:border-slate dark:bg-slate"
          : "border-line bg-surface text-fg hover:border-slate/50 hover:bg-paper"
      }`}
    >
      {active && <Check size={13} strokeWidth={2.75} aria-hidden="true" className="animate-pop-in" />}
      {children}
    </button>
  );
}

interface StatusChangeFormProps {
  target: NonNullable<LeadStatusChange["target"]>;
  isSaving: boolean;
  onSubmit: LeadStatusChange["submit"];
  onCancel: () => void;
}

function StatusChangeForm({ target, isSaving, onSubmit, onCancel }: StatusChangeFormProps) {
  const { lead, status, mode } = target;
  const isEdit = mode === "edit";
  const initialDue = isEdit ? isoToLocalInputValue(lead.status_follow_up_due_at) : "";

  const [note, setNote] = useState(isEdit ? (lead.status_follow_up_note ?? "") : "");
  const [due, setDue] = useState(initialDue);
  const [choice, setChoice] = useState<FollowUpChoice>(initialDue ? "custom" : null);
  const [serverError, setServerError] = useState<string | null>(null);
  const [errorTick, setErrorTick] = useState(0);
  const [pastTick, setPastTick] = useState(0);
  // Counts save attempts made without the required date, so the message can shake again.
  const [missingTick, setMissingTick] = useState(0);

  const noteRef = useRef<HTMLTextAreaElement>(null);
  const dueRef = useRef<HTMLDivElement>(null);
  const { colors, requiresDueDate } = useLeadPicklists();
  const statusColors = colors.lead_status ?? {};
  // The company decides, per status, whether a next follow-up date is a must.
  const dueRequired = leadStatusRequiresDueDate(requiresDueDate, status);
  const now = new Date(useNow() || Date.now());

  const noteId = useId();
  const hintId = useId();
  const counterId = useId();
  const dueLabelId = useId();
  const previewId = useId();
  const errorId = useId();

  // Focus the note field once the dialog has settled. Done on the next frame so
  // a control that is closing (e.g. an inline editor) can't steal focus back.
  useEffect(() => {
    const frame = window.requestAnimationFrame(() => noteRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const dueChanged = due !== initialDue;
  const description = due ? describeFollowUp(due, now) : null;
  const isPastError = dueChanged && isPastValue(due, now);
  const dueReady = Boolean(due) && !isPastError;
  const nearLimit = note.length >= NOTE_WARN_AT;
  const hasExistingFollowUp = Boolean(lead.status_follow_up_note || lead.status_follow_up_due_at);

  function handleNoteChange(value: string) {
    setNote(value);
    setServerError(null);
  }

  function handleDueChange(next: string) {
    if (next === due) return;
    setDue(next);
    setChoice(next ? "custom" : null);
    setServerError(null);
  }

  function pickPreset(id: FollowUpPresetId) {
    setServerError(null);
    if (choice === id) {
      setDue("");
      setChoice(null);
      return;
    }
    setDue(presetValue(id, new Date()));
    setChoice(id);
  }

  function pickCustom() {
    setChoice("custom");
    dueRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSaving) return;

    if (dueRequired && !due) {
      setMissingTick((tick) => tick + 1);
      dueRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      return;
    }

    if (dueChanged && isPastValue(due, new Date())) {
      setPastTick((tick) => tick + 1);
      dueRef.current?.querySelector<HTMLInputElement>("input")?.focus();
      return;
    }

    setServerError(null);
    const message = await onSubmit({ note, dueLocal: due });
    if (message) {
      setServerError(message);
      setErrorTick((tick) => tick + 1);
    }
  }

  function handleKeyDown(event: KeyboardEvent<HTMLFormElement>) {
    if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey)) return;
    event.preventDefault();
    const form = event.currentTarget;
    // After the field that handled this key has committed its value.
    queueMicrotask(() => form.requestSubmit());
  }

  const noteDescribedBy = `${hintId} ${counterId}${serverError ? ` ${errorId}` : ""}`;

  return (
    <form onSubmit={handleSubmit} onKeyDown={handleKeyDown} aria-busy={isSaving} className="flex min-h-0 flex-1 flex-col">
      <ModalFormHeader
        id={TITLE_ID}
        title="Update lead status"
        subtitle={lead.name || lead.email || "Lead"}
        icon={<RefreshCcw size={18} />}
      />

      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-4">
        <div>
          <div className="flex flex-wrap items-center gap-2 rounded-lg border border-line bg-paper/60 px-3 py-2.5">
            {isEdit ? (
              <>
                <StatusPill status={status || "None"} colors={statusColors} />
                <span className="text-xs text-ink-soft">Status stays the same</span>
              </>
            ) : (
              <>
                <StatusPill status={lead.lead_status || "None"} colors={statusColors} />
                <span className="sr-only">changes to</span>
                <ArrowRight size={16} aria-hidden="true" className="lp-status-arrow shrink-0 text-ink-soft" />
                <StatusPill status={status} colors={statusColors} />
              </>
            )}
          </div>
          {!isEdit && hasExistingFollowUp && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-soft">
              <Info size={13} aria-hidden="true" className="mt-px shrink-0" />
              Saving replaces the current follow-up. Each status keeps its own note and date.
            </p>
          )}
          {isTerminalStatus(status) && !dueRequired && (
            <p className="mt-2 flex items-start gap-1.5 text-xs text-ink-soft">
              <Info size={13} aria-hidden="true" className="mt-px shrink-0" />
              Follow-up alerts usually stop for this status. You can still add a note or a date.
            </p>
          )}
        </div>

        {serverError && (
          <p
            key={errorTick}
            id={errorId}
            role="alert"
            className="flex animate-shake items-start gap-2 rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-3 text-sm text-danger"
          >
            <AlertCircle size={16} aria-hidden="true" className="mt-0.5 shrink-0" />
            {serverError}
          </p>
        )}

        <div>
          <div className="mb-1.5 flex flex-wrap items-baseline justify-between gap-x-3">
            <label htmlFor={noteId} className="text-sm font-medium text-fg">
              Note
            </label>
            <span id={hintId} className="text-xs text-ink-soft">
              Optional. Saved with this status on the timeline.
            </span>
          </div>
          <textarea
            ref={noteRef}
            id={noteId}
            rows={3}
            maxLength={STATUS_NOTE_MAX_LENGTH}
            value={note}
            onChange={(event) => handleNoteChange(event.target.value)}
            placeholder={notePlaceholder(status)}
            aria-describedby={noteDescribedBy}
            aria-invalid={serverError ? true : undefined}
            className={`${inputClass} max-h-48 min-h-[5.5rem] resize-y`}
          />
          <p
            id={counterId}
            className={`mt-1 text-right text-xs tabular-nums transition-colors ${
              nearLimit ? "font-semibold text-danger" : "text-ink-soft"
            }`}
          >
            {note.length} / {STATUS_NOTE_MAX_LENGTH}
          </p>
          {note.length >= STATUS_NOTE_MAX_LENGTH && (
            <span role="status" className="sr-only">
              Character limit reached
            </span>
          )}
        </div>

        <div
          role="group"
          aria-labelledby={dueLabelId}
          aria-describedby={previewId}
          className={`-mx-3 rounded-xl border p-3 transition-colors duration-300 ${
            !dueRequired
              ? "border-transparent"
              : dueReady
                ? "border-success/30 bg-success-soft/40"
                : missingTick > 0
                  ? "border-danger/40 bg-danger-soft/50"
                  : "border-amber/40 bg-amber/5"
          }`}
        >
          <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
            <span id={dueLabelId} className="text-sm font-medium text-fg">
              Next follow-up
              {dueRequired && (
                <span aria-hidden="true" className="text-danger">
                  {" "}
                  *
                </span>
              )}
            </span>
            {!dueRequired ? (
              <span className="text-xs text-ink-soft">Optional</span>
            ) : dueReady ? (
              <span
                key="ready"
                className="inline-flex animate-pop-in items-center gap-1 rounded-full bg-success-soft px-2.5 py-0.5 text-xs font-semibold text-success"
              >
                <Check size={12} strokeWidth={2.75} aria-hidden="true" />
                Date set
              </span>
            ) : (
              <span
                key="needed"
                className="inline-flex items-center gap-1 rounded-full bg-amber/15 px-2.5 py-0.5 text-xs font-semibold text-amber-dark"
              >
                <CalendarClock size={12} aria-hidden="true" />
                Required
              </span>
            )}
          </div>

          <div role="group" aria-label="Quick follow-up dates" className="mb-2.5 flex flex-wrap gap-2">
            {FOLLOW_UP_PRESETS.map((preset) => (
              <Chip key={preset.id} active={choice === preset.id} onClick={() => pickPreset(preset.id)}>
                {preset.label}
              </Chip>
            ))}
            <Chip active={choice === "custom"} onClick={pickCustom}>
              Custom
            </Chip>
          </div>

          <div ref={dueRef}>
            <DateTimeInput value={due} onChange={handleDueChange} ariaLabel="Next follow-up" />
          </div>

          <div id={previewId} aria-live="polite" aria-atomic="true" className="mt-2 min-h-5 text-sm">
            {!due ? (
              dueRequired ? (
                missingTick > 0 ? (
                  <p
                    key={`missing-${missingTick}`}
                    role="alert"
                    className="flex animate-shake items-start gap-1.5 text-danger"
                  >
                    <AlertCircle size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
                    <span>
                      A follow-up date is required for <span className="font-semibold">{status}</span>. Pick a quick
                      date or set your own.
                    </span>
                  </p>
                ) : (
                  <p key="needed" className="flex animate-fade-in-up items-start gap-1.5 text-ink-soft">
                    <CalendarClock size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
                    Choose when this lead should be followed up next.
                  </p>
                )
              ) : (
                <p key="none" className="animate-fade-in-up text-ink-soft">
                  No date set. The default follow-up rule applies.
                </p>
              )
            ) : isPastError ? (
              <p
                key={`past-${pastTick}`}
                role="alert"
                className={`flex items-start gap-1.5 text-danger ${pastTick > 0 ? "animate-shake" : "animate-fade-in-up"}`}
              >
                <AlertCircle size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
                That date and time has already passed. Choose a later one.
              </p>
            ) : (
              description && (
                <p key={due} className="flex animate-fade-in-up items-start gap-1.5 text-ink-soft">
                  <CalendarClock size={15} aria-hidden="true" className="mt-0.5 shrink-0" />
                  <span>
                    {description.isPast ? "Overdue alert fired " : "Overdue alert fires "}
                    <span className="font-medium text-fg">{description.when}</span> ({description.relative})
                  </span>
                </p>
              )
            )}
          </div>
        </div>
      </div>

      <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-line px-5 py-3 sm:flex-row sm:justify-end sm:gap-3">
        <button type="button" onClick={onCancel} disabled={isSaving} className={`${secondaryButtonClass} max-sm:w-full`}>
          Cancel
        </button>
        <button type="submit" disabled={isSaving} className={`${primaryButtonClass} max-sm:w-full sm:min-w-32`}>
          {isSaving && <Spinner size="sm" className="border-white/30 border-t-white" />}
          {isSaving ? "Saving…" : "Save status"}
        </button>
      </div>
    </form>
  );
}

/**
 * Dialog shown whenever a lead's status changes (or its follow-up is edited):
 * an optional note and an optional next due date. Driven entirely by the
 * object `useLeadStatusChange` returns, so the list and the detail page share
 * it. The form is mounted only while open, so it starts fresh every time.
 */
export default function LeadStatusChangeModal({ statusChange }: { statusChange: LeadStatusChange }) {
  const { target, isSaving, submit, close } = statusChange;
  return (
    <Modal isOpen={target !== null} onClose={close} maxWidthClass="max-w-lg" ariaLabelledBy={TITLE_ID}>
      {target && <StatusChangeForm target={target} isSaving={isSaving} onSubmit={submit} onCancel={close} />}
    </Modal>
  );
}

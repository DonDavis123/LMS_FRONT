"use client";

import FormWarning from "@/shared/components/FormWarning";
import { useNoChangeGuard } from "@/shared/hooks/useNoChangeGuard";
import { useEffect, useState, type FormEvent } from "react";
import { userService } from "@/features/users/services/userService";
import type { LeadOwnerOption } from "@/features/auth/types/auth.types";
import { authService } from "@/features/auth/services/authService";
import { isRelationshipManager } from "@/features/auth/types/auth.types";
import OwnerPicker from "@/shared/components/OwnerPicker";
import { emptyRelatedTo, type RelatedToValue } from "@/shared/components/RelatedToPicker";
import ActivityRelatedPicker from "@/shared/components/ActivityRelatedPicker";
import Spinner from "@/shared/components/Spinner";
import { ListChecks, ShieldCheck } from "lucide-react";
import { inputClass, Field, ModalFormHeader } from "@/shared/components/FormLayout";
import DateInput from "@/shared/components/DateInput";
import Time12hPicker from "@/shared/components/Time12hPicker";
import ModernStatusSelect from "@/shared/components/ModernStatusSelect";
import { extractApiError } from "@/shared/utils/apiError";
import { isoToLocalParts, isSameMinute, localPartsToIso } from "@/shared/utils/dateTime";
import {
  TASK_PRIORITIES,
  TASK_STATUSES,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_STATUS,
  type Task,
  type TaskPriority,
  type TaskStatus,
  type CreateTaskPayload,
} from "@/features/tasks/types/task.types";
import Select from "@/shared/components/Select";
import { useFormError } from "@/shared/hooks/useFormError";

interface TaskFormProps {
  mode: "create" | "edit";
  initialTask?: Task;
  onSubmit: (payload: CreateTaskPayload) => Promise<void>;
  onCancel: () => void;
  initialRelated?: RelatedToValue;
  /** Pre-fills the due date (YYYY-MM-DD), e.g. when adding from the calendar. */
  initialDueDate?: string;
  /** Create mode: pre-fills the subject, e.g. from an AI summary action item. */
  initialSubject?: string;
  /** Create mode: pre-fills the description. */
  initialDescription?: string;
}

interface FormState {
  subject: string;
  owner_id: string;
  ownerLabel: string;
  assigned_to_id: string;
  assignedToLabel: string;
  due_date: string;
  priority: TaskPriority;
  status: TaskStatus;
  reminder_date: string;
  reminder_time: string;
  description: string;
  related: RelatedToValue;
}

function emptyForm(): FormState {
  return {
    subject: "",
    owner_id: "",
    ownerLabel: "",
    assigned_to_id: "",
    assignedToLabel: "",
    due_date: "",
    priority: DEFAULT_TASK_PRIORITY,
    status: DEFAULT_TASK_STATUS,
    reminder_date: "",
    reminder_time: "",
    description: "",
    related: emptyRelatedTo(),
  };
}

function formFromTask(task: Task): FormState {
  // Convert the API instant to the user's *local* date/time. Slicing the ISO
  // string would read UTC digits as local time and shift the reminder on
  // every edit.
  const reminder = isoToLocalParts(task.reminder_at);
  const related: RelatedToValue = {
    personType: task.lead_id ? "lead" : task.contact_id ? "contact" : "",
    personId: task.lead_id ?? task.contact_id ?? "",
    personLabel: task.lead_name ?? task.contact_name ?? "",
    accountId: task.account_id ?? "",
    accountLabel: task.account_name ?? "",
  };

  return {
    subject: task.subject ?? "",
    owner_id: task.owner_id ?? "",
    ownerLabel: task.owner_name ?? "",
    assigned_to_id: task.assigned_to_id ?? "",
    assignedToLabel: task.assigned_to_name ?? "",
    due_date: task.due_date ?? "",
    priority: task.priority ?? DEFAULT_TASK_PRIORITY,
    status: task.status ?? DEFAULT_TASK_STATUS,
    reminder_date: reminder?.date ?? "",
    reminder_time: reminder?.time ?? "",
    description: task.description ?? "",
    related,
  };
}

export default function TaskForm({
  mode,
  initialTask,
  onSubmit,
  onCancel,
  initialRelated,
  initialDueDate,
  initialSubject,
  initialDescription,
}: TaskFormProps) {
  const [form, setForm] = useState<FormState>(() =>
    initialTask
      ? formFromTask(initialTask)
      : {
          ...emptyForm(),
          due_date: initialDueDate ?? "",
          subject: initialSubject ?? "",
          description: initialDescription ?? "",
          related: initialRelated ?? emptyRelatedTo(),
        }
  );
  const { warning, isUnchanged } = useNoChangeGuard(form, mode === "edit");
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<LeadOwnerOption[]>([]);
  // A Relationship Manager owns their own tasks and cannot reassign or assign them.
  const [restricted] = useState(() => isRelationshipManager(authService.getSessionUser()));
  const [error, setError, errorRef] = useFormError();
  const [isSubmitting, setIsSubmitting] = useState(false);
  // A verified task is closed and locked; the server would reject any edit anyway.
  const locked = mode === "edit" && initialTask?.verification_status === "Verified";

  useEffect(() => {
    userService
      .getLeadOwners()
      .then(setOwners)
      .catch(() => setOwners([]));

    const currentUserId = authService.getSessionUser()?.id;
    if (!restricted) {
      userService
        .getAssignableUsers({ excludeSelf: true })
        // Also filtered here so the logged-in user is never offered, whatever
        // the API returns.
        .then((users) => setAssignableUsers(users.filter((user) => user.id !== currentUserId)))
        .catch(() => setAssignableUsers([]));
    }

    if (mode === "create") {
      const current = authService.getSessionUser();
      if (current) {
        update("owner_id", current.id);
        update("ownerLabel", current.name);
      }
    }
  }, [mode, restricted]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (locked) return;
    if (isUnchanged()) return;
    if (!form.subject.trim()) {
      setError("Subject is required.");
      return;
    }
    if (!form.owner_id) {
      setError("An owner is required.");
      return;
    }

    // Reminder: a date without a time used to be silently dropped (saved as
    // "no reminder"), so require both or neither.
    let reminderAt: string | null = null;
    if (form.reminder_date) {
      if (!form.reminder_time) {
        setError("Select a reminder time, or clear the reminder date.");
        return;
      }
      const iso = localPartsToIso(form.reminder_date, form.reminder_time);
      if (!iso) {
        setError("The reminder date or time is invalid.");
        return;
      }
      if (initialTask?.reminder_at && isSameMinute(initialTask.reminder_at, iso)) {
        // Unchanged: send the original value back untouched so the backend
        // doesn't treat an unrelated edit as a new reminder.
        reminderAt = initialTask.reminder_at;
      } else if (new Date(iso).getTime() <= Date.now()) {
        setError("Reminder time must be in the future.");
        return;
      } else {
        reminderAt = iso;
      }
    }

    setError(null);
    setIsSubmitting(true);
    try {
      await onSubmit({
        subject: form.subject.trim(),
        owner_id: form.owner_id,
        assigned_to_id: form.assigned_to_id || null,
        due_date: form.due_date || null,
        priority: form.priority,
        status: form.status,
        reminder_at: reminderAt,
        description: form.description.trim() || null,
        lead_id: form.related.personType === "lead" ? form.related.personId || null : null,
        contact_id: form.related.personType === "contact" ? form.related.personId || null : null,
        account_id: null,
      });
    } catch (err) {
      setError(extractApiError(err, "Couldn't save this task. Check the fields and try again."));
      setIsSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex min-h-0 flex-1 flex-col">
      <ModalFormHeader
        title={mode === "create" ? "Create Task" : "Edit Task"}
        subtitle={mode === "create" ? "Add something to your to-do list." : "Update this task's details."}
        icon={<ListChecks size={19} />}
      />

      <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
        {locked && (
          <div role="status" className="mb-4 flex items-center gap-2 rounded-lg bg-success-soft px-3.5 py-2 text-sm font-medium text-success">
            <ShieldCheck size={16} aria-hidden="true" className="shrink-0" />
            This task is verified and locked.
          </div>
        )}
        {warning && <FormWarning message={warning} className="mb-4" />}
        {error && (
          <p ref={errorRef as React.RefObject<HTMLParagraphElement>} className="mb-4 animate-shake rounded-lg border border-danger/30 bg-danger-soft px-3.5 py-3 text-sm text-danger">
            {error}
          </p>
        )}

        <fieldset disabled={locked} className="m-0 min-w-0 border-0 p-0">
        <div className="grid grid-cols-1 gap-x-6 gap-y-4 sm:grid-cols-2">
          <Field label="Subject" required fullWidth>
            <input
              autoFocus={!locked}
              value={form.subject}
              onChange={(e) => update("subject", e.target.value)}
              className={inputClass}
              placeholder="Follow up on proposal with Acme Industries"
            />
          </Field>

          <Field label="Owner" required>
            <OwnerPicker
              owners={owners}
              value={form.owner_id}
              label={form.ownerLabel}
              disabled={restricted}
              onChange={(id, label) => {
                update("owner_id", id);
                update("ownerLabel", label);
              }}
            />
          </Field>

          {/* Relationship Managers cannot assign tasks: show an existing assignment read-only, otherwise hide the field. */}
          {(!restricted || form.assigned_to_id) && (
            <Field label="Assigned To">
              <OwnerPicker
                owners={assignableUsers}
                value={form.assigned_to_id}
                label={form.assignedToLabel}
                placeholder="Select user…"
                disabled={restricted}
                onChange={(id, label) => {
                  update("assigned_to_id", id);
                  update("assignedToLabel", label);
                }}
              />
              {form.assigned_to_id && !restricted && (
                <button
                  type="button"
                  onClick={() => {
                    update("assigned_to_id", "");
                    update("assignedToLabel", "");
                  }}
                  className="mt-1 text-xs text-ink-soft hover:text-fg"
                >
                  Clear assignment
                </button>
              )}
            </Field>
          )}

          <Field label="Due Date">
            <DateInput value={form.due_date} onChange={(value) => update("due_date", value)} ariaLabel="Task due date" />
          </Field>

          <Field label="Priority">
            <Select
              value={form.priority}
              onChange={(next) => update("priority", next as TaskPriority)}
              ariaLabel="Priority"
              options={TASK_PRIORITIES.map((p) => ({ value: p, label: p }))}
            />
          </Field>

          <Field label="Status">
            <ModernStatusSelect
              value={form.status}
              onChange={(value) => update("status", value as TaskStatus)}
              fullWidth
              options={TASK_STATUSES.map((status) => ({
                value: status,
                label: status,
                tone: status === "Completed" ? "success" : status === "In Progress" ? "info" : status === "Deferred" ? "warning" : status === "Waiting for Input" ? "danger" : "neutral",
                description: status === "Completed" ? "Task finished" : status === "In Progress" ? "Currently being worked on" : status === "Waiting for Input" ? "Blocked by a response" : status === "Deferred" ? "Moved to a later time" : "Not started yet",
              }))}
            />
          </Field>

          <Field label="Reminder At">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <DateInput
                value={form.reminder_date}
                onChange={(value) => {
                  update("reminder_date", value);
                  if (!value) update("reminder_time", "");
                }}
                ariaLabel="Reminder date"
              />
              {form.reminder_date ? (
                <Time12hPicker
                  value={form.reminder_time}
                  onChange={(value) => update("reminder_time", value)}
                />
              ) : (
                <span className="text-xs text-ink-soft">Select a reminder date first</span>
              )}
            </div>
          </Field>

          <div className="sm:col-span-2">
            <ActivityRelatedPicker
              value={form.related}
              includeAccount={false}
              pickerMenuClassName="w-[440px] max-w-[calc(100vw-2rem)]"
              onChange={(related) => update("related", { ...related, accountId: "", accountLabel: "" })}
            />
          </div>

          <Field label="Description" fullWidth>
            <textarea
              value={form.description}
              onChange={(e) => update("description", e.target.value)}
              className={`${inputClass} min-h-[88px] resize-y`}
            />
          </Field>
        </div>
        </fieldset>
      </div>

      <div className="flex shrink-0 justify-end gap-3 border-t border-line px-5 py-3">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-line shadow-sm px-4 py-2 text-sm font-medium text-fg hover:bg-paper"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={isSubmitting || locked}
          className="flex items-center gap-2 rounded-lg bg-ink shadow-sm px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-2 active:scale-[0.98] disabled:opacity-60"
        >
          {isSubmitting && <Spinner size="sm" className="border-white/30 border-t-white" />}
          {isSubmitting ? "Saving…" : "Save"}
        </button>
      </div>
    </form>
  );
}

"use client";

import { useEffect, useMemo, useState } from "react";
import { CheckCheck, CheckCircle2, ListTodo, Lock, ShieldCheck } from "lucide-react";

import RecordActionsMenu from "@/shared/components/RecordActionsMenu";
import BulkDeleteBar from "@/shared/components/BulkDeleteBar";
import SelectionIndicator from "@/shared/components/SelectionIndicator";
import {
  OPEN_TASK_STATUSES,
  TASK_PRIORITIES,
  TASK_STATUSES,
  TASK_VERIFICATION_STATUSES,
  type OpenTaskStatus,
  type Task,
} from "@/features/tasks/types/task.types";
import { TaskService } from "@/features/tasks/services/TaskService";
import { filtersSelectVerified, isTaskVerified } from "@/features/tasks/utils/taskView";
import TaskVerificationBadge from "@/features/tasks/components/TaskVerificationBadge";
import VerifyTasksDialog from "@/features/tasks/components/VerifyTasksDialog";
import ReopenTaskDialog from "@/features/tasks/components/ReopenTaskDialog";
import { userService } from "@/features/users/services/userService";
import SortableHeader from "@/shared/components/SortableHeader";
import SearchBox from "@/shared/components/SearchBox";
import type { SortState } from "@/shared/types/sort";
import FilterBar, { type FilterCondition, type FilterFieldConfig } from "@/shared/components/FilterBar";
import { isAdmin, type LeadOwnerOption } from "@/features/auth/types/auth.types";
import { authStorage } from "@/infrastructure/auth/tokenStorage";

import { confirmDelete } from "@/shared/utils/confirmDelete";
import { openRowOnClick, openRowOnKey, rowFocusClass } from "@/shared/utils/rowOpen";
import { notifyError } from "@/shared/utils/notify";
import { formatDateTime, formatRelativeTime } from "@/shared/utils/formatDate";
import { useSelectionKeyboard } from "@/shared/hooks/useSelectionKeyboard";
import ServerPagination from "@/shared/components/ServerPagination";
import ModernStatusSelect from "@/shared/components/ModernStatusSelect";
import type { PaginationMeta } from "@/shared/types/pagination";
import { CreateButtonLabel, createButtonClass } from "@/shared/components/FormLayout";

export type TaskListVariant = "open" | "completed";

interface TaskListProps {
  /** `open` lists unfinished tasks; `completed` lists finished ones awaiting (or past) verification. */
  variant: TaskListVariant;
  tasks: Task[];
  isLoading: boolean;
  error: string | null;
  onCreateClick: () => void;
  onEditClick: (task: Task) => void;
  onOpenClick: (task: Task) => void;
  /** Applied (already debounced) search text. */
  search: string;
  onSearchChange: (search: string) => void;
  filters: FilterCondition[];
  onFiltersChange: (filters: FilterCondition[]) => void;
  sort: SortState | null;
  onSortChange: (sort: SortState | null) => void;
  pageSize: number;
  pagination: PaginationMeta;
  onPageChange: (page: number) => void;
  onPageSizeChange: (pageSize: number) => void;
  onTaskDeleted: (id: string, message: string) => void;
  onTaskUpdated: (task: Task) => void;
  /** Completed tab, admins: tasks were verified (`message` is the toast text). */
  onTasksVerified?: (ids: string[], message: string) => void;
  /** Completed tab, admins: a verified task was reopened. */
  onTaskReopened?: (task: Task) => void;
}

function toChoices(values: readonly string[]) {
  return values.map((v) => ({ value: v, label: v }));
}

const PRIORITY_STYLES: Record<string, string> = {
  Highest: "bg-danger-soft text-danger",
  High: "bg-danger-soft text-danger",
  Normal: "bg-slate-light text-slate",
  Low: "bg-paper text-ink-soft",
  Lowest: "bg-paper text-ink-soft",
};

function dueDateWithDaysLeft(value: string | null): string {
  if (!value) return "—";
  const due = new Date(`${value}T00:00:00`);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diff = Math.ceil((due.getTime() - today.getTime()) / 86400000);
  const formatted = due.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  if (diff === 0) return `${formatted} (Today)`;
  if (diff > 0) return `${formatted} (${diff} day${diff === 1 ? "" : "s"} left)`;
  const overdue = Math.abs(diff);
  return `${formatted} (${overdue} day${overdue === 1 ? "" : "s"} overdue)`;
}

function formatDueDay(value: string): string {
  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** "On time" / "Completed N days late", comparing the due day with the local completion day. */
function completionTiming(task: Task): { label: string; late: boolean } | null {
  if (!task.due_date || !task.completed_at) return null;
  const completed = new Date(task.completed_at);
  if (Number.isNaN(completed.getTime())) return null;
  completed.setHours(0, 0, 0, 0);
  const due = new Date(`${task.due_date}T00:00:00`);
  const daysLate = Math.round((completed.getTime() - due.getTime()) / 86400000);
  if (daysLate <= 0) return { label: "On time", late: false };
  return { label: `Completed ${daysLate} day${daysLate === 1 ? "" : "s"} late`, late: true };
}

function statusTone(status: string) {
  return status === "Completed"
    ? "success"
    : status === "In Progress"
    ? "info"
    : status === "Deferred"
    ? "warning"
    : status === "Waiting for Input"
    ? "danger"
    : "neutral";
}

function statusDescription(status: string) {
  return status === "Completed"
    ? "Task finished"
    : status === "In Progress"
    ? "Currently being worked on"
    : status === "Waiting for Input"
    ? "Blocked by a response"
    : status === "Deferred"
    ? "Moved to a later time"
    : "Not started yet";
}

export default function TaskList({
  variant,
  tasks,
  isLoading,
  error,
  onCreateClick,
  onEditClick,
  onOpenClick,
  search,
  onSearchChange,
  filters,
  onFiltersChange,
  sort,
  onSortChange,
  pageSize,
  pagination,
  onPageChange,
  onPageSizeChange,
  onTaskDeleted,
  onTaskUpdated,
  onTasksVerified,
  onTaskReopened,
}: TaskListProps) {
  const isCompleted = variant === "completed";
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<LeadOwnerOption[]>([]);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [selectionMode, setSelectionMode] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [updatingStatusId, setUpdatingStatusId] = useState<string | null>(null);
  // Only admins verify, reopen and delete verified tasks (the server enforces the same rule).
  // Read once on mount so server and client markup match.
  const [isAdminUser, setIsAdminUser] = useState(false);
  // Tasks waiting in the verify dialog (single or bulk), and the task being reopened.
  const [verifyTargets, setVerifyTargets] = useState<{ ids: string[]; subject?: string; skippedLocked: number; bulk: boolean } | null>(null);
  const [reopenTarget, setReopenTarget] = useState<Task | null>(null);

  useEffect(() => {
    setIsAdminUser(isAdmin(authStorage.getUser()));
  }, []);

  useEffect(() => {
    userService.getLeadOwners().then(setOwners).catch(() => setOwners([]));
    userService.getAssignableUsers().then(setAssignableUsers).catch(() => setAssignableUsers([]));
  }, []);

  const fields = useMemo<FilterFieldConfig[]>(() => {
    const ownerChoices = owners.map((o) => ({ value: o.id, label: o.name }));
    const owner: FilterFieldConfig = { field: "owner", label: "Owner", type: "uuid", choices: ownerChoices };
    const assignedTo: FilterFieldConfig = {
      field: "assigned_to",
      label: "Assigned To",
      type: "uuid",
      choices: assignableUsers.map((o) => ({ value: o.id, label: o.name })),
    };
    const priority: FilterFieldConfig = { field: "priority", label: "Priority", type: "choice", choices: toChoices(TASK_PRIORITIES) };

    if (isCompleted) {
      return [
        { field: "verification", label: "Verification", type: "choice", choices: toChoices(TASK_VERIFICATION_STATUSES) },
        { field: "completed_at", label: "Completed On", type: "datetime" },
        { field: "completed_by", label: "Completed By", type: "uuid", choices: ownerChoices },
        { field: "verified_by", label: "Verified By", type: "uuid", choices: ownerChoices },
        owner,
        assignedTo,
        priority,
        { field: "due_date", label: "Due Date", type: "date" },
      ];
    }
    return [
      priority,
      { field: "status", label: "Status", type: "choice", choices: toChoices(OPEN_TASK_STATUSES) },
      { field: "due_date", label: "Due Date", type: "date" },
      owner,
      assignedTo,
      { field: "created_at", label: "Created", type: "datetime" },
    ];
  }, [owners, assignableUsers, isCompleted]);

  const hasQuery = filters.length > 0 || search.length > 0;
  const showingVerified = isCompleted && filtersSelectVerified(filters);

  useSelectionKeyboard(selectionMode, selectedIds.size, handleBulkDelete);

  function toggleSelectAll() {
    setSelectedIds((current) => {
      const next = new Set(current);
      const allSelected = tasks.length > 0 && tasks.every((row) => next.has(row.id));
      if (allSelected) tasks.forEach((row) => next.delete(row.id));
      else tasks.forEach((row) => next.add(row.id));
      return next;
    });
  }

  function clearSelection() {
    setSelectedIds(new Set());
    setSelectionMode(false);
  }

  async function handleBulkDelete() {
    const ids = Array.from(selectedIds);
    if (!ids.length) return;
    if (!await confirmDelete(`Delete ${ids.length} selected tasks? This can't be undone.`)) return;
    setBulkDeleting(true);
    try {
      const results = await Promise.allSettled(ids.map((id) => TaskService.deleteTask(id)));
      const deleted = results.reduce((count, result) => count + (result.status === "fulfilled" ? 1 : 0), 0);
      results.forEach((result, index) => {
        if (result.status === "fulfilled") {
          onTaskDeleted(ids[index], result.value);
        }
      });
      clearSelection();
      if (deleted < ids.length) notifyError(`${deleted} deleted. ${ids.length - deleted} could not be deleted.`);
    } finally {
      setBulkDeleting(false);
    }
  }

  async function handleDelete(task: Task) {
    if (!await confirmDelete(`Delete "${task.subject}"? This can't be undone.`)) return;
    setDeletingId(task.id);
    try {
      const message = await TaskService.deleteTask(task.id);
      onTaskDeleted(task.id, message);
    } catch {
      notifyError("Couldn't delete this task. Try again.");
    } finally {
      setDeletingId(null);
    }
  }

  async function handleStatusChange(task: Task, status: Task["status"]) {
    if (status === task.status || updatingStatusId) return;
    setUpdatingStatusId(task.id);
    try {
      const updated = await TaskService.updateTask(task.id, { status });
      onTaskUpdated(updated);
    } catch (error) {
      console.error("Failed to update task status:", error);
      notifyError("Couldn't update the task status. Try again.");
    } finally {
      setUpdatingStatusId(null);
    }
  }

  function askVerifySelected() {
    const ids = Array.from(selectedIds);
    const verifiable = ids.filter((id) => {
      const row = tasks.find((task) => task.id === id);
      return !row || !isTaskVerified(row);
    });
    if (verifiable.length === 0) {
      notifyError("The selected tasks are already verified.");
      return;
    }
    setVerifyTargets({ ids: verifiable, skippedLocked: ids.length - verifiable.length, bulk: true });
  }

  async function confirmVerify(note: string) {
    if (!verifyTargets) return;
    const { ids, skippedLocked, bulk } = verifyTargets;

    if (!bulk) {
      await TaskService.verifyTask(ids[0], note);
      setVerifyTargets(null);
      onTasksVerified?.(ids, "Task verified and closed");
      return;
    }

    const result = await TaskService.bulkVerifyTasks(ids, note);
    setVerifyTargets(null);
    clearSelection();

    if (result.verified.length > 0) {
      const alreadyVerified = skippedLocked > 0 ? ` (${skippedLocked} already verified, skipped)` : "";
      onTasksVerified?.(
        result.verified,
        `${result.verified.length} ${result.verified.length === 1 ? "task" : "tasks"} verified${alreadyVerified}`
      );
    }
    if (result.skipped.length > 0) {
      const reasons = Array.from(new Set(result.skipped.map((item) => item.reason))).slice(0, 2).join("; ");
      notifyError(`${result.skipped.length} could not be verified: ${reasons}`);
    }
  }

  async function confirmReopen(status: OpenTaskStatus) {
    if (!reopenTarget) return;
    const updated = await TaskService.reopenTask(reopenTarget.id, status);
    setReopenTarget(null);
    onTaskReopened?.({ ...reopenTarget, ...updated });
  }

  function relatedLabel(task: Task): string {
    if (task.lead_id) return task.lead_name ? `Lead: ${task.lead_name}` : "Lead";
    if (task.contact_id) return task.contact_name ? `Contact: ${task.contact_name}` : "Contact";
    if (task.account_id) return task.account_name ? `Company: ${task.account_name}` : "Company";
    return "—";
  }

  function toggleRow(id: string) {
    setSelectedIds((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  const EmptyIcon = isCompleted ? CheckCheck : ListTodo;
  const emptyTitle = hasQuery
    ? "No tasks match your search or filters"
    : isCompleted
    ? isAdminUser
      ? "Nothing to verify"
      : "No completed tasks yet"
    : "No open tasks";
  const emptyText = hasQuery
    ? "Try a different search term, or remove a filter."
    : isCompleted
    ? "Finished tasks appear here until an admin verifies them."
    : "All caught up. Create a task to follow up on a lead, contact, or company.";

  const countLabel = `${pagination.total} ${hasQuery ? "matching " : ""}${pagination.total === 1 ? "task" : "tasks"}${
    isCompleted && !hasQuery ? " awaiting verification" : ""
  }`;

  return (
    <section className="flex min-h-0 flex-1 flex-col" aria-label={isCompleted ? "Completed tasks" : "Open tasks"}>
      <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-paper/50 px-3 py-2 sm:px-4">
        <p className="mr-auto text-xs text-ink-soft" aria-live="polite">
          {countLabel}
        </p>
        <div className="flex w-full min-w-0 flex-wrap items-center gap-2 sm:w-auto">
          <SearchBox value={search} onSearchChange={onSearchChange} placeholder="Search tasks" ariaLabel="Search tasks" />
          <FilterBar fields={fields} filters={filters} onChange={onFiltersChange} />
        </div>
      </div>

      {isCompleted && (
        <div className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 border-b border-line bg-paper/50 px-3 py-1.5 text-xs text-ink-soft sm:px-4">
          <ShieldCheck size={13} aria-hidden="true" className="shrink-0" />
          {showingVerified ? (
            <>
              <span>Showing verified tasks</span>
              <button
                type="button"
                onClick={() => onFiltersChange(filters.filter((condition) => condition.field !== "verification"))}
                className="font-medium text-slate hover:underline"
              >
                Back to pending
              </button>
            </>
          ) : (
            <>
              <span>Verified tasks are closed and hidden. Use the Verification filter to see them.</span>
              <button
                type="button"
                onClick={() =>
                  onFiltersChange([
                    ...filters.filter((condition) => condition.field !== "verification"),
                    { field: "verification", operator: "equals", value: "Verified" },
                  ])
                }
                className="font-medium text-slate hover:underline"
              >
                Show verified
              </button>
            </>
          )}
        </div>
      )}

      {error && (
        <p className="border-b border-line bg-danger-soft px-4 py-3 text-sm text-danger">{error}</p>
      )}

      <BulkDeleteBar
        count={selectedIds.size}
        onDelete={handleBulkDelete}
        onClear={clearSelection}
        deleting={bulkDeleting}
        onVerify={isCompleted && isAdminUser ? askVerifySelected : undefined}
        verifying={verifyTargets !== null}
      />

      {isLoading ? (
        <div className="space-y-3 p-4">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-10 animate-shimmer rounded-md" />
          ))}
        </div>
      ) : tasks.length === 0 ? (
        <div className="flex flex-col items-center gap-3 px-4 py-16 text-center animate-scale-in">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-slate-light text-slate">
            <EmptyIcon size={22} aria-hidden="true" className="animate-pop-in" />
          </div>
          <p className="font-serif text-lg text-fg">{emptyTitle}</p>
          <p className="max-w-sm text-sm text-ink-soft">{emptyText}</p>
          {!hasQuery && !isCompleted && (
            <button type="button" onClick={onCreateClick} className={`mt-1 ${createButtonClass} !px-4 !py-2`}>
              <CreateButtonLabel>Create Task</CreateButtonLabel>
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="lp-table-scroll">
            <table className={`w-full ${isCompleted ? "min-w-[1280px]" : "min-w-[820px]"} border-separate border-spacing-0 text-left text-sm`}>
              <thead>
                <tr className="border-b border-line text-xs font-semibold uppercase tracking-wide text-ink-soft">
                  <th className="w-10 px-4 py-3" aria-label="Selection and actions">
                    {selectionMode && (
                      <input
                        type="checkbox"
                        aria-label="Select all"
                        checked={tasks.length > 0 && tasks.every((row) => selectedIds.has(row.id))}
                        onChange={toggleSelectAll}
                        className="h-4 w-4 rounded border-line accent-slate"
                      />
                    )}
                  </th>
                  <SortableHeader label="Subject" field="subject" sort={sort} onSortChange={onSortChange} />
                  {isCompleted ? (
                    <>
                      <SortableHeader label="Completed On" field="completed_at" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Completed By" field="completed_by" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Due" field="due_date" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Status" field="status" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Priority" field="priority" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Related To" field="related_to" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Owner" field="owner" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Assigned To" field="assigned_to" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Verification" field="verified_at" sort={sort} onSortChange={onSortChange} />
                    </>
                  ) : (
                    <>
                      <SortableHeader label="Due Date" field="due_date" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Priority" field="priority" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Status" field="status" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Related To" field="related_to" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Owner" field="owner" sort={sort} onSortChange={onSortChange} />
                      <SortableHeader label="Assigned To" field="assigned_to" sort={sort} onSortChange={onSortChange} />
                    </>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {tasks.map((task) => {
                  const verified = isTaskVerified(task);
                  const pending = isCompleted && !verified;
                  const timing = isCompleted ? completionTiming(task) : null;
                  // A verified task is locked: nobody edits it; only admins delete or reopen it.
                  const canEdit = !verified;
                  const canDelete = !verified || isAdminUser;
                  const canReopen = isCompleted && verified && isAdminUser;

                  const priorityCell = (
                    <td className="px-4 py-3">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          PRIORITY_STYLES[task.priority] ?? "bg-paper text-ink-soft"
                        }`}
                      >
                        {task.priority}
                      </span>
                    </td>
                  );

                  const statusCell = (
                    <td className="px-4 py-3">
                      {verified ? (
                        <span
                          title="Verified tasks are locked"
                          className="inline-flex items-center gap-1.5 rounded-full bg-slate-light px-2.5 py-1 text-xs font-semibold text-slate"
                        >
                          <Lock size={11} aria-hidden="true" />
                          {task.status}
                        </span>
                      ) : (
                        <ModernStatusSelect
                          value={task.status}
                          disabled={updatingStatusId === task.id}
                          ariaLabel={`Change status for ${task.subject}`}
                          onChange={(next) => handleStatusChange(task, next as Task["status"])}
                          options={TASK_STATUSES.map((status) => ({
                            value: status,
                            label: status,
                            tone: statusTone(status),
                            description: statusDescription(status),
                          }))}
                        />
                      )}
                    </td>
                  );

                  return (
                    <tr
                      key={task.id}
                      data-record-row={task.id}
                      onClick={(event) => {
                        if (!selectionMode) { openRowOnClick(event, () => onOpenClick(task)); return; }
                        const target = event.target as HTMLElement;
                        if (target.closest('button[aria-label="Record actions"]')) return;
                        event.preventDefault();
                        toggleRow(task.id);
                      }}
                      tabIndex={0}
                      onKeyDown={(event) => { if (!selectionMode) openRowOnKey(event, () => onOpenClick(task)); }}
                      className={`group cursor-pointer ${rowFocusClass} hover:bg-paper hover:shadow-[inset_2px_0_0_var(--color-amber)]`}
                    >
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2">
                          {selectionMode && <SelectionIndicator selected={selectedIds.has(task.id)} />}
                          <RecordActionsMenu
                            onEdit={canEdit ? () => onEditClick(task) : undefined}
                            onDelete={canDelete ? () => handleDelete(task) : undefined}
                            onReopen={canReopen ? () => setReopenTarget(task) : undefined}
                            onSelect={() => setSelectionMode(true)}
                            recordId={task.id}
                            disabled={deletingId === task.id}
                          />
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <button
                          type="button"
                          onClick={(event) => {
                            if (selectionMode) {
                              event.preventDefault();
                              event.stopPropagation();
                              toggleRow(task.id);
                            } else onOpenClick(task);
                          }}
                          className="text-left font-medium text-slate hover:underline"
                        >
                          {task.subject}
                        </button>
                      </td>

                      {isCompleted ? (
                        <>
                          <td className="whitespace-nowrap px-4 py-3">
                            {task.completed_at ? (
                              <>
                                <p className="text-fg">{formatRelativeTime(task.completed_at)}</p>
                                <p className="text-xs text-ink-soft">{formatDateTime(task.completed_at)}</p>
                              </>
                            ) : (
                              <span className="text-ink-soft">—</span>
                            )}
                          </td>
                          <td className="px-4 py-3 text-ink-soft">{task.completed_by_name ?? "—"}</td>
                          <td className="whitespace-nowrap px-4 py-3">
                            {timing ? (
                              <>
                                <p className={`inline-flex items-center gap-1 text-xs font-semibold ${timing.late ? "text-danger" : "text-success"}`}>
                                  {!timing.late && <CheckCircle2 size={13} aria-hidden="true" />}
                                  {timing.label}
                                </p>
                                <p className="text-xs text-ink-soft">Due {formatDueDay(task.due_date as string)}</p>
                              </>
                            ) : (
                              <span className="text-ink-soft">{task.due_date ? `Due ${formatDueDay(task.due_date)}` : "—"}</span>
                            )}
                          </td>
                          {statusCell}
                          {priorityCell}
                          <td className="px-4 py-3 text-ink-soft">{relatedLabel(task)}</td>
                          <td className="px-4 py-3 text-ink-soft">{task.owner_name ?? "Unassigned"}</td>
                          <td className="px-4 py-3 text-ink-soft">{task.assigned_to_name ?? "—"}</td>
                          <td className="px-4 py-3">
                            <div className="flex flex-wrap items-center gap-2">
                              <TaskVerificationBadge task={task} />
                              {pending && isAdminUser && (
                                <button
                                  type="button"
                                  aria-label={`Verify ${task.subject}`}
                                  onClick={(event) => {
                                    event.stopPropagation();
                                    setVerifyTargets({ ids: [task.id], subject: task.subject, skippedLocked: 0, bulk: false });
                                  }}
                                  className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-success-soft px-3 text-xs font-semibold text-success outline-none transition hover:bg-success hover:text-white focus-visible:ring-2 focus-visible:ring-success/40 active:scale-[0.97]"
                                >
                                  <CheckCircle2 size={13} aria-hidden="true" />
                                  Verify
                                </button>
                              )}
                            </div>
                          </td>
                        </>
                      ) : (
                        <>
                          <td className="px-4 py-3 text-ink-soft">{dueDateWithDaysLeft(task.due_date)}</td>
                          {priorityCell}
                          {statusCell}
                          <td className="px-4 py-3 text-ink-soft">{relatedLabel(task)}</td>
                          <td className="px-4 py-3 text-ink-soft">{task.owner_name ?? "Unassigned"}</td>
                          <td className="px-4 py-3 text-ink-soft">{task.assigned_to_name ?? "—"}</td>
                        </>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <ServerPagination
            pagination={pagination}
            pageSize={pageSize}
            onPageChange={onPageChange}
            onPageSizeChange={onPageSizeChange}
          />
        </>
      )}

      {verifyTargets && (
        <VerifyTasksDialog
          count={verifyTargets.ids.length}
          subject={verifyTargets.subject}
          onClose={() => setVerifyTargets(null)}
          onConfirm={confirmVerify}
        />
      )}
      {reopenTarget && (
        <ReopenTaskDialog subject={reopenTarget.subject} onClose={() => setReopenTarget(null)} onConfirm={confirmReopen} />
      )}
    </section>
  );
}

"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { CheckCheck, ListTodo } from "lucide-react";
import TaskList from "@/features/tasks/components/TaskList";
import TaskForm from "@/features/tasks/components/TaskForm";
import Modal from "@/shared/components/Modal";
import SearchBox from "@/shared/components/SearchBox";
import FilterBar from "@/shared/components/FilterBar";
import SegmentedControl, { type SegmentOption } from "@/shared/components/SegmentedControl";
import { CreateButtonLabel, createButtonClass } from "@/shared/components/FormLayout";
import { useCountUp } from "@/shared/hooks/useCountUp";
import { TaskService } from "@/features/tasks/services/TaskService";
import { useTaskView } from "@/features/tasks/hooks/useTaskView";
import { useTaskFilterFields } from "@/features/tasks/hooks/useTaskFilterFields";
import type { CreateTaskPayload, Task } from "@/features/tasks/types/task.types";
import type { TaskView } from "@/features/tasks/utils/taskView";
import { isAdmin } from "@/features/auth/types/auth.types";
import { authStorage } from "@/infrastructure/auth/tokenStorage";

type ModalState = { mode: "create" | "edit"; task?: Task } | null;

export default function TasksPage() {
  const router = useRouter();
  const [view, setView] = useState<TaskView>("open");
  // Bumped when a change made in one tab means the other one must reload.
  const [openRefresh, setOpenRefresh] = useState(0);
  const [completedRefresh, setCompletedRefresh] = useState(0);
  const open = useTaskView("open", openRefresh);
  const completed = useTaskView("completed", completedRefresh);
  const filterFields = useTaskFilterFields();
  const activeToolbar = view === "open" ? open.toolbarProps : completed.toolbarProps;
  const [modalState, setModalState] = useState<ModalState>(null);
  const [toast, setToast] = useState<string | null>(null);
  // Read once on mount so server and client markup match.
  const [isAdminUser, setIsAdminUser] = useState(false);

  useEffect(() => {
    setIsAdminUser(isAdmin(authStorage.getUser()));
  }, []);

  // "View tasks" links (e.g. from the lead conversion screen) open this page as
  // /dashboard/tasks?search=<lead name>: show that search in both tabs, with no
  // leftover filters hiding rows, then drop the parameter from the address.
  useEffect(() => {
    const term = new URLSearchParams(window.location.search).get("search")?.trim().slice(0, 100);
    if (!term) return;
    for (const tab of [open, completed]) {
      tab.toolbarProps.onFiltersChange([]);
      tab.toolbarProps.onSearchChange(term);
    }
    window.history.replaceState(null, "", window.location.pathname);
    // Runs once on arrival; the tab handlers are stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(null), 3000);
    return () => window.clearTimeout(timer);
  }, [toast]);

  function refreshBoth() {
    setOpenRefresh((value) => value + 1);
    setCompletedRefresh((value) => value + 1);
  }

  function mergeRow(setRows: typeof open.setRows, updated: Task) {
    // PATCH returns the bare task without owner / lead names, so merge instead of replacing.
    setRows((prev) => prev.map((task) => (task.id === updated.id ? { ...task, ...updated } : task)));
  }

  async function handleSubmit(payload: CreateTaskPayload) {
    if (modalState?.mode === "edit" && modalState.task) {
      await TaskService.updateTask(modalState.task.id, payload);
      setToast("Task updated successfully");
    } else {
      await TaskService.createTask(payload);
      setToast("Task created successfully");
    }
    // The status may have changed, so the task can belong to the other tab now.
    refreshBoth();
    setModalState(null);
  }

  function handleTaskDeleted(_id: string, message: string) {
    refreshBoth();
    setToast(message);
  }

  const shownOpen = useCountUp(open.pagination.total);
  const shownCompleted = useCountUp(completed.pagination.total);
  const viewOptions: SegmentOption<TaskView>[] = [
    {
      value: "open",
      label: (
        <span className="inline-flex items-center gap-1.5">
          <ListTodo size={14} aria-hidden="true" />
          Open
        </span>
      ),
      // With a search or filter the total no longer means "all open", so no badge then.
      badge: open.hasQuery || (open.isLoading && open.pagination.total === 0) ? undefined : shownOpen,
    },
    {
      value: "completed",
      label: (
        <span className="inline-flex items-center gap-1.5">
          <CheckCheck size={14} aria-hidden="true" />
          Completed
        </span>
      ),
      // Verified tasks are hidden by default, so the unfiltered total is the
      // number awaiting verification: a soft ping for admins while it is above zero.
      badge: completed.hasQuery || (completed.isLoading && completed.pagination.total === 0) ? undefined : shownCompleted,
      badgeTone: isAdminUser && completed.pagination.total > 0 ? "danger" : "neutral",
    },
  ];

  return (
    <>
      <div className="lp-card lp-list-page">
        <div className="lp-list-head flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-surface px-3 py-2.5 sm:px-4">
          <div className="lp-head-title order-1 min-w-0">
            <h1 className="font-serif text-lg leading-tight text-fg">Tasks</h1>
            <p className="text-xs text-ink-soft">
              {view === "open" ? "Tasks still to do" : "Finished tasks, waiting for verification"}
            </p>
          </div>
          {/* Same arrangement as Leads / Contacts: search + filter in the header. The tabs come
              last in the DOM (so the phone layout styles the search box) but are shown first. */}
          <div className="lp-head-tools order-3 flex w-full min-w-0 flex-wrap items-center gap-2 sm:order-2 sm:w-auto sm:flex-1 sm:px-2">
            <SearchBox
              key={view}
              value={activeToolbar.search}
              onSearchChange={activeToolbar.onSearchChange}
              placeholder="Search tasks"
              ariaLabel="Search tasks"
            />
            <FilterBar
              key={`filters-${view}`}
              fields={view === "open" ? filterFields.open : filterFields.completed}
              filters={activeToolbar.filters}
              onChange={activeToolbar.onFiltersChange}
            />
            <div className="order-first max-w-full overflow-x-auto sm:mr-1">
              <SegmentedControl options={viewOptions} value={view} onChange={setView} label="Tasks view" mode="toggle" size="sm" />
            </div>
          </div>
          <div className="lp-head-actions order-2 ml-auto flex gap-2 sm:order-3">
            <button type="button" onClick={() => setModalState({ mode: "create" })} className={createButtonClass}>
              <CreateButtonLabel>Create Task</CreateButtonLabel>
            </button>
          </div>
        </div>

        {/* Both views stay mounted so the tab counts stay current; only the active one is shown. */}
        <div className={view === "open" ? "flex min-h-0 flex-1 flex-col animate-tab-panel" : "hidden"}>
          <TaskList
            variant="open"
            {...open.listProps}
            onCreateClick={() => setModalState({ mode: "create" })}
            onEditClick={(task) => setModalState({ mode: "edit", task })}
            onOpenClick={(task) => router.push(`/dashboard/tasks/${task.id}`)}
            onTaskDeleted={handleTaskDeleted}
            onTaskUpdated={(updated) => {
              if (updated.status === "Completed") {
                // The task leaves Open and lands in Completed, awaiting verification.
                refreshBoth();
                setToast("Task completed — moved to Completed");
              } else {
                mergeRow(open.setRows, updated);
                setToast("Task status updated successfully");
              }
            }}
          />
        </div>

        <div className={view === "completed" ? "flex min-h-0 flex-1 flex-col animate-tab-panel" : "hidden"}>
          <TaskList
            variant="completed"
            {...completed.listProps}
            onCreateClick={() => setModalState({ mode: "create" })}
            onEditClick={(task) => setModalState({ mode: "edit", task })}
            onOpenClick={(task) => router.push(`/dashboard/tasks/${task.id}`)}
            onTaskDeleted={handleTaskDeleted}
            onTaskUpdated={(updated) => {
              if (updated.status !== "Completed") {
                // An unverified task moved back to an open status.
                refreshBoth();
                setToast("Task moved back to Open");
              } else {
                mergeRow(completed.setRows, updated);
                setToast("Task status updated successfully");
              }
            }}
            onTasksVerified={(_ids, message) => {
              // Verified rows leave the list (unless the Verified filter is on) and the badge counts down.
              setCompletedRefresh((value) => value + 1);
              setToast(message);
            }}
            onTaskReopened={() => {
              refreshBoth();
              setToast("Task reopened");
            }}
          />
        </div>
      </div>

      <Modal isOpen={modalState !== null} onClose={() => setModalState(null)}>
        {modalState && (
          <TaskForm
            mode={modalState.mode}
            initialTask={modalState.task}
            onSubmit={handleSubmit}
            onCancel={() => setModalState(null)}
          />
        )}
      </Modal>

      {toast && (
        <div className="fixed bottom-6 left-1/2 z-[60] -translate-x-1/2 animate-toast-in rounded-md border border-line bg-surface px-4 py-2.5 text-sm font-medium text-fg shadow-lg">
          {toast}
        </div>
      )}
    </>
  );
}

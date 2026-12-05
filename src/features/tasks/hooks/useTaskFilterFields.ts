"use client";

import { useEffect, useMemo, useState } from "react";
import { userService } from "@/features/users/services/userService";
import {
  OPEN_TASK_STATUSES,
  TASK_PRIORITIES,
  TASK_VERIFICATION_STATUSES,
} from "@/features/tasks/types/task.types";
import type { LeadOwnerOption } from "@/features/auth/types/auth.types";
import type { FilterFieldConfig } from "@/shared/components/FilterBar";

function toChoices(values: readonly string[]) {
  return values.map((v) => ({ value: v, label: v }));
}

/**
 * Filter fields for both Tasks tabs. The page header shows the FilterBar of
 * the active tab, so the user lists are loaded once here instead of per tab.
 * `field` is the backend filter key, not the column label.
 */
export function useTaskFilterFields(): { open: FilterFieldConfig[]; completed: FilterFieldConfig[] } {
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [assignableUsers, setAssignableUsers] = useState<LeadOwnerOption[]>([]);

  useEffect(() => {
    userService.getLeadOwners().then(setOwners).catch(() => setOwners([]));
    userService.getAssignableUsers().then(setAssignableUsers).catch(() => setAssignableUsers([]));
  }, []);

  return useMemo(() => {
    const ownerChoices = owners.map((o) => ({ value: o.id, label: o.name }));
    const owner: FilterFieldConfig = { field: "owner", label: "Owner", type: "uuid", choices: ownerChoices };
    const assignedTo: FilterFieldConfig = {
      field: "assigned_to",
      label: "Assigned To",
      type: "uuid",
      choices: assignableUsers.map((o) => ({ value: o.id, label: o.name })),
    };
    const priority: FilterFieldConfig = {
      field: "priority",
      label: "Priority",
      type: "choice",
      choices: toChoices(TASK_PRIORITIES),
    };

    return {
      open: [
        priority,
        { field: "status", label: "Status", type: "choice", choices: toChoices(OPEN_TASK_STATUSES) },
        { field: "due_date", label: "Due Date", type: "date" },
        owner,
        assignedTo,
        { field: "created_at", label: "Created", type: "datetime" },
      ],
      completed: [
        { field: "verification", label: "Verification", type: "choice", choices: toChoices(TASK_VERIFICATION_STATUSES) },
        { field: "completed_at", label: "Completed On", type: "datetime" },
        { field: "completed_by", label: "Completed By", type: "uuid", choices: ownerChoices },
        { field: "verified_by", label: "Verified By", type: "uuid", choices: ownerChoices },
        owner,
        assignedTo,
        priority,
        { field: "due_date", label: "Due Date", type: "date" },
      ],
    };
  }, [owners, assignableUsers]);
}

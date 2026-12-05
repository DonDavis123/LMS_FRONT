import type { FilterCondition } from "@/shared/components/FilterBar";
import type { Task } from "@/features/tasks/types/task.types";

export type TaskView = "open" | "completed";

/** Open tab: everything that is not finished. */
export const OPEN_VIEW_FILTER: FilterCondition = {
  field: "status",
  operator: "not_equals",
  value: "Completed",
};

/** Completed tab: finished tasks (verified ones stay hidden until a Verification filter asks for them). */
export const COMPLETED_VIEW_FILTER: FilterCondition = {
  field: "status",
  operator: "equals",
  value: "Completed",
};

/** The values a condition positively picks (`equals` / `in`); empty for any other operator. */
function positiveValues(condition: FilterCondition): string[] {
  if (condition.operator === "equals") return typeof condition.value === "string" ? [condition.value] : [];
  if (condition.operator === "in" && Array.isArray(condition.value)) {
    return condition.value.filter((value): value is string => typeof value === "string");
  }
  return [];
}

/**
 * True when a Verification filter positively picks "Verified" — the only way
 * verified tasks are listed (same idea as Closed leads).
 */
export function filtersSelectVerified(filters: FilterCondition[]): boolean {
  return filters.some(
    (condition) =>
      condition.field === "verification" &&
      positiveValues(condition).some((value) => value.trim().toLowerCase() === "verified")
  );
}

/**
 * Drops (or narrows) any user `status` condition that would contradict the
 * tab's own status filter, e.g. an old saved `status = Completed` in the Open
 * tab would otherwise return nothing.
 */
export function stripViewConflicts(filters: FilterCondition[], view: TaskView): FilterCondition[] {
  const result: FilterCondition[] = [];
  for (const condition of filters) {
    if (condition.field !== "status") {
      result.push(condition);
      continue;
    }

    const picks = positiveValues(condition);
    const negated = condition.operator === "not_equals" || condition.operator === "not_in";
    const excluded = negated
      ? condition.operator === "not_equals"
        ? [condition.value]
        : Array.isArray(condition.value)
        ? condition.value
        : []
      : [];

    if (view === "open") {
      if (picks.length > 0) {
        const remaining = picks.filter((value) => value !== "Completed");
        if (remaining.length === 0) continue;
        result.push(
          remaining.length === picks.length ? condition : { ...condition, operator: "in", value: remaining }
        );
        continue;
      }
      result.push(condition);
      continue;
    }

    // Completed tab: a status the tab can't contain is a contradiction.
    if (picks.length > 0 && !picks.includes("Completed")) continue;
    if (negated && excluded.includes("Completed")) continue;
    result.push(condition);
  }
  return result;
}

export function isTaskVerified(task: Pick<Task, "verification_status" | "verified_at">): boolean {
  return task.verification_status === "Verified" || (!task.verification_status && Boolean(task.verified_at));
}

import type { PaginatedResponse } from "@/shared/types/pagination";
import { toListQueryParams, type ListQueryParams } from "@/shared/utils/listQuery";
import { apiClient } from "@/infrastructure/api/client";
import { extractApiError } from "@/shared/utils/apiError";
import type {
  BulkVerifyResult,
  CreateTaskPayload,
  Task,
  TaskStatus,
  UpdateTaskPayload,
} from "@/features/tasks/types/task.types";

/** The backend accepts 1–100 ids per bulk-verify request. */
const BULK_VERIFY_BATCH_SIZE = 100;

/**
 * Confirmed backend endpoints:
 *   GET  /api/tasks/            list
 *   POST /api/tasks/            create
 *   GET  /api/tasks/{id}/       detail
 *   PATCH/DELETE /api/tasks/{id}/
 *   POST /api/tasks/{id}/verify/        admin only
 *   POST /api/tasks/{id}/reopen/        admin only
 *   POST /api/tasks/bulk-verify/        admin only
 * Paths are built inline per call (not hoisted into shared constants) so
 * any one of them can be changed independently if the backend's routing
 * differs from this guess — same convention as LeadService/ContactService.
 */
export const TaskService = {
  async getTasksPage(params: ListQueryParams = {}): Promise<PaginatedResponse<Task>> {
    const { data } = await apiClient.get<PaginatedResponse<Task>>("/tasks/", {
      params: toListQueryParams(params),
    });
    return data;
  },

  // Compatibility method for existing pickers/forms that need a plain array.
  // List pages must use getTasksPage() so pagination metadata is preserved.
  async getTasks(): Promise<Task[]> {
    const data = await this.getTasksPage({ page: 1, page_size: 50 });
    return data.results;
  },

  async getTask(id: string): Promise<Task> {
    const { data } = await apiClient.get<Task>(`/tasks/${id}/`);
    return data;
  },

  async createTask(payload: CreateTaskPayload): Promise<Task> {
    const { data } = await apiClient.post<Task>("/tasks/", payload);
    return data;
  },

  async updateTask(id: string, payload: UpdateTaskPayload): Promise<Task> {
    const { data } = await apiClient.patch<Task>(`/tasks/${id}/`, payload);
    return data;
  },

  /**
   * Returns the backend's own confirmation message when it sends one,
   * falling back to a sensible default only if the response has no body.
   */
  async deleteTask(id: string): Promise<string> {
    const { data } = await apiClient.delete<{ message?: string; detail?: string } | undefined>(
      `/tasks/${id}/`
    );
    return data?.message ?? data?.detail ?? "Task deleted successfully";
  },

  /**
   * Admin only. Closes and locks a Completed task. The optional note is
   * stored with the verification and shown on the task.
   */
  async verifyTask(id: string, note?: string): Promise<Task> {
    const trimmed = note?.trim();
    const { data } = await apiClient.post<Task>(`/tasks/${id}/verify/`, trimmed ? { note: trimmed } : {});
    return data;
  },

  /**
   * Admin only. Unlocks a verified task and moves it back to an open status
   * (the backend defaults to "In Progress").
   */
  async reopenTask(id: string, status?: Exclude<TaskStatus, "Completed">): Promise<Task> {
    const { data } = await apiClient.post<Task>(`/tasks/${id}/reopen/`, status ? { status } : {});
    return data;
  },

  /**
   * Admin only. Verifies many tasks at once. The API takes at most 100 ids per
   * request, so longer lists are sent in batches and the results merged. If a
   * later batch fails, its ids are reported as skipped rather than lost.
   */
  async bulkVerifyTasks(ids: string[], note?: string): Promise<BulkVerifyResult> {
    const trimmed = note?.trim();
    const merged: BulkVerifyResult = { verified: [], skipped: [] };

    for (let start = 0; start < ids.length; start += BULK_VERIFY_BATCH_SIZE) {
      const batch = ids.slice(start, start + BULK_VERIFY_BATCH_SIZE);
      try {
        const { data } = await apiClient.post<BulkVerifyResult>("/tasks/bulk-verify/", {
          task_ids: batch,
          ...(trimmed ? { note: trimmed } : {}),
        });
        merged.verified.push(...data.verified);
        merged.skipped.push(...data.skipped);
      } catch (error) {
        // Nothing done yet: let the caller show the real error.
        if (merged.verified.length === 0 && merged.skipped.length === 0) throw error;
        const reason = extractApiError(error, "Request failed");
        merged.skipped.push(...batch.map((id) => ({ id, reason })));
      }
    }
    return merged;
  },
};

import { useAsyncResource } from "@/features/dashboard/hooks/useAsyncResource";
import { LeadService } from "@/features/leads/services/LeadService";
import type { Lead } from "@/features/leads/types/lead.types";

export const NEEDS_ACTION_PREVIEW_SIZE = 5;

export interface NeedsActionData {
  /** Total leads needing follow-up. */
  total: number;
  /** The most overdue ones, oldest alert first. */
  leads: Lead[];
}

/** Leads whose follow-up alert is due, most overdue first. */
export function useNeedsAction() {
  return useAsyncResource<NeedsActionData>(
    async () => {
      const page = await LeadService.getLeadsPage({
        page: 1,
        page_size: NEEDS_ACTION_PREVIEW_SIZE,
        filters: [{ field: "needs_action", operator: "equals", value: true }],
        sort: { field: "next_action_due_at", direction: "asc" },
      });
      return { total: page.pagination.total, leads: page.results };
    },
    "needs-action",
    "Couldn't load leads that need follow-up.",
  );
}

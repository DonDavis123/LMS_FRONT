"use client";

import { useEffect, useMemo, useState } from "react";
import { userService } from "@/features/users/services/userService";
import { CALL_OUTCOMES, CALL_TYPES } from "@/features/calls/types/call.types";
import type { LeadOwnerOption } from "@/features/auth/types/auth.types";
import type { FilterFieldConfig } from "@/shared/components/FilterBar";

function toChoices(values: readonly string[]) {
  return values.map((value) => ({ value, label: value }));
}

/**
 * Filter fields of the completed-calls table. The page header shows the
 * FilterBar (like Leads), so the fields live here. `field` is the backend
 * filter key, not the column label.
 */
export function useCallFilterFields(): FilterFieldConfig[] {
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);

  useEffect(() => {
    userService.getLeadOwners().then(setOwners).catch(() => setOwners([]));
  }, []);

  return useMemo<FilterFieldConfig[]>(
    () => [
      { field: "record_name", label: "Related To", type: "text" },
      {
        field: "record_type",
        label: "Related To Type",
        type: "choice",
        choices: [
          { value: "LEAD", label: "Lead" },
          { value: "CONTACT", label: "Contact" },
        ],
      },
      { field: "account_name", label: "Company", type: "text" },
      { field: "outcome", label: "Outcome", type: "choice", choices: toChoices(CALL_OUTCOMES) },
      { field: "call_type", label: "Call Type", type: "choice", choices: toChoices(CALL_TYPES) },
      { field: "call_start_time", label: "Call Date", type: "date" },
      { field: "duration_seconds", label: "Duration (seconds)", type: "number" },
      { field: "owner", label: "Owner", type: "uuid", choices: owners.map((o) => ({ value: o.id, label: o.name })) },
      { field: "description", label: "Notes", type: "text" },
    ],
    [owners],
  );
}

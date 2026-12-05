"use client";

import { AlarmClock, Clock, Hourglass } from "lucide-react";
import { useNow } from "@/shared/hooks/useNow";
import { formatLocalDateTime } from "@/shared/utils/dateTime";

interface LeadFollowUpBadgeProps {
  /** `next_action_due_at` from the lead. `null` / `undefined` = no alert will fire. */
  dueAt: string | null | undefined;
}

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Largest whole unit only: "12m", "5h", "3d". Never below 1 minute. */
function span(ms: number): string {
  const abs = Math.max(ms, MINUTE);
  if (abs < HOUR) return `${Math.floor(abs / MINUTE)}m`;
  if (abs < DAY) return `${Math.floor(abs / HOUR)}h`;
  return `${Math.floor(abs / DAY)}d`;
}

const pillClass = "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium";

/**
 * Compact follow-up state for a lead. Always icon plus text (never colour
 * alone) with the exact local time in the tooltip.
 */
export default function LeadFollowUpBadge({ dueAt }: LeadFollowUpBadgeProps) {
  const now = useNow();
  const due = dueAt ? new Date(dueAt).getTime() : NaN;

  if (!dueAt || Number.isNaN(due)) {
    return (
      <span className="text-ink-soft" title="No follow-up check scheduled">
        <span aria-hidden="true">—</span>
        <span className="sr-only">No follow-up check scheduled</span>
      </span>
    );
  }

  // Server render / hydration: keep markup identical, fill in on the first client tick.
  if (now === 0) {
    return <span aria-hidden="true" className="inline-block h-6 w-20 align-middle" />;
  }

  const title = formatLocalDateTime(dueAt);
  const diff = due - now;

  if (diff <= 0) {
    return (
      <span className={`${pillClass} bg-danger/10 text-danger`} title={title}>
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-danger opacity-50" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-danger" />
        </span>
        <AlarmClock size={13} aria-hidden="true" />
        Overdue {span(-diff)}
      </span>
    );
  }

  if (diff <= DAY) {
    return (
      <span className={`${pillClass} bg-amber/15 text-amber-dark`} title={title}>
        <Clock size={13} aria-hidden="true" />
        Due in {span(diff)}
      </span>
    );
  }

  return (
    <span className={`${pillClass} bg-paper text-ink-soft`} title={title}>
      <Hourglass size={13} aria-hidden="true" />
      In {span(diff)}
    </span>
  );
}

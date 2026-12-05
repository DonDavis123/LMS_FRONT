import { ShieldCheck } from "lucide-react";
import type { Task } from "@/features/tasks/types/task.types";
import { formatDateTime } from "@/shared/utils/formatDate";

type BadgeTask = Pick<
  Task,
  "verification_status" | "verified_at" | "verified_by_name" | "verification_note"
>;

/** Same pill geometry as `ModernStatusSelect`, so the two sit side by side. */
const PILL = "inline-flex items-center gap-2 rounded-full border border-current/15 py-1 text-xs font-semibold";

/**
 * Verification state of a finished task: "Awaiting verification" (amber, with
 * a gently pulsing dot) or "Verified" (green, with a shield). Open tasks have
 * nothing to verify and render an em dash.
 */
export default function TaskVerificationBadge({ task, className = "" }: { task: BadgeTask; className?: string }) {
  if (task.verification_status === "Verified") {
    const by = task.verified_by_name ? ` by ${task.verified_by_name}` : "";
    const on = task.verified_at ? ` on ${formatDateTime(task.verified_at)}` : "";
    const note = task.verification_note?.trim() ? `\nNote: ${task.verification_note.trim()}` : "";
    return (
      <span
        title={`Verified${by}${on}${note}`}
        className={`${PILL} animate-pop-in bg-success-soft pl-2 pr-2.5 text-success ${className}`}
      >
        <ShieldCheck size={13} strokeWidth={2.5} aria-hidden="true" />
        Verified
      </span>
    );
  }

  if (task.verification_status === "Pending") {
    return (
      <span
        className={`${PILL} animate-pop-in bg-amber-50 pl-2.5 pr-2.5 text-amber-700 dark:bg-amber-950/40 dark:text-amber-300 ${className}`}
      >
        <span className="relative flex h-2 w-2 shrink-0" aria-hidden="true">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-500 opacity-60" />
          <span className="relative h-2 w-2 rounded-full bg-amber-500" />
        </span>
        Awaiting verification
      </span>
    );
  }

  return <span className="text-ink-soft">—</span>;
}

"use client";

import { CalendarClock, Pencil } from "lucide-react";
import LeadFollowUpBadge from "@/features/leads/components/LeadFollowUpBadge";
import type { Lead } from "@/features/leads/types/lead.types";
import { formatLocalDateTime } from "@/shared/utils/dateTime";

interface LeadFollowUpCardProps {
  lead: Lead;
  /** Reopens the status dialog for the lead's current status. */
  onEdit: () => void;
}

/**
 * The note and due date saved with the lead's current status. Renders nothing
 * until one of them exists. The badge counts down to (or past) the date.
 */
export default function LeadFollowUpCard({ lead, onEdit }: LeadFollowUpCardProps) {
  const note = lead.status_follow_up_note?.trim() ?? "";
  const dueAt = lead.status_follow_up_due_at ?? null;
  if (!note && !dueAt) return null;

  return (
    <section aria-label="Current follow-up" className="mt-4 animate-fade-in-up rounded-xl border border-line bg-surface p-4 shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="flex min-w-0 items-center gap-3">
          <span
            aria-hidden="true"
            className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-slate-light text-slate ring-1 ring-slate/20"
          >
            <CalendarClock size={17} />
          </span>
          <div className="min-w-0">
            <h2 className="font-serif text-base leading-snug text-fg">Current follow-up</h2>
            {dueAt && <p className="text-sm text-ink-soft">Due {formatLocalDateTime(dueAt)}</p>}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {dueAt && <LeadFollowUpBadge dueAt={dueAt} />}
          {!lead.is_converted && (
            <button
              type="button"
              onClick={onEdit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-3 py-1.5 text-sm font-medium text-fg shadow-sm transition hover:border-slate/50 hover:bg-paper focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate/50 active:scale-[0.98] max-sm:min-h-11"
            >
              <Pencil size={13} aria-hidden="true" />
              Edit
            </button>
          )}
        </div>
      </div>
      {note && (
        <blockquote className="mt-3 whitespace-pre-wrap break-words border-l-2 border-slate/40 pl-3 text-sm text-fg">
          {note}
        </blockquote>
      )}
    </section>
  );
}

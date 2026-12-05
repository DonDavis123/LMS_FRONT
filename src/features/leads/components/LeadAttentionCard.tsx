"use client";

import { AlarmClock, Clock } from "lucide-react";
import { LeadService } from "@/features/leads/services/LeadService";
import type { Lead } from "@/features/leads/types/lead.types";
import CreateFollowUpMenu from "@/shared/components/CreateFollowUpMenu";
import SmoothHeight from "@/shared/components/SmoothHeight";
import { useNow } from "@/shared/hooks/useNow";
import { formatLocalDateTime } from "@/shared/utils/dateTime";

interface LeadAttentionCardProps {
  lead: Lead;
  onLeadChange: (lead: Lead) => void;
}

/**
 * Follow-up alert for one lead.
 *  - Deadline passed: a prominent card with a one-click way to add a task, reminder or meeting.
 *  - Deadline ahead: a slim, calm strip.
 *  - No deadline (`next_action_due_at` is null): nothing.
 * After a follow-up is created the lead is reloaded; once the backend clears the
 * deadline the card collapses smoothly instead of disappearing.
 */
export default function LeadAttentionCard({ lead, onLeadChange }: LeadAttentionCardProps) {
  const now = useNow();
  const dueAt = lead.next_action_due_at ?? null;
  const due = dueAt ? new Date(dueAt).getTime() : NaN;
  const hasDeadline = now !== 0 && !Number.isNaN(due);
  const overdue = hasDeadline && due <= now;
  const dueLabel = formatLocalDateTime(dueAt);
  const name = lead.name || lead.email || "this lead";

  async function refreshLead() {
    try {
      onLeadChange(await LeadService.getLead(lead.id));
    } catch {
      // The follow-up itself was saved; the card refreshes on the next load.
    }
  }

  return (
    <SmoothHeight>
      {hasDeadline && (
        <div className="animate-fade-in-up pt-4">
          {overdue ? (
            <section
              aria-label="Lead needs follow-up"
              className="flex flex-col gap-3 rounded-lg border border-danger/30 bg-danger-soft/60 p-4 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex min-w-0 items-start gap-3">
                <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-danger/10 text-danger">
                  <AlarmClock size={18} aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="font-serif text-base leading-snug text-fg">This lead needs follow-up</p>
                  <p className="mt-0.5 text-sm text-ink-soft">
                    No task or call has been added since {dueLabel}
                  </p>
                </div>
              </div>
              <CreateFollowUpMenu
                text={`Follow up with ${name}`}
                source="lead alert"
                related={{
                  personType: "lead",
                  personId: lead.id,
                  personLabel: lead.name || lead.email || "Lead",
                  accountId: "",
                  accountLabel: "",
                }}
                relatedEmail={lead.email}
                variant="button"
                className="min-h-10 w-full justify-center bg-surface sm:w-auto"
                onCreated={refreshLead}
              />
            </section>
          ) : (
            <p className="flex items-center gap-2 rounded-lg border border-line bg-paper px-3 py-2 text-sm text-ink-soft">
              <Clock size={14} aria-hidden="true" className="shrink-0" />
              Follow-up check on {dueLabel}
            </p>
          )}
        </div>
      )}
    </SmoothHeight>
  );
}

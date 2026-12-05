"use client";

import Link from "next/link";
import { BellRing, CheckCircle2, ChevronRight } from "lucide-react";
import WidgetCard, { WidgetEmpty } from "@/features/dashboard/components/WidgetCard";
import LeadFollowUpBadge from "@/features/leads/components/LeadFollowUpBadge";
import { useCountUp } from "@/shared/hooks/useCountUp";
import type { AsyncState } from "@/features/dashboard/types/dashboard.types";
import type { NeedsActionData } from "@/features/dashboard/hooks/useNeedsAction";

interface NeedsActionPanelProps {
  state: AsyncState<NeedsActionData>;
  onRetry: () => void;
  delay?: number;
}

const BODY_HEIGHT = 300;

export default function NeedsActionPanel({ state, onRetry, delay }: NeedsActionPanelProps) {
  const data = state.status === "ready" ? state.data : null;
  const total = data?.total ?? 0;
  const shown = useCountUp(total);

  return (
    <WidgetCard
      title="Needs follow-up"
      subtitle="Most overdue first"
      link={{ href: "/dashboard/leads?view=needs-action", label: "View all" }}
      status={state.status}
      error={state.status === "error" ? state.message : undefined}
      onRetry={onRetry}
      minHeight={BODY_HEIGHT}
      delay={delay}
    >
      {!data || data.total === 0 ? (
        <WidgetEmpty
          minHeight={BODY_HEIGHT}
          icon={<CheckCircle2 size={20} aria-hidden="true" />}
          title="All caught up"
          hint="No leads are waiting for a follow-up."
        />
      ) : (
        <div>
          <div className="flex items-center gap-4 px-4 py-4 sm:px-5">
            <span
              className="grid h-16 w-16 shrink-0 place-items-center rounded-full font-serif text-2xl tabular-nums text-danger ring-2 ring-danger/40"
              style={{ background: "color-mix(in srgb, var(--color-danger) 10%, transparent)" }}
              aria-label={`${total} leads need follow-up`}
            >
              {shown}
            </span>
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
                <BellRing size={15} className="shrink-0 text-danger" aria-hidden="true" />
                leads need follow-up
              </p>
              <p className="text-xs text-ink-soft">Showing the {data.leads.length} most overdue</p>
            </div>
          </div>

          <ul className="divide-y divide-line border-t border-line">
            {data.leads.map((lead, index) => {
              const name = lead.name || "(No name)";
              return (
                <li key={lead.id} className="animate-notif-item" style={{ "--i": index } as React.CSSProperties}>
                  <Link
                    href={`/dashboard/leads/${lead.id}`}
                    className="group flex min-h-[3.25rem] items-center gap-3 px-3 py-2 outline-none transition-colors duration-200 hover:bg-paper focus-visible:bg-paper focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-slate sm:px-5"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-semibold text-fg" title={name}>
                        {name}
                      </span>
                      {lead.owner?.name && (
                        <span className="block truncate text-xs text-ink-soft">{lead.owner.name}</span>
                      )}
                    </span>
                    <LeadFollowUpBadge dueAt={lead.next_action_due_at} />
                    <ChevronRight
                      size={16}
                      aria-hidden="true"
                      className="hidden shrink-0 text-ink-soft opacity-0 transition-opacity duration-200 group-hover:opacity-100 group-focus-visible:opacity-100 sm:block"
                    />
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </WidgetCard>
  );
}

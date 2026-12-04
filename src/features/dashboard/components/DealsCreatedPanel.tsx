"use client";

import { Handshake } from "lucide-react";
import WidgetCard, { WidgetEmpty } from "@/features/dashboard/components/WidgetCard";
import type { AsyncState, DashboardDeals, DashboardRange, DashboardStats } from "@/features/dashboard/types/dashboard.types";
import { computeDelta, describeDelta, TONE_TEXT } from "@/features/dashboard/utils/dashboardMetrics";
import { useCountUp } from "@/shared/hooks/useCountUp";

interface DealsCreatedPanelProps {
  state: AsyncState<DashboardStats>;
  range: DashboardRange;
  onRetry: () => void;
  delay?: number;
}

const BODY_HEIGHT = 120;

/**
 * Deals created from the signed-in Relationship Manager's leads (or owned by
 * them). Read-only: Relationship Managers have no Deals pages, so there is no
 * link out. Hidden entirely when the backend does not report deals.
 */
export default function DealsCreatedPanel({ state, range, onRetry, delay }: DealsCreatedPanelProps) {
  const stats = state.status === "ready" ? state.data : null;
  if (stats && !stats.deals) return null;

  return (
    <WidgetCard
      title="Deals from your leads"
      subtitle={`Created in the last ${stats ? stats.range_days : range} days`}
      status={state.status}
      error={state.status === "error" ? state.message : undefined}
      onRetry={onRetry}
      minHeight={BODY_HEIGHT}
      delay={delay}
    >
      {stats?.deals && <DealsBody deals={stats.deals} rangeDays={stats.range_days} />}
    </WidgetCard>
  );
}

function DealsBody({ deals, rangeDays }: { deals: DashboardDeals; rangeDays: number }) {
  const created = useCountUp(deals.new_in_range, 1400);
  const won = useCountUp(deals.won, 1400);
  const total = useCountUp(deals.total, 1400);
  const delta = computeDelta(deals.new_in_range, deals.new_previous_range);
  const deltaTone = delta && (delta.kind === "up" || delta.kind === "new") ? "success" : delta?.kind === "down" ? "danger" : null;

  if (deals.total === 0) {
    return (
      <WidgetEmpty
        minHeight={BODY_HEIGHT}
        icon={<Handshake size={20} aria-hidden="true" />}
        title="No deals yet"
        hint="Deals created from your leads will show up here."
      />
    );
  }

  return (
    <dl className="grid grid-cols-3 gap-3 p-4 sm:p-5">
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-soft">Created</dt>
        <dd className="mt-1 font-serif text-3xl tabular-nums text-fg">{created}</dd>
        {delta && (
          <p className="mt-0.5 text-xs" style={deltaTone ? { color: TONE_TEXT[deltaTone] } : undefined}>
            <span className={deltaTone ? "font-medium" : "text-ink-soft"}>
              {describeDelta(delta, `the previous ${rangeDays} days`)}
            </span>
          </p>
        )}
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-soft">Won</dt>
        <dd className="mt-1 font-serif text-3xl tabular-nums text-fg">{won}</dd>
        <p className="mt-0.5 text-xs text-ink-soft">All time</p>
      </div>
      <div>
        <dt className="text-xs font-medium uppercase tracking-wide text-ink-soft">Total deals</dt>
        <dd className="mt-1 font-serif text-3xl tabular-nums text-fg">{total}</dd>
        <p className="mt-0.5 text-xs text-ink-soft">All time</p>
      </div>
    </dl>
  );
}

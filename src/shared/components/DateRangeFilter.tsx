"use client";

import { ArrowRight, CalendarRange } from "lucide-react";
import DateInput from "@/shared/components/DateInput";
import {
  detectPreset,
  presetRange,
  type DateRange,
  type DateRangePreset,
} from "@/shared/utils/dateRangeFilter";

interface DateRangeFilterProps {
  value: DateRange;
  onChange: (range: DateRange) => void;
  /** Name of the date being filtered, shown at the left of the strip. */
  label?: string;
  /**
   * Render without the strip chrome (border, background, padding) so it can sit
   * inside a list header next to the search box. Compact on desktop: the From /
   * To words and the label are dropped in favour of placeholders and an icon.
   */
  inline?: boolean;
}

const PRESETS: { id: DateRangePreset; label: string }[] = [
  { id: "today", label: "Today" },
  { id: "yesterday", label: "Yesterday" },
  { id: "last7", label: "Last 7 days" },
  { id: "month", label: "This month" },
  { id: "all", label: "All time" },
];

/**
 * From / To date strip shown above the list tables. Uses the shared DateInput
 * (typeable + calendar popover) and the same chip style as FilterBar. The two
 * ends can never cross: picking a From after To moves To along, and vice versa.
 * Clearing an end leaves the range open on that side.
 */
export default function DateRangeFilter({ value, onChange, label = "Created", inline = false }: DateRangeFilterProps) {
  const active = detectPreset(value);

  function setFrom(from: string) {
    onChange({ from, to: from && value.to && from > value.to ? from : value.to });
  }

  function setTo(to: string) {
    onChange({ from: to && value.from && to < value.from ? to : value.from, to });
  }

  return (
    <div
      role="group"
      aria-label={`${label} date range`}
      className={
        inline
          ? "flex min-w-0 flex-col gap-3 md:flex-row md:flex-wrap md:items-center md:gap-2 md:[&_input~button]:p-[0.1875rem] md:[&_input]:py-[0.3125rem]"
          : "lp-date-strip flex flex-col gap-3 border-b border-line bg-paper/60 px-3 py-2 md:flex-row md:flex-wrap md:items-center md:gap-x-3 md:gap-y-1.5 md:py-1.5 sm:px-4"
      }
    >
      <span
        className="hidden items-center gap-1.5 md:flex text-xs font-semibold uppercase tracking-wide text-ink-soft"
        title={inline ? `${label} date range` : undefined}
      >
        <CalendarRange size={14} aria-hidden="true" />
        {inline ? <span className="sr-only">{label}</span> : label}
      </span>

      <div className="grid min-w-0 grid-cols-2 gap-2.5 md:flex md:flex-wrap md:items-center md:gap-2">
        <div className="flex min-w-0 flex-col gap-1 md:flex-row md:items-center md:gap-2">
          <span className={`text-xs font-medium text-ink-soft ${inline ? "md:hidden" : ""}`}>From</span>
          <div className={`w-full ${inline ? "md:w-[8.5rem]" : "md:w-[9.75rem]"}`}>
            <DateInput value={value.from} onChange={setFrom} ariaLabel="From date" placeholder={inline ? "From date" : "Any date"} />
          </div>
        </div>
        <ArrowRight size={14} className="hidden text-ink-soft md:block" aria-hidden="true" />
        <div className="flex min-w-0 flex-col gap-1 md:flex-row md:items-center md:gap-2">
          <span className={`text-xs font-medium text-ink-soft ${inline ? "md:hidden" : ""}`}>To</span>
          <div className={`w-full ${inline ? "md:w-[8.5rem]" : "md:w-[9.75rem]"}`}>
            <DateInput value={value.to} onChange={setTo} ariaLabel="To date" placeholder={inline ? "To date" : "Any date"} />
          </div>
        </div>
      </div>

      <div className={`-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] md:mx-0 md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden ${inline ? "md:flex-nowrap md:gap-1" : "md:flex-wrap"}`} role="radiogroup" aria-label="Quick date ranges">
        {PRESETS.map((preset) => {
          const selected = active === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(presetRange(preset.id))}
              className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-medium transition active:scale-[0.97] ${
                inline ? "md:px-2.5 md:py-[0.4375rem]" : "md:px-3 md:py-1"
              } ${
                selected
                  ? "border-ink bg-ink text-white shadow-sm"
                  : "border-line bg-surface text-fg hover:border-slate hover:bg-paper"
              }`}
            >
              {preset.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

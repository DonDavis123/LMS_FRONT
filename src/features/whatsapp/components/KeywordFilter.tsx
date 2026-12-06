"use client";

import { Tag } from "lucide-react";
import type { InboxKeyword } from "@/features/whatsapp/types/whatsapp.types";

interface KeywordFilterProps {
  options: InboxKeyword[];
  /** The picked keyword, or "" for all chats. */
  value: string;
  onChange: (keyword: string) => void;
}

/**
 * Keyword strip shown under the date strip. One keyword at a time; clicking
 * the picked chip again (or "All") clears it. Renders nothing without options.
 */
export default function KeywordFilter({ options, value, onChange }: KeywordFilterProps) {
  if (options.length === 0) return null;

  const chips = [{ keyword: "", label: "All" }, ...options.map((o) => ({ keyword: o.keyword, label: o.keyword }))];

  return (
    <div
      role="group"
      aria-label="Keyword filter"
      className="lp-date-strip flex flex-col gap-2 border-b border-line bg-paper/60 px-3 py-2 md:flex-row md:flex-wrap md:items-center md:gap-x-3 md:gap-y-1.5 md:py-1.5 sm:px-4"
    >
      <span className="hidden items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-ink-soft md:flex">
        <Tag size={14} aria-hidden="true" />
        Keyword
      </span>
      <div
        className="-mx-1 flex items-center gap-1.5 overflow-x-auto px-1 pb-0.5 [scrollbar-width:none] md:mx-0 md:flex-wrap md:overflow-visible md:px-0 md:pb-0 [&::-webkit-scrollbar]:hidden"
        role="radiogroup"
        aria-label="Keywords"
      >
        {chips.map((chip) => {
          const selected = value.toLowerCase() === chip.keyword.toLowerCase();
          return (
            <button
              key={chip.keyword || "__all"}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(selected ? "" : chip.keyword)}
              className={`shrink-0 rounded-full border px-3.5 py-2 text-xs font-medium transition active:scale-[0.97] md:px-3 md:py-1 ${
                selected
                  ? "border-ink bg-ink text-white shadow-sm"
                  : "border-line bg-surface text-fg hover:border-slate hover:bg-paper"
              }`}
            >
              {chip.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

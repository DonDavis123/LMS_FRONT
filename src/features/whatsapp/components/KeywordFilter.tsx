"use client";

import { useRef, useState } from "react";
import { Check, SlidersHorizontal, X } from "lucide-react";
import FloatingPopover from "@/shared/components/FloatingPopover";
import type { InboxKeyword } from "@/features/whatsapp/types/whatsapp.types";

interface KeywordFilterProps {
  options: InboxKeyword[];
  /** The picked keyword, or "" for all chats. */
  value: string;
  onChange: (keyword: string) => void;
}

/**
 * "Add filter" button for the date strip, styled like the leads filter button.
 * It opens a list of keywords; picking one applies it at once and shows it as
 * a removable chip. One keyword at a time; picking it again clears it.
 * Renders nothing without options.
 */
export default function KeywordFilter({ options, value, onChange }: KeywordFilterProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  if (options.length === 0) return null;

  const picked = value.toLowerCase();

  function pick(keyword: string) {
    onChange(keyword.toLowerCase() === picked ? "" : keyword);
    setIsOpen(false);
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {value && (
        <span className="flex items-center gap-1.5 rounded-full border border-slate-light bg-slate-light/60 px-3 py-1.5 text-xs font-medium text-slate shadow-sm">
          {value}
          <button
            type="button"
            onClick={() => onChange("")}
            aria-label={`Remove ${value} filter`}
            className="rounded-full p-0.5 text-slate/70 transition hover:bg-surface hover:text-danger"
          >
            <X size={12} />
          </button>
        </span>
      )}

      <button
        ref={triggerRef}
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-expanded={isOpen}
        aria-haspopup="dialog"
        className={`flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition ${
          isOpen
            ? "border-ink bg-ink text-white shadow-sm"
            : "border-dashed border-line text-ink-soft hover:border-slate hover:text-slate"
        }`}
      >
        <SlidersHorizontal size={13} />
        Add filter
      </button>

      {isOpen && (
        <FloatingPopover
          anchorRef={triggerRef}
          onClose={() => setIsOpen(false)}
          width={280}
          ariaLabel="Keyword filter"
          zIndex={100}
        >
          <div className="mb-2 flex items-center justify-between">
            <p className="text-sm font-semibold text-fg">Keyword</p>
            {value && (
              <button
                type="button"
                onClick={() => pick(value)}
                className="text-xs font-medium text-ink-soft transition hover:text-danger"
              >
                Clear
              </button>
            )}
          </div>
          <div className="flex max-h-60 flex-wrap gap-1.5 overflow-y-auto" role="radiogroup" aria-label="Keywords">
            {options.map((option) => {
              const selected = option.keyword.toLowerCase() === picked;
              return (
                <button
                  key={option.keyword}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => pick(option.keyword)}
                  className={`flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition active:scale-[0.97] ${
                    selected
                      ? "border-ink bg-ink text-white shadow-sm"
                      : "border-line bg-surface text-fg hover:border-slate hover:bg-paper"
                  }`}
                >
                  {selected && <Check size={12} aria-hidden="true" />}
                  {option.keyword}
                </button>
              );
            })}
          </div>
        </FloatingPopover>
      )}
    </div>
  );
}

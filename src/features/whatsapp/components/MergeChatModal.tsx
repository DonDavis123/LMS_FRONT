"use client";

import { useEffect, useState, type FormEvent } from "react";
import Modal from "@/shared/components/Modal";
import Spinner from "@/shared/components/Spinner";
import { extractApiError } from "@/shared/utils/apiError";
import { LeadService } from "@/features/leads/services/LeadService";
import type { Lead } from "@/features/leads/types/lead.types";
import { WhatsAppService } from "@/features/whatsapp/services/WhatsAppService";
import type { InboxRow } from "@/features/whatsapp/types/whatsapp.types";

interface MergeChatModalProps {
  chat: InboxRow;
  /** A lead to start with (e.g. the one the server matched). */
  initialLead?: { id: string; name: string } | null;
  onClose: () => void;
  onMerged: (leadName: string) => void;
}

const SEARCH_DEBOUNCE_MS = 300;
const RESULT_LIMIT = 10;

/** Pick an existing lead and add this chat's message to it. */
export default function MergeChatModal({ chat, initialLead = null, onClose, onMerged }: MergeChatModalProps) {
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(initialLead);
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<Lead[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const text = query.trim();
    if (!text) {
      setResults([]);
      setSearchError(null);
      setIsSearching(false);
      return;
    }

    let cancelled = false;
    setIsSearching(true);
    const timer = window.setTimeout(() => {
      LeadService.getLeadsPage({ page: 1, page_size: RESULT_LIMIT, search: text })
        .then((data) => {
          if (cancelled) return;
          setResults(data.results);
          setSearchError(null);
        })
        .catch((err: unknown) => {
          if (!cancelled) setSearchError(extractApiError(err, "Couldn't search leads."));
        })
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    }, SEARCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [query]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSaving) return;
    if (!selected) {
      setError("Choose the lead to merge into.");
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await WhatsAppService.mergeChat(chat.id, selected.id);
      onMerged(selected.name);
    } catch (err) {
      setError(extractApiError(err, "Couldn't merge this chat. Try again."));
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal isOpen onClose={() => (isSaving ? undefined : onClose())} maxWidthClass="max-w-lg" ariaLabelledBy="wa-merge-title">
      <form onSubmit={(event) => void handleSubmit(event)} noValidate className="flex min-h-0 flex-col">
        <div className="border-b border-line px-5 py-4 pr-12">
          <h2 id="wa-merge-title" className="font-serif text-lg text-fg">
            Merge into an existing lead
          </h2>
          <p className="text-sm text-ink-soft">
            Only this chat&apos;s message is appended to the lead. Its status, notes and owner stay untouched.
          </p>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <p className="mb-1 text-xs font-medium text-ink-soft">First message from {chat.phone}</p>
            <p className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-line bg-paper/60 px-3 py-2 text-sm text-fg">
              {chat.first_message || "—"}
            </p>
          </div>

          {selected && (
            <div className="flex items-center justify-between gap-3 rounded-md border border-slate bg-slate-light px-3 py-2 text-sm">
              <span className="min-w-0 truncate font-medium text-fg">{selected.name || "(No name)"}</span>
              <button
                type="button"
                onClick={() => setSelected(null)}
                disabled={isSaving}
                className="shrink-0 text-xs font-medium text-slate hover:underline disabled:opacity-60"
              >
                Change
              </button>
            </div>
          )}

          {!selected && (
            <div>
              <label htmlFor="wa-merge-search" className="mb-1.5 block text-sm font-medium text-fg">
                Find a lead
              </label>
              <input
                id="wa-merge-search"
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Search name, email or company"
                maxLength={100}
                autoComplete="off"
                autoFocus
                className="w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-base text-fg shadow-sm outline-none transition focus:border-slate focus:ring-4 focus:ring-slate/15 sm:text-sm"
              />

              <div className="mt-2 min-h-[3rem] overflow-hidden rounded-md border border-line">
                {isSearching ? (
                  <div className="flex items-center gap-2 px-3 py-3 text-sm text-ink-soft">
                    <Spinner size="sm" />
                    Searching…
                  </div>
                ) : searchError ? (
                  <p className="px-3 py-3 text-sm text-danger">{searchError}</p>
                ) : !query.trim() ? (
                  <p className="px-3 py-3 text-sm text-ink-soft">Type to search your leads.</p>
                ) : results.length === 0 ? (
                  <p className="px-3 py-3 text-sm text-ink-soft">No leads match your search.</p>
                ) : (
                  <ul className="max-h-56 divide-y divide-line overflow-y-auto">
                    {results.map((lead) => (
                      <li key={lead.id}>
                        <button
                          type="button"
                          onClick={() => {
                            setSelected({ id: lead.id, name: lead.name });
                            setError(null);
                          }}
                          className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left hover:bg-paper"
                        >
                          <span className="min-w-0">
                            <span className="block truncate text-sm font-medium text-fg">{lead.name || "(No name)"}</span>
                            <span className="block truncate text-xs text-ink-soft">
                              {[lead.phone, lead.email].filter(Boolean).join(" · ") || "No phone or email"}
                            </span>
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper disabled:cursor-not-allowed disabled:opacity-60"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={isSaving || !selected}
            className="flex items-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving && <Spinner size="sm" className="border-white/30 border-t-white" />}
            Merge
          </button>
        </div>
      </form>
    </Modal>
  );
}

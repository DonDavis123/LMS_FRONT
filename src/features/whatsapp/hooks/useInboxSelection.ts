"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { BulkAction, BulkFilters, BulkSelection } from "@/features/whatsapp/types/whatsapp.types";

interface UseInboxSelectionOptions {
  /** Selection only exists on the Pending tab. */
  enabled: boolean;
  /** Ids of the rows on the visible page. */
  pageIds: string[];
  /** How many pending chats match the current search/filters (all pages). */
  total: number;
  /** The list's own search and filters; "select all matching" is built from them. */
  filters: BulkFilters;
  /** Changes whenever the tab, search, a filter or the page size changes; the selection resets. */
  resetKey: string;
}

export interface InboxSelection {
  /** Count the next action would cover: ticked rows, or total minus excluded when matching. */
  selectedCount: number;
  /** The selection means "every pending chat matching the filters". */
  allMatching: boolean;
  /** Every row on this page is selected. */
  pageSelected: boolean;
  /** Some, but not all, rows on this page are selected. */
  pagePartlySelected: boolean;
  total: number;
  isSelected: (id: string) => boolean;
  toggleRow: (id: string) => void;
  togglePage: () => void;
  selectAllMatching: () => void;
  clear: () => void;
  buildSelection: (action: BulkAction) => BulkSelection;
}

/**
 * Selection for the WhatsApp inbox bulk bar. Same shape as `useBulkMail`:
 * ticked ids, plus a Gmail-style "all N matching" mode in which unticking a
 * row adds it to an excluded list instead of removing it from the selection.
 */
export function useInboxSelection({
  enabled,
  pageIds,
  total,
  filters,
  resetKey,
}: UseInboxSelectionOptions): InboxSelection {
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [allMatching, setAllMatching] = useState(false);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(() => new Set());

  const clear = useCallback(() => {
    setSelectedIds(new Set());
    setAllMatching(false);
    setExcludedIds(new Set());
  }, []);

  // A new tab, search, filter or page size means a different set of chats.
  useEffect(() => {
    clear();
  }, [resetKey, enabled, clear]);

  const isSelected = useCallback(
    (id: string) => (allMatching ? !excludedIds.has(id) : selectedIds.has(id)),
    [allMatching, excludedIds, selectedIds],
  );

  const toggleRow = useCallback(
    (id: string) => {
      if (allMatching) {
        setExcludedIds((current) => {
          const next = new Set(current);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
        return;
      }
      setSelectedIds((current) => {
        const next = new Set(current);
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return next;
      });
    },
    [allMatching],
  );

  const pageSelected = pageIds.length > 0 && pageIds.every(isSelected);
  const pagePartlySelected = !pageSelected && pageIds.some(isSelected);

  const togglePage = useCallback(() => {
    if (pageIds.length === 0) return;
    const setter = allMatching ? setExcludedIds : setSelectedIds;
    // While matching, "selected" means "not excluded", so the sets work the other way round.
    const addToSet = allMatching ? pageSelected : !pageSelected;
    setter((current) => {
      const next = new Set(current);
      for (const id of pageIds) {
        if (addToSet) next.add(id);
        else next.delete(id);
      }
      return next;
    });
  }, [allMatching, pageIds, pageSelected]);

  const selectAllMatching = useCallback(() => {
    setAllMatching(true);
    setExcludedIds(new Set());
  }, []);

  const selectedCount = enabled
    ? allMatching
      ? Math.max(0, total - excludedIds.size)
      : selectedIds.size
    : 0;

  const { search, date_from, date_to, possible_duplicate, keyword } = filters;

  const buildSelection = useCallback(
    (action: BulkAction): BulkSelection => {
      if (!allMatching) return { action, ids: Array.from(selectedIds) };
      const matching: BulkFilters = {};
      const trimmed = search?.trim();
      if (trimmed) matching.search = trimmed;
      if (date_from) matching.date_from = date_from;
      if (date_to) matching.date_to = date_to;
      if (possible_duplicate) matching.possible_duplicate = true;
      if (keyword) matching.keyword = keyword;
      return {
        action,
        select_all_matching: true,
        filters: matching,
        excluded_ids: Array.from(excludedIds),
      };
    },
    [allMatching, selectedIds, excludedIds, search, date_from, date_to, possible_duplicate, keyword],
  );

  return useMemo(
    () => ({
      selectedCount,
      allMatching,
      pageSelected,
      pagePartlySelected,
      total,
      isSelected,
      toggleRow,
      togglePage,
      selectAllMatching,
      clear,
      buildSelection,
    }),
    [
      selectedCount,
      allMatching,
      pageSelected,
      pagePartlySelected,
      total,
      isSelected,
      toggleRow,
      togglePage,
      selectAllMatching,
      clear,
      buildSelection,
    ],
  );
}

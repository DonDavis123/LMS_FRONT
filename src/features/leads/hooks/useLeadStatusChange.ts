"use client";

import { useCallback, useRef, useState } from "react";
import { LeadService } from "@/features/leads/services/LeadService";
import type { Lead, LeadStatus, UpdateLeadPayload } from "@/features/leads/types/lead.types";
import { localValueToIso } from "@/features/leads/utils/followUpPresets";
import { extractApiError } from "@/shared/utils/apiError";
import { isoToLocalInputValue } from "@/shared/utils/dateTime";
import { notifyError, notifySuccess } from "@/shared/utils/notify";

/** "change": the user picked a different status. "edit": the follow-up of the current status is being edited. */
export type StatusChangeMode = "change" | "edit";

interface StatusChangeTarget {
  lead: Lead;
  status: LeadStatus;
  mode: StatusChangeMode;
}

/** What the modal hands back: the trimmed-or-raw note and the local `YYYY-MM-DDTHH:mm` date ("" when none). */
export interface StatusChangeValues {
  note: string;
  dueLocal: string;
}

const SAVE_FAILED = "Couldn't update the lead status. Try again.";

/**
 * Builds the PATCH body. When the status changes, empty values are left out
 * (the backend starts the new status with a clean follow-up). When only the
 * follow-up of the current status is edited, only what changed is sent, and a
 * cleared field is sent as null so the backend removes it.
 */
function buildPayload(target: StatusChangeTarget, values: StatusChangeValues): UpdateLeadPayload {
  const payload: UpdateLeadPayload = { lead_status: target.status };
  const note = values.note.trim();
  const dueIso = values.dueLocal ? localValueToIso(values.dueLocal) : null;

  if (target.mode === "edit") {
    if (note !== (target.lead.status_follow_up_note ?? "").trim()) payload.status_note = note || null;
    if (values.dueLocal !== isoToLocalInputValue(target.lead.status_follow_up_due_at)) payload.next_due_date = dueIso;
    return payload;
  }

  if (note) payload.status_note = note;
  if (dueIso) payload.next_due_date = dueIso;
  return payload;
}

/**
 * One implementation of "change a lead's status with a note and next due
 * date", shared by the lead list and the lead detail page. Owns which status
 * was requested, whether the dialog is open, and the save itself; render
 * `LeadStatusChangeModal` with the returned object.
 *
 * `onChanged` receives the freshly fetched lead after a successful save.
 */
export function useLeadStatusChange({ onChanged }: { onChanged: (lead: Lead) => void }) {
  const [target, setTarget] = useState<StatusChangeTarget | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  // State updates are async, so a fast double click needs a synchronous guard.
  const savingRef = useRef(false);
  const openerRef = useRef<HTMLElement | null>(null);

  const open = useCallback((next: StatusChangeTarget) => {
    if (savingRef.current) return;
    const active = document.activeElement;
    openerRef.current = active instanceof HTMLElement && active !== document.body ? active : null;
    setTarget(next);
  }, []);

  const finish = useCallback(() => {
    const opener = openerRef.current;
    openerRef.current = null;
    setTarget(null);
    if (opener) {
      window.requestAnimationFrame(() => {
        if (opener.isConnected) opener.focus();
      });
    }
  }, []);

  /** Ignored while a save is running so the request is never orphaned. */
  const close = useCallback(() => {
    if (!savingRef.current) finish();
  }, [finish]);

  /** Opens the dialog for a different status. Picking the lead's current status does nothing. */
  const requestChange = useCallback(
    (lead: Lead, status: LeadStatus) => {
      if (status === lead.lead_status) return;
      open({ lead, status, mode: "change" });
    },
    [open],
  );

  /** Opens the dialog for the lead's current status, to edit its note and due date. */
  const requestEdit = useCallback(
    (lead: Lead) => open({ lead, status: lead.lead_status, mode: "edit" }),
    [open],
  );

  /** Saves. Resolves to an error message to show inside the dialog, or null on success. */
  const submit = useCallback(
    async (values: StatusChangeValues): Promise<string | null> => {
      if (!target || savingRef.current) return null;

      const payload = buildPayload(target, values);
      if (target.mode === "edit" && payload.status_note === undefined && payload.next_due_date === undefined) {
        finish();
        return null;
      }

      savingRef.current = true;
      setIsSaving(true);
      try {
        await LeadService.updateLead(target.lead.id, payload);
      } catch (error) {
        savingRef.current = false;
        setIsSaving(false);
        return extractApiError(error, SAVE_FAILED);
      }

      try {
        onChanged(await LeadService.getLead(target.lead.id));
        notifySuccess(target.mode === "edit" ? "Follow-up updated" : `Status changed to ${target.status}`);
      } catch {
        notifyError("The status was saved, but the lead couldn't be refreshed. Reload the page.");
      } finally {
        savingRef.current = false;
        setIsSaving(false);
        finish();
      }
      return null;
    },
    [target, onChanged, finish],
  );

  return {
    target,
    isSaving,
    requestChange,
    requestEdit,
    submit,
    close,
    /** The lead whose status is being saved right now (for a per-row spinner). */
    savingLeadId: isSaving ? (target?.lead.id ?? null) : null,
    /** The status being saved right now (for the pipeline's pending state). */
    pendingStatus: isSaving ? (target?.status ?? null) : null,
  };
}

export type LeadStatusChange = ReturnType<typeof useLeadStatusChange>;

"use client";

import { useEffect, useState } from "react";
import { WhatsAppService } from "@/features/whatsapp/services/WhatsAppService";

/** Fired after any inbox action so the sidebar badge refreshes at once. */
const WHATSAPP_CHANGED_EVENT = "whatsapp:changed";
const REFRESH_INTERVAL_MS = 60_000;

export function notifyWhatsAppChanged(): void {
  if (typeof window !== "undefined") window.dispatchEvent(new Event(WHATSAPP_CHANGED_EVENT));
}

/** Fired when a sync has just put new chats in the inbox (from the notification bell). */
const WHATSAPP_NEW_LEADS_EVENT = "whatsapp:new-leads";

/**
 * Tell the rest of the app that new WhatsApp leads arrived: the sidebar badge
 * recounts at once and an open inbox reloads its list.
 */
export function notifyWhatsAppNewLeads(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(WHATSAPP_NEW_LEADS_EVENT));
  notifyWhatsAppChanged();
}

/** Subscribe to {@link notifyWhatsAppNewLeads}. Returns the unsubscribe function. */
export function onWhatsAppNewLeads(handler: () => void): () => void {
  window.addEventListener(WHATSAPP_NEW_LEADS_EVENT, handler);
  return () => window.removeEventListener(WHATSAPP_NEW_LEADS_EVENT, handler);
}

interface WhatsAppStatus {
  /** The feature is on for the company (the sidebar link is shown only then). */
  isEnabled: boolean;
  /** Chats waiting for review. */
  pending: number;
}

/**
 * Whether WhatsApp is enabled and how many chats are pending. Pass `active`
 * false (non-superadmins) and nothing is requested.
 */
export function useWhatsAppStatus(active: boolean): WhatsAppStatus {
  const [isEnabled, setIsEnabled] = useState(false);
  const [pending, setPending] = useState(0);

  useEffect(() => {
    if (!active) return;
    let cancelled = false;

    async function load() {
      try {
        const connection = await WhatsAppService.getConnection();
        if (cancelled) return;
        if (!connection.is_enabled) {
          setIsEnabled(false);
          setPending(0);
          return;
        }
        setIsEnabled(true);
        const counts = await WhatsAppService.getInboxSummary();
        if (!cancelled && typeof counts?.pending === "number") setPending(counts.pending);
      } catch {
        /* the sidebar keeps what it has; the next refresh corrects it */
      }
    }

    void load();
    const onChanged = () => void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void load();
    }, REFRESH_INTERVAL_MS);
    window.addEventListener(WHATSAPP_CHANGED_EVENT, onChanged);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      window.removeEventListener(WHATSAPP_CHANGED_EVENT, onChanged);
    };
  }, [active]);

  return { isEnabled: active && isEnabled, pending: active ? pending : 0 };
}

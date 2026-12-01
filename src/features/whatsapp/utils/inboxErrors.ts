import { extractApiError } from "@/shared/utils/apiError";
import type { MatchedRecord } from "@/features/whatsapp/types/whatsapp.types";

export interface InboxActionError {
  status: number | null;
  message: string;
  /** "CLIENT_EXISTS" | "LEAD_EXISTS" on an approve conflict. */
  code: string | null;
  matched: MatchedRecord | null;
}

/** Reads the server's message plus the conflict details of a 409 on approve. */
export function readInboxError(error: unknown, fallback: string): InboxActionError {
  const response = (error as { response?: { status?: number; data?: unknown } } | null)?.response;
  const data = response?.data;
  const record = data && typeof data === "object" ? (data as Record<string, unknown>) : {};
  const matchedRaw = record.matched_record;
  let matched: MatchedRecord | null = null;
  if (matchedRaw && typeof matchedRaw === "object") {
    const item = matchedRaw as Record<string, unknown>;
    if (
      typeof item.id === "string" &&
      (item.type === "lead" || item.type === "contact" || item.type === "account")
    ) {
      matched = { type: item.type, id: item.id, name: typeof item.name === "string" ? item.name : "" };
    }
  }
  return {
    status: typeof response?.status === "number" ? response.status : null,
    message: extractApiError(error, fallback),
    code: typeof record.code === "string" ? record.code : null,
    matched,
  };
}

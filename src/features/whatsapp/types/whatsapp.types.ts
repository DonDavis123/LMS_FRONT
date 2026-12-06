import type { PaginationMeta } from "@/shared/types/pagination";

// Mirrors the backend WhatsApp integration (/api/whatsapp/… and
// /api/platform/companies/{id}/whatsapp/…).

export type WhatsAppAssignmentMode = "SINGLE_OWNER" | "ROTATION";

export type WhatsAppSyncStatus = "SUCCESS" | "PARTIAL" | "FAILED" | "PREVIEW";

/** `""` = the connection has never synced. */
export type WhatsAppLastSyncStatus = "" | WhatsAppSyncStatus;

export interface WhatsAppOwner {
  id: string;
  name: string;
  position: number;
}

export interface WhatsAppConnection {
  is_enabled: boolean;
  is_paused: boolean;
  /** Enabled and not paused. */
  is_running: boolean;
  whatsapp_number: string;
  has_key: boolean;
  lead_source: string;
  default_status: string;
  assignment_mode: WhatsAppAssignmentMode;
  single_owner: WhatsAppOwner | null;
  rotation_owners: WhatsAppOwner[];
  /** An owner is set, so imported chats can be approved. */
  is_configured: boolean;
  name_prefix: string;
  next_lead_number: number;
  first_import_confirmed_at: string | null;
  last_sync_at: string | null;
  last_sync_status: WhatsAppLastSyncStatus;
  last_sync_summary: Record<string, unknown>;
  created_at: string;
  updated_at: string;
}

/** What the company's superadmin sees (no provider URL). */
export type CompanyConnection = WhatsAppConnection;

/** What the platform operator sees. */
export interface OperatorConnection extends WhatsAppConnection {
  provider_base_url: string;
}

/** PUT /platform/companies/{id}/whatsapp/ — any subset. `api_key` only while no key exists. */
export interface UpdateOperatorConnectionPayload {
  provider_base_url?: string;
  whatsapp_number?: string;
  is_enabled?: boolean;
  api_key?: string;
}

export interface TestConnectionResult {
  ok: boolean;
  total_chats: number | null;
  message: string;
}

/** PUT /whatsapp/connection/ — any subset. `is_paused` is refused while the feature is off. */
export interface UpdateConnectionPayload {
  is_paused?: boolean;
  lead_source?: string;
  name_prefix?: string;
  default_status?: string;
  assignment_mode?: WhatsAppAssignmentMode;
  single_owner_id?: string | null;
  /** Ordered; the order is the rotation order. */
  rotation_owner_ids?: string[];
}

export interface SyncLog {
  id: string;
  started_at: string;
  finished_at: string | null;
  status: WhatsAppSyncStatus;
  found: number;
  created: number;
  updated: number;
  skipped_clients: number;
  possible_merges: number;
  failed: number;
  error_message: string;
}

export interface FirstImportPreview {
  found: number;
  would_create: number;
  clients: number;
  possible_merges: number;
  invalid: number;
  generated_at: string;
}

/* ── Inbox ─────────────────────────────────────────────────────────── */

export type InboxState = "pending" | "approved" | "rejected" | "merged" | "client";

export type RejectReason = "JOB_APPLICANT" | "SPAM" | "NOT_INTERESTED" | "OTHER";

export interface MatchedRecord {
  type: "lead" | "contact" | "account";
  id: string;
  name: string;
}

export interface InboxUserRef {
  id: string;
  name: string;
}

export interface InboxRow {
  id: string;
  /** E.164, e.g. "+919876543210". */
  phone: string;
  first_message: string;
  first_message_at: string | null;
  last_message: string;
  last_message_at: string | null;
  temp_name: string;
  number: string;
  state: InboxState;
  possible_duplicate: boolean;
  matched_record: MatchedRecord | null;
  lead: InboxUserRef | null;
  reject_reason: RejectReason | "" | null;
  reject_note: string;
  reviewed_by: InboxUserRef | null;
  reviewed_at: string | null;
  batch_id: string | null;
}

export type InboxCounts = Record<InboxState, number>;

export interface InboxResponse {
  results: InboxRow[];
  pagination: PaginationMeta;
  counts: InboxCounts;
}

export interface InboxQuery {
  state: InboxState;
  search?: string;
  page?: number;
  page_size?: number;
  date_from?: string;
  date_to?: string;
  possible_duplicate?: boolean;
  /** A keyword from GET /whatsapp/inbox/keywords/. */
  keyword?: string;
}

/** One option of the keyword filter. */
export interface InboxKeyword {
  keyword: string;
  conversations: number;
  last_matched_at: string | null;
}

export interface ApproveChatPayload {
  name?: string;
  owner_id?: string;
  lead_status?: string;
  lead_source?: string;
}

export interface RejectChatPayload {
  reason: RejectReason;
  note?: string;
}

export interface ChatResult {
  chat: InboxRow;
}

export interface ApproveChatResult extends ChatResult {
  lead: InboxUserRef;
}

/* ── Bulk approve / reject ─────────────────────────────────────────── */

export type BulkAction = "approve" | "reject";

export interface BulkFilters {
  search?: string;
  date_from?: string;
  date_to?: string;
  possible_duplicate?: boolean;
  keyword?: string;
}

/** Either explicit ids, or "every pending chat matching the filters" minus the excluded ones. */
export type BulkSelection =
  | { action: BulkAction; ids: string[] }
  | {
      action: BulkAction;
      select_all_matching: true;
      filters: BulkFilters;
      excluded_ids: string[];
    };

export interface BulkPreview {
  total_matched: number;
  actionable: number;
  will_create: number;
  possible_duplicates_skipped: number;
  skipped_clients: number;
  skipped_not_pending: number;
  over_cap: boolean;
  cap: number;
}

export interface BulkApproveSettings {
  owner_id?: string;
  use_default_assignment?: boolean;
  lead_status?: string;
  lead_source?: string;
}

export interface BulkRejectSettings {
  reason: RejectReason;
  note?: string;
}

export type BulkExecutePayload = BulkSelection &
  (BulkApproveSettings | BulkRejectSettings) & { confirm_count: number };

export interface BulkFailure {
  chat_id: string;
  reason: string;
}

export interface BulkExecuteResult {
  batch_id: string;
  created: number;
  rejected: number;
  possible_duplicates_skipped: number;
  clients_skipped: number;
  failed: number;
  failures: BulkFailure[];
}

export interface BulkNotUndone {
  lead_id: string;
  chat_id: string;
  reason: string;
}

export interface BulkUndoResult {
  undone: number;
  not_undone: BulkNotUndone[];
}

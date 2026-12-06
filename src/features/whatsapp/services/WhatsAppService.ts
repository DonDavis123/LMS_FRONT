import { apiClient } from "@/infrastructure/api/client";
import type {
  ApproveChatPayload,
  ApproveChatResult,
  BulkExecutePayload,
  BulkExecuteResult,
  BulkPreview,
  BulkSelection,
  BulkUndoResult,
  ChatResult,
  CompanyConnection,
  FirstImportPreview,
  InboxCounts,
  InboxKeyword,
  InboxQuery,
  InboxResponse,
  OperatorConnection,
  RejectChatPayload,
  SyncLog,
  TestConnectionResult,
  UpdateConnectionPayload,
  UpdateOperatorConnectionPayload,
} from "@/features/whatsapp/types/whatsapp.types";

const WHATSAPP = "/whatsapp";

function operatorUrl(companyId: string): string {
  return `/platform/companies/${companyId}/whatsapp/`;
}

/**
 * WhatsApp integration API. The backend owns every rule; errors propagate so
 * callers can show the server's own `detail` through `extractApiError`.
 * Edits use PUT (not PATCH).
 */
export const WhatsAppService = {
  /* ── Platform operator ─────────────────────────────────────────── */

  /** GET /platform/companies/{companyId}/whatsapp/ */
  async getOperatorConnection(companyId: string): Promise<OperatorConnection> {
    const { data } = await apiClient.get<OperatorConnection>(operatorUrl(companyId));
    return data;
  },

  /** PUT /platform/companies/{companyId}/whatsapp/ — `api_key` only while the company has no key. */
  async updateOperatorConnection(
    companyId: string,
    payload: UpdateOperatorConnectionPayload,
  ): Promise<OperatorConnection> {
    const { data } = await apiClient.put<OperatorConnection>(operatorUrl(companyId), payload);
    return data;
  },

  /** POST /platform/companies/{companyId}/whatsapp/rotate-key/ — replaces an existing key. */
  async rotateOperatorKey(companyId: string, apiKey: string): Promise<OperatorConnection> {
    const { data } = await apiClient.post<OperatorConnection>(`${operatorUrl(companyId)}rotate-key/`, {
      api_key: apiKey,
    });
    return data;
  },

  /** POST /platform/companies/{companyId}/whatsapp/test/ */
  async testOperatorConnection(companyId: string): Promise<TestConnectionResult> {
    const { data } = await apiClient.post<TestConnectionResult>(`${operatorUrl(companyId)}test/`);
    return data;
  },

  /* ── Company superadmin ────────────────────────────────────────── */

  /** GET /whatsapp/connection/ — works even while the feature is off. */
  async getConnection(): Promise<CompanyConnection> {
    const { data } = await apiClient.get<CompanyConnection>(`${WHATSAPP}/connection/`);
    return data;
  },

  /** PUT /whatsapp/connection/ — send only the changed fields. */
  async updateConnection(payload: UpdateConnectionPayload): Promise<CompanyConnection> {
    const { data } = await apiClient.put<CompanyConnection>(`${WHATSAPP}/connection/`, payload);
    return data;
  },

  /** GET /whatsapp/sync-logs/ — newest first. */
  async getSyncLogs(): Promise<SyncLog[]> {
    const { data } = await apiClient.get<SyncLog[]>(`${WHATSAPP}/sync-logs/`);
    if (!Array.isArray(data)) throw new Error("Invalid sync logs response from the server.");
    return data;
  },

  /** POST /whatsapp/sync-now/ — 409 if a sync is running; PREVIEW status while the first import is unconfirmed. */
  async syncNow(): Promise<SyncLog> {
    const { data } = await apiClient.post<SyncLog>(`${WHATSAPP}/sync-now/`);
    return data;
  },

  /** GET /whatsapp/first-import/preview/ — 409 once the import is confirmed. */
  async getFirstImportPreview(): Promise<FirstImportPreview> {
    const { data } = await apiClient.get<FirstImportPreview>(`${WHATSAPP}/first-import/preview/`);
    return data;
  },

  /** POST /whatsapp/first-import/confirm/ */
  async confirmFirstImport(): Promise<SyncLog> {
    const { data } = await apiClient.post<SyncLog>(`${WHATSAPP}/first-import/confirm/`);
    return data;
  },

  /* ── Inbox ─────────────────────────────────────────────────────── */

  /** GET /whatsapp/inbox/ — 403 {detail} while the feature is off. */
  async getInbox(query: InboxQuery): Promise<InboxResponse> {
    const params: Record<string, string | number | boolean> = { state: query.state };
    const search = query.search?.trim();
    if (search) params.search = search;
    if (query.page) params.page = query.page;
    if (query.page_size) params.page_size = query.page_size;
    if (query.date_from) params.date_from = query.date_from;
    if (query.date_to) params.date_to = query.date_to;
    if (query.possible_duplicate) params.possible_duplicate = true;
    const keyword = query.keyword?.trim();
    if (keyword) params.keyword = keyword;

    const { data } = await apiClient.get<InboxResponse>(`${WHATSAPP}/inbox/`, { params });
    if (!data || !Array.isArray(data.results) || !data.pagination || !data.counts) {
      throw new Error("Invalid inbox response from the server.");
    }
    return data;
  },

  /** GET /whatsapp/inbox/keywords/ — the options of the keyword filter. 503 when the keyword service is not set up. */
  async getInboxKeywords(): Promise<InboxKeyword[]> {
    const { data } = await apiClient.get<{ results: InboxKeyword[] }>(`${WHATSAPP}/inbox/keywords/`);
    if (!data || !Array.isArray(data.results)) throw new Error("Invalid keyword response from the server.");
    return data.results;
  },

  /** GET /whatsapp/inbox/summary/ — the counts per state. */
  async getInboxSummary(): Promise<InboxCounts> {
    const { data } = await apiClient.get<InboxCounts>(`${WHATSAPP}/inbox/summary/`);
    return data;
  },

  /** POST /whatsapp/inbox/{id}/approve/ — 409 may carry `code` and `matched_record`. */
  async approveChat(id: string, payload: ApproveChatPayload): Promise<ApproveChatResult> {
    const { data } = await apiClient.post<ApproveChatResult>(`${WHATSAPP}/inbox/${id}/approve/`, payload);
    return data;
  },

  /** POST /whatsapp/inbox/{id}/reject/ */
  async rejectChat(id: string, payload: RejectChatPayload): Promise<ChatResult> {
    const { data } = await apiClient.post<ChatResult>(`${WHATSAPP}/inbox/${id}/reject/`, payload);
    return data;
  },

  /** POST /whatsapp/inbox/{id}/merge/ — only the message is appended to the lead. */
  async mergeChat(id: string, leadId: string): Promise<ChatResult> {
    const { data } = await apiClient.post<ChatResult>(`${WHATSAPP}/inbox/${id}/merge/`, { lead_id: leadId });
    return data;
  },

  /** POST /whatsapp/inbox/{id}/restore/ — a rejected chat goes back to pending. */
  async restoreChat(id: string): Promise<ChatResult> {
    const { data } = await apiClient.post<ChatResult>(`${WHATSAPP}/inbox/${id}/restore/`);
    return data;
  },

  /* ── Inbox bulk ────────────────────────────────────────────────── */

  /** POST /whatsapp/inbox/bulk/preview/ — exact counts for a selection; nothing changes. */
  async bulkPreview(selection: BulkSelection): Promise<BulkPreview> {
    const { data } = await apiClient.post<BulkPreview>(`${WHATSAPP}/inbox/bulk/preview/`, selection);
    return data;
  },

  /** POST /whatsapp/inbox/bulk/execute/ — 409 COUNT_CHANGED when the numbers moved; 400 over the cap. */
  async bulkExecute(payload: BulkExecutePayload): Promise<BulkExecuteResult> {
    const { data } = await apiClient.post<BulkExecuteResult>(`${WHATSAPP}/inbox/bulk/execute/`, payload);
    return data;
  },

  /** POST /whatsapp/inbox/bulk/{batchId}/undo/ — 409 if the batch was already undone. */
  async bulkUndo(batchId: string): Promise<BulkUndoResult> {
    const { data } = await apiClient.post<BulkUndoResult>(`${WHATSAPP}/inbox/bulk/${batchId}/undo/`);
    return data;
  },
};

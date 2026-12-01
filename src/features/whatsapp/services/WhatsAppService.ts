import { apiClient } from "@/infrastructure/api/client";
import type {
  CompanyConnection,
  FirstImportPreview,
  OperatorConnection,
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
};

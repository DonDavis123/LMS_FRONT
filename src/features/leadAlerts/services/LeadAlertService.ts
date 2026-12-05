import { apiClient } from "@/infrastructure/api/client";
import type {
  LeadAlertSettings,
  UpdateLeadAlertSettingsPayload,
} from "@/features/leadAlerts/types/leadAlerts.types";

const URL = "/settings/lead-alerts/";

export const LeadAlertService = {
  /** GET /settings/lead-alerts/ — any signed-in company user. */
  async getSettings(): Promise<LeadAlertSettings> {
    const { data } = await apiClient.get<LeadAlertSettings>(URL);
    if (!data || typeof data.no_action_hours !== "number") {
      throw new Error("Invalid lead alert settings response from the server.");
    }
    return { no_action_hours: data.no_action_hours, stale_days: data.stale_days ?? null };
  },

  /** PATCH /settings/lead-alerts/ — admins only (403 otherwise). */
  async updateSettings(payload: UpdateLeadAlertSettingsPayload): Promise<LeadAlertSettings> {
    const { data } = await apiClient.patch<LeadAlertSettings>(URL, payload);
    return { no_action_hours: data.no_action_hours, stale_days: data.stale_days ?? null };
  },
};

// Mirrors the backend `/settings/lead-alerts/` endpoint.

export interface LeadAlertSettings {
  /** Hours a new, untouched lead may wait before its owner is alerted (1 to 720). */
  no_action_hours: number;
  /** Days of silence before a quiet lead is flagged (1 to 365). `null` = reminders off. */
  stale_days: number | null;
}

/** PATCH accepts either key alone. */
export type UpdateLeadAlertSettingsPayload = Partial<LeadAlertSettings>;

export const NO_ACTION_HOURS_MIN = 1;
export const NO_ACTION_HOURS_MAX = 720;
export const STALE_DAYS_MIN = 1;
export const STALE_DAYS_MAX = 365;
export const DEFAULT_STALE_DAYS = 7;
export const HOUR_PRESETS = [12, 24, 48, 72] as const;

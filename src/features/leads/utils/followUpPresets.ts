import { localPartsToIso } from "@/shared/utils/dateTime";

/** Longest status note the backend accepts. */
export const STATUS_NOTE_MAX_LENGTH = 1000;

/** Time of day a follow-up date starts at, matching what `DateTimeInput` picks for a new date. */
export const DEFAULT_FOLLOW_UP_TIME = "09:00";

export type FollowUpPresetId = "tomorrow" | "in-3-days" | "next-week";

/** Which quick-pick chip is active: a preset, the picker edited by hand, or nothing. */
export type FollowUpChoice = FollowUpPresetId | "custom" | null;

export const FOLLOW_UP_PRESETS: readonly { id: FollowUpPresetId; label: string }[] = [
  { id: "tomorrow", label: "Tomorrow" },
  { id: "in-3-days", label: "In 3 days" },
  { id: "next-week", label: "Next week" },
];

const DAYS_AHEAD: Record<FollowUpPresetId, number> = {
  tomorrow: 1,
  "in-3-days": 3,
  "next-week": 7,
};

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const pad = (n: number) => String(n).padStart(2, "0");

/** The preset's date at 9:00 AM, as the local `YYYY-MM-DDTHH:mm` value `DateTimeInput` edits. */
export function presetValue(id: FollowUpPresetId, now: Date = new Date()): string {
  const day = new Date(now.getFullYear(), now.getMonth(), now.getDate() + DAYS_AHEAD[id]);
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}T${DEFAULT_FOLLOW_UP_TIME}`;
}

/** Local `YYYY-MM-DDTHH:mm` -> Date, or null when it is empty or not a real date. */
function parseLocalValue(value: string): Date | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  if (!match) return null;
  const [year, month, day, hour, minute] = match.slice(1).map(Number);
  const date = new Date(year, month - 1, day, hour, minute);
  return date.getMonth() === month - 1 && date.getDate() === day ? date : null;
}

/** True when the local value is before `now`. An empty or invalid value is never "past". */
export function isPastValue(value: string, now: Date = new Date()): boolean {
  const date = parseLocalValue(value);
  return date !== null && date.getTime() < now.getTime();
}

/** Local `YYYY-MM-DDTHH:mm` -> ISO instant for the API, or null when empty or invalid. */
export function localValueToIso(value: string): string | null {
  const [date = "", time] = value.split("T");
  return localPartsToIso(date, time);
}

function calendarDayGap(target: Date, now: Date): number {
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  return Math.round((startOf(target) - startOf(now)) / DAY);
}

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** "in 3 days", "tomorrow", "in 5 hours", "2 days ago". */
export function relativeLabel(target: Date, now: Date = new Date()): string {
  const diff = target.getTime() - now.getTime();
  const future = diff >= 0;
  const wrap = (span: string) => (future ? `in ${span}` : `${span} ago`);
  const abs = Math.abs(diff);

  if (abs < HOUR) return wrap(plural(Math.max(1, Math.round(abs / MINUTE)), "minute"));

  const gap = calendarDayGap(target, now);
  if (gap === 0) return wrap(plural(Math.round(abs / HOUR), "hour"));
  if (gap === 1) return "tomorrow";
  if (gap === -1) return "yesterday";

  const days = Math.abs(gap);
  if (days < 14) return wrap(plural(days, "day"));
  if (days < 60) return wrap(plural(Math.floor(days / 7), "week"));
  return wrap(plural(Math.floor(days / 30), "month"));
}

export interface FollowUpDescription {
  /** "Tue, Dec 8, 2026 at 9:00 AM" */
  when: string;
  /** "in 3 days" */
  relative: string;
  isPast: boolean;
}

/** Readable date plus how far away it is, for the live preview line. Null when there is no valid value. */
export function describeFollowUp(value: string, now: Date = new Date()): FollowUpDescription | null {
  const date = parseLocalValue(value);
  if (!date) return null;
  const day = date.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric" });
  const time = date.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  return {
    when: `${day} at ${time}`,
    relative: relativeLabel(date, now),
    isPast: date.getTime() < now.getTime(),
  };
}

/** Statuses after which follow-up alerts normally stop. */
const TERMINAL_STATUSES: readonly string[] = ["closed", "junk lead", "lost lead", "not qualified"];

export function isTerminalStatus(status: string): boolean {
  return TERMINAL_STATUSES.includes(status.trim().toLowerCase());
}

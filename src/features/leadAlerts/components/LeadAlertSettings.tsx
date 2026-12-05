"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { AlertCircle, BellOff, BellRing, CheckCircle2, Clock, Hourglass, RefreshCw, UserCheck } from "lucide-react";
import Switch from "@/shared/components/Switch";
import Spinner from "@/shared/components/Spinner";
import FormErrorMessage from "@/shared/components/FormErrorMessage";
import { extractApiError } from "@/shared/utils/apiError";
import { authStorage } from "@/infrastructure/auth/tokenStorage";
import { isAdmin, isSuperAdmin } from "@/features/auth/types/auth.types";
import { LeadAlertService } from "@/features/leadAlerts/services/LeadAlertService";
import {
  DEFAULT_STALE_DAYS,
  HOUR_PRESETS,
  NO_ACTION_HOURS_MAX,
  NO_ACTION_HOURS_MIN,
  STALE_DAYS_MAX,
  STALE_DAYS_MIN,
  type LeadAlertSettings as Settings,
  type UpdateLeadAlertSettingsPayload,
} from "@/features/leadAlerts/types/leadAlerts.types";

interface FormState {
  hours: string;
  staleOn: boolean;
  days: string;
}

const inputClass =
  "w-24 rounded-md border bg-surface px-3 py-2 text-base text-fg outline-none transition focus:border-slate focus:ring-2 focus:ring-slate-light disabled:cursor-not-allowed disabled:opacity-60 sm:text-sm";

function toForm(settings: Settings): FormState {
  return {
    hours: String(settings.no_action_hours),
    staleOn: settings.stale_days !== null,
    days: String(settings.stale_days ?? DEFAULT_STALE_DAYS),
  };
}

function parseWhole(text: string): number | null {
  return /^\d+$/.test(text.trim()) ? Number(text) : null;
}

function plural(count: number, unit: string): string {
  return `${count} ${unit}${count === 1 ? "" : "s"}`;
}

/** "36" -> "1 day 12 hours"; under a day -> "less than 1 day". */
function hoursAsDays(hours: number): string {
  if (hours < 24) return "less than 1 day";
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest === 0 ? plural(days, "day") : `${plural(days, "day")} ${plural(rest, "hour")}`;
}

function validate(form: FormState): { hours?: string; days?: string } {
  const errors: { hours?: string; days?: string } = {};
  const hours = parseWhole(form.hours);
  if (hours === null || hours < NO_ACTION_HOURS_MIN || hours > NO_ACTION_HOURS_MAX) {
    errors.hours = `Enter a whole number from ${NO_ACTION_HOURS_MIN} to ${NO_ACTION_HOURS_MAX} hours.`;
  }
  if (form.staleOn) {
    const days = parseWhole(form.days);
    if (days === null || days < STALE_DAYS_MIN || days > STALE_DAYS_MAX) {
      errors.days = `Enter a whole number from ${STALE_DAYS_MIN} to ${STALE_DAYS_MAX} days.`;
    }
  }
  return errors;
}

export default function LeadAlertSettings() {
  const [user] = useState(() => authStorage.getUser());
  const canEdit = isAdmin(user);

  const [saved, setSaved] = useState<Settings | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [showErrors, setShowErrors] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadError(null);
    LeadAlertService.getSettings()
      .then((settings) => {
        if (cancelled) return;
        setSaved(settings);
        setForm(toForm(settings));
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractApiError(error, "Couldn't load lead alert settings."));
      });
    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  useEffect(
    () => () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    },
    [],
  );

  function update(patch: Partial<FormState>) {
    setForm((current) => (current ? { ...current, ...patch } : current));
    setSaveError(null);
  }

  const errors = form ? validate(form) : {};
  const hasErrors = Boolean(errors.hours || errors.days);
  const baseline = saved ? toForm(saved) : null;
  const isDirty =
    form !== null &&
    baseline !== null &&
    (form.hours !== baseline.hours ||
      form.staleOn !== baseline.staleOn ||
      (form.staleOn && form.days !== baseline.days));

  function discard() {
    if (saved) setForm(toForm(saved));
    setSaveError(null);
    setShowErrors(false);
  }

  async function save() {
    if (!form || !saved || isSaving) return;
    setShowErrors(true);
    if (hasErrors) return;

    const hours = Number(form.hours);
    const staleDays = form.staleOn ? Number(form.days) : null;
    const payload: UpdateLeadAlertSettingsPayload = {};
    if (hours !== saved.no_action_hours) payload.no_action_hours = hours;
    if (staleDays !== saved.stale_days) payload.stale_days = staleDays;

    setIsSaving(true);
    setSaveError(null);
    try {
      const next = await LeadAlertService.updateSettings(payload);
      setSaved(next);
      setForm(toForm(next));
      setShowErrors(false);
      setToast("Lead alert settings saved");
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
      toastTimer.current = window.setTimeout(() => setToast(null), 3000);
    } catch (error) {
      const status = (error as { response?: { status?: number } } | null)?.response?.status;
      setSaveError(
        status === 403
          ? "Only admins can change these settings."
          : extractApiError(error, "Couldn't save the settings. Try again."),
      );
    } finally {
      setIsSaving(false);
    }
  }

  const hoursNumber = form ? parseWhole(form.hours) : null;
  const hoursValid = hoursNumber !== null && !errors.hours;
  const daysNumber = form ? parseWhole(form.days) : null;

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <header className="animate-fade-in-up">
        <h1 className="font-serif text-2xl leading-tight text-fg">Lead Alerts</h1>
        <p className="mt-1 text-sm text-ink-soft">Decide when owners are reminded about leads that need attention.</p>
      </header>

      {!canEdit && form && (
        <p className="animate-fade-in-up flex items-center gap-2 rounded-lg border border-line bg-paper px-3.5 py-2.5 text-sm text-ink-soft">
          <BellOff size={15} className="shrink-0" aria-hidden="true" />
          Only admins can change these settings.
        </p>
      )}

      {loadError ? (
        <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-danger/30 bg-danger-soft px-4 py-3 text-sm text-danger">
          <p className="flex items-center gap-2">
            <AlertCircle size={16} className="shrink-0" aria-hidden="true" />
            {loadError}
          </p>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-danger/30 px-2.5 py-1.5 text-xs font-semibold outline-none transition hover:bg-surface focus-visible:ring-2 focus-visible:ring-slate"
          >
            <RefreshCw size={12} aria-hidden="true" />
            Retry
          </button>
        </div>
      ) : !form ? (
        <SettingsSkeleton />
      ) : (
        <>
          {/* Timer */}
          <section className="lp-card animate-fade-in-up p-4 sm:p-5" style={{ animationDelay: "60ms" }} aria-labelledby="alert-timer-title">
            <div className="flex items-start gap-3">
              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber/15 text-amber-dark">
                <Clock size={18} aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <h2 id="alert-timer-title" className="text-base font-semibold text-fg">
                  New lead follow-up timer
                </h2>
                <p className="text-sm text-ink-soft">How long a lead can wait for a first action before its owner is alerted.</p>
              </div>
            </div>

            <div role="group" aria-label="Follow-up timer presets" className="mt-4 flex flex-wrap gap-2">
              {HOUR_PRESETS.map((preset) => {
                const active = form.hours === String(preset);
                return (
                  <button
                    key={preset}
                    type="button"
                    disabled={!canEdit}
                    aria-pressed={active}
                    onClick={() => update({ hours: String(preset) })}
                    className={`h-9 min-w-[3.5rem] rounded-full border px-3.5 text-sm font-medium outline-none transition focus-visible:ring-2 focus-visible:ring-slate active:scale-[0.97] disabled:cursor-not-allowed disabled:opacity-60 ${
                      active ? "border-ink bg-ink text-white" : "border-line bg-surface text-fg enabled:hover:bg-paper"
                    }`}
                  >
                    {preset}h
                  </button>
                );
              })}
            </div>

            <div className="mt-4">
              <label htmlFor="alert-hours" className="text-xs font-medium text-ink-soft">
                Custom (hours)
              </label>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                <input
                  id="alert-hours"
                  type="number"
                  inputMode="numeric"
                  min={NO_ACTION_HOURS_MIN}
                  max={NO_ACTION_HOURS_MAX}
                  value={form.hours}
                  disabled={!canEdit}
                  onChange={(event) => update({ hours: event.target.value })}
                  aria-invalid={showErrors && errors.hours ? true : undefined}
                  aria-describedby="alert-hours-help"
                  className={`${inputClass} ${showErrors && errors.hours ? "border-danger" : "border-line"}`}
                />
                <p id="alert-hours-help" className="text-sm text-ink-soft">
                  {hoursValid && hoursNumber !== null
                    ? `= ${hoursAsDays(hoursNumber)}`
                    : `${NO_ACTION_HOURS_MIN} to ${NO_ACTION_HOURS_MAX} hours`}
                </p>
              </div>
              {showErrors && errors.hours && (
                <p role="alert" className="mt-1.5 text-xs text-danger">
                  {errors.hours}
                </p>
              )}
            </div>
          </section>

          {/* Quiet lead reminders */}
          <section className="lp-card animate-fade-in-up p-4 sm:p-5" style={{ animationDelay: "120ms" }} aria-labelledby="alert-stale-title">
            <div className="flex items-start justify-between gap-3">
              <div className="flex min-w-0 items-start gap-3">
                <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-amber/15 text-amber-dark">
                  <Hourglass size={18} aria-hidden="true" />
                </span>
                <div className="min-w-0">
                  <h2 id="alert-stale-title" className="text-base font-semibold text-fg">
                    Quiet lead reminders
                  </h2>
                  <p className="text-sm text-ink-soft">Remind owners when an open lead goes quiet with nothing further planned.</p>
                </div>
              </div>
              <Switch
                checked={form.staleOn}
                disabled={!canEdit}
                onChange={(next) => update({ staleOn: next, days: form.days || String(DEFAULT_STALE_DAYS) })}
                ariaLabel={form.staleOn ? "Turn off quiet lead reminders" : "Turn on quiet lead reminders"}
                showState
              />
            </div>

            {form.staleOn && (
              <div className="animate-fade-in-up mt-4">
                <label htmlFor="alert-days" className="text-xs font-medium text-ink-soft">
                  Remind after (days)
                </label>
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <input
                    id="alert-days"
                    type="number"
                    inputMode="numeric"
                    min={STALE_DAYS_MIN}
                    max={STALE_DAYS_MAX}
                    value={form.days}
                    disabled={!canEdit}
                    onChange={(event) => update({ days: event.target.value })}
                    aria-invalid={showErrors && errors.days ? true : undefined}
                    className={`${inputClass} ${showErrors && errors.days ? "border-danger" : "border-line"}`}
                  />
                  <p className="text-sm text-ink-soft">
                    {STALE_DAYS_MIN} to {STALE_DAYS_MAX} days
                  </p>
                </div>
                {showErrors && errors.days && (
                  <p role="alert" className="mt-1.5 text-xs text-danger">
                    {errors.days}
                  </p>
                )}
              </div>
            )}
          </section>

          {/* How alerts work */}
          <section className="lp-card animate-fade-in-up p-4 sm:p-5" style={{ animationDelay: "180ms" }} aria-labelledby="alert-how-title">
            <h2 id="alert-how-title" className="text-base font-semibold text-fg">
              How alerts work
            </h2>
            <ol className="mt-3">
              <Step index={0} last={false}>
                Lead created: alert after {hoursValid && hoursNumber !== null ? plural(hoursNumber, "hour") : "the timer above"}
              </Step>
              <Step index={1} last={false}>
                Task or call planned: alert one day after the latest date (tasks at 9:00 AM)
              </Step>
              <Step index={2} last={false}>
                {form.staleOn
                  ? `No further action: alert after ${
                      daysNumber !== null && !errors.days ? plural(daysNumber, "day") : "the number of days above"
                    }`
                  : "Quiet lead reminders are off"}
              </Step>
              <Step index={3} last>
                Closed, Lost, Junk or Not Qualified leads never alert
              </Step>
            </ol>
            <p className="mt-3 flex items-start gap-2 text-sm text-ink-soft">
              <UserCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
              Only the lead owner is notified. A call, completed task, email or status change counts as an action.
            </p>
            {isSuperAdmin(user) && (
              <Link
                href="/dashboard/dropdown-options"
                className="mt-3 inline-flex min-h-9 items-center rounded text-sm font-medium text-slate outline-none hover:text-fg focus-visible:ring-2 focus-visible:ring-slate"
              >
                Choose which statuses stop alerts →
              </Link>
            )}
          </section>

          {saveError && <FormErrorMessage message={saveError} className="mt-0" />}
        </>
      )}

      {/* Save bar: only while there are unsaved changes. */}
      {canEdit && form && isDirty && (
        <div className="sticky bottom-3 z-20 animate-fade-in-up">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3 shadow-lg">
            <p className="text-sm text-ink-soft">You have unsaved changes.</p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={discard}
                disabled={isSaving}
                className="h-10 rounded-xl border border-line bg-surface px-4 text-sm font-medium text-fg outline-none transition hover:bg-paper focus-visible:ring-2 focus-visible:ring-slate disabled:opacity-60"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={() => void save()}
                disabled={isSaving}
                className="inline-flex h-10 items-center gap-2 rounded-xl bg-ink px-4 text-sm font-semibold text-white outline-none transition hover:bg-ink-2 focus-visible:ring-2 focus-visible:ring-slate active:scale-[0.98] disabled:opacity-60"
              >
                {isSaving && <Spinner size="sm" className="border-white/30 border-t-white" />}
                Save changes
              </button>
            </div>
          </div>
        </div>
      )}

      <div aria-live="polite" role="status">
        {toast && (
          <div className="fixed bottom-24 right-6 z-[60] flex max-w-[calc(100vw-3rem)] items-center gap-2 rounded-md border border-success/30 bg-success-soft px-4 py-3 text-sm font-medium text-success shadow-lg animate-toast-in">
            <CheckCircle2 size={16} className="shrink-0 animate-pop-in" aria-hidden="true" />
            {toast}
          </div>
        )}
      </div>
    </div>
  );
}

function Step({ index, last, children }: { index: number; last: boolean; children: React.ReactNode }) {
  return (
    <li className="curtain-row relative flex gap-3 pb-3 last:pb-0" style={{ "--i": index } as React.CSSProperties}>
      {!last && <span aria-hidden="true" className="absolute left-[0.6875rem] top-6 h-[calc(100%-1.25rem)] w-px bg-line" />}
      <span
        aria-hidden="true"
        className="grid h-[1.375rem] w-[1.375rem] shrink-0 place-items-center rounded-full bg-amber/15 text-[11px] font-semibold text-amber-dark"
      >
        {index + 1}
      </span>
      <span className="min-w-0 text-sm text-fg">{children}</span>
    </li>
  );
}

function SettingsSkeleton() {
  return (
    <div aria-busy="true" aria-label="Loading lead alert settings" className="space-y-4">
      {[132, 112, 176].map((height, index) => (
        <div key={index} className="lp-card p-4 sm:p-5" style={{ height }}>
          <div className="h-5 w-1/3 animate-shimmer rounded-md" />
          <div className="mt-3 h-4 w-2/3 animate-shimmer rounded-md" />
          <div className="mt-4 h-9 w-full max-w-xs animate-shimmer rounded-full" />
        </div>
      ))}
    </div>
  );
}

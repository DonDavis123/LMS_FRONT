"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { AlertCircle, AlertTriangle, ArrowLeft, CheckCircle2, ChevronDown, ChevronUp, MessageCircle, RefreshCw, X } from "lucide-react";
import Select, { type SelectOption } from "@/shared/components/Select";
import Spinner from "@/shared/components/Spinner";
import Switch from "@/shared/components/Switch";
import { extractApiError } from "@/shared/utils/apiError";
import { userService } from "@/features/users/services/userService";
import type { LeadOwnerOption } from "@/features/auth/types/auth.types";
import { usePicklists } from "@/features/picklists/hooks/useLeadPicklists";
import { toSelectOptions } from "@/features/picklists/utils/optionHelpers";
import { WhatsAppService } from "@/features/whatsapp/services/WhatsAppService";
import type {
  CompanyConnection,
  SyncLog,
  UpdateConnectionPayload,
  WhatsAppAssignmentMode,
} from "@/features/whatsapp/types/whatsapp.types";
import { formatIst } from "@/features/whatsapp/utils/formatIst";
import FirstImportCard from "@/features/whatsapp/components/FirstImportCard";
import SyncStatusBadge from "@/features/whatsapp/components/SyncStatusBadge";

interface ToastState {
  kind: "success" | "error";
  message: string;
}

/** The backend's built-in "no value" option; it is not a real choice here. */
const SYSTEM_NONE = "None";

/**
 * Admin/superadmin screen for the company's WhatsApp connection: sync status,
 * lead defaults, assignment and the recent sync log. The platform operator
 * connects the number; this screen only manages how chats become leads.
 */
export default function WhatsAppSettings() {
  const [connection, setConnection] = useState<CompanyConnection | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  const [logs, setLogs] = useState<SyncLog[]>([]);
  const [isLogsLoading, setIsLogsLoading] = useState(true);
  const [logsError, setLogsError] = useState<string | null>(null);

  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [isOwnersLoading, setIsOwnersLoading] = useState(true);
  const [ownersError, setOwnersError] = useState<string | null>(null);
  const [ownersReloadKey, setOwnersReloadKey] = useState(0);

  const [isSyncing, setIsSyncing] = useState(false);
  const [isPausing, setIsPausing] = useState(false);
  const [importConfirmed, setImportConfirmed] = useState(false);

  const [toast, setToast] = useState<ToastState | null>(null);
  const toastTimer = useRef<number | null>(null);

  const showToast = useCallback((kind: ToastState["kind"], message: string) => {
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    setToast({ kind, message });
    toastTimer.current = window.setTimeout(() => setToast(null), kind === "error" ? 5000 : 3000);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    setIsLoading(true);
    setLoadError(null);

    WhatsAppService.getConnection()
      .then((data) => {
        if (!cancelled) setConnection(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) setLoadError(extractApiError(error, "Couldn't load the WhatsApp settings from the server."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [reloadKey]);

  const loadLogs = useCallback(async () => {
    setLogsError(null);
    try {
      setLogs(await WhatsAppService.getSyncLogs());
    } catch (error) {
      setLogsError(extractApiError(error, "Couldn't load the recent syncs."));
    } finally {
      setIsLogsLoading(false);
    }
  }, []);

  const isEnabled = connection?.is_enabled === true;

  // Logs and owners are only needed once the feature is on.
  useEffect(() => {
    if (!isEnabled) return;
    void loadLogs();
  }, [isEnabled, loadLogs]);

  useEffect(() => {
    if (!isEnabled) return;
    let cancelled = false;
    setIsOwnersLoading(true);
    setOwnersError(null);

    userService
      .getLeadOwners()
      .then((data) => {
        if (cancelled) return;
        if (!Array.isArray(data)) throw new Error("Invalid owners response from the server.");
        setOwners(data);
      })
      .catch((error: unknown) => {
        if (!cancelled) setOwnersError(extractApiError(error, "Couldn't load the list of owners."));
      })
      .finally(() => {
        if (!cancelled) setIsOwnersLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isEnabled, ownersReloadKey]);

  /** Re-read the connection and the logs without showing the skeleton. */
  const refreshQuietly = useCallback(async () => {
    try {
      setConnection(await WhatsAppService.getConnection());
    } catch {
      /* the screen keeps what it has; the next full load corrects it */
    }
    await loadLogs();
  }, [loadLogs]);

  async function handleSyncNow() {
    if (isSyncing) return;
    setIsSyncing(true);
    try {
      const log = await WhatsAppService.syncNow();
      await refreshQuietly();
      showToast(
        log.status === "FAILED" ? "error" : "success",
        log.status === "FAILED"
          ? log.error_message || "The sync failed."
          : log.status === "PREVIEW"
            ? "Preview updated. Confirm the first import to bring chats into the inbox."
            : "Sync finished",
      );
    } catch (error) {
      // e.g. 409 while a sync is already running.
      showToast("error", extractApiError(error, "Couldn't start the sync. Try again."));
    } finally {
      setIsSyncing(false);
    }
  }

  async function handlePausedChange(paused: boolean) {
    if (isPausing) return;
    setIsPausing(true);
    try {
      const updated = await WhatsAppService.updateConnection({ is_paused: paused });
      setConnection(updated);
      showToast("success", paused ? "Syncing paused" : "Syncing resumed");
    } catch (error) {
      showToast("error", extractApiError(error, "Couldn't change the pause setting. Try again."));
    } finally {
      setIsPausing(false);
    }
  }

  async function handleSave(payload: UpdateConnectionPayload): Promise<CompanyConnection> {
    const updated = await WhatsAppService.updateConnection(payload);
    setConnection(updated);
    showToast("success", "Settings saved");
    return updated;
  }

  function handleImportConfirmed() {
    setImportConfirmed(true);
    void refreshQuietly();
    showToast("success", "First import confirmed");
  }

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-slate-light text-slate">
            <MessageCircle size={20} />
          </div>
          <div className="min-w-0">
            <h1 className="font-serif text-2xl text-fg">WhatsApp settings</h1>
            <p className="text-sm text-ink-soft">How your WhatsApp chats are imported and assigned as leads.</p>
          </div>
        </div>
        <Link
          href="/dashboard/whatsapp"
          className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap rounded-md border border-line bg-surface px-3 py-1.5 text-sm font-medium text-fg transition hover:bg-paper active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber"
        >
          <ArrowLeft size={14} aria-hidden="true" />
          Back to inbox
        </Link>
      </div>

      {loadError ? (
        <div className="lp-card flex items-center justify-between gap-3 bg-danger-soft px-4 py-3 text-sm text-danger">
          <p>{loadError}</p>
          <button
            type="button"
            onClick={() => setReloadKey((value) => value + 1)}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-danger/30 px-2.5 py-1 text-xs font-semibold transition hover:bg-surface"
          >
            <RefreshCw size={12} />
            Retry
          </button>
        </div>
      ) : isLoading || !connection ? (
        <SettingsSkeleton />
      ) : !connection.is_enabled ? (
        <div className="lp-card px-6 py-10 text-center">
          <p className="font-serif text-lg text-fg">WhatsApp is not enabled</p>
          <p className="mt-1 text-sm text-ink-soft">
            WhatsApp is not enabled for your company. Contact your platform administrator.
          </p>
        </div>
      ) : (
        <>
          {!connection.is_configured && (
            <div
              role="status"
              className="flex items-start gap-2 rounded-md border border-amber/40 bg-amber/10 px-4 py-3 text-sm text-fg"
            >
              <AlertTriangle size={16} className="mt-0.5 shrink-0 text-amber-dark" />
              <p>
                No owner is chosen yet. Choose an owner under Assignment before leads can be approved from the inbox.
              </p>
            </div>
          )}

          <StatusSection
            connection={connection}
            isSyncing={isSyncing}
            isPausing={isPausing}
            onSyncNow={() => void handleSyncNow()}
            onPausedChange={(paused) => void handlePausedChange(paused)}
          />

          {(importConfirmed || (!connection.first_import_confirmed_at && connection.is_running)) && (
            <FirstImportCard
              confirmed={importConfirmed || connection.first_import_confirmed_at !== null}
              onConfirmed={handleImportConfirmed}
              onSynced={() => void refreshQuietly()}
            />
          )}

          <SettingsForm
            connection={connection}
            owners={owners}
            isOwnersLoading={isOwnersLoading}
            ownersError={ownersError}
            onRetryOwners={() => setOwnersReloadKey((value) => value + 1)}
            onSave={handleSave}
          />

          <SyncLogsSection
            logs={logs}
            isLoading={isLogsLoading}
            error={logsError}
            onRetry={() => {
              setIsLogsLoading(true);
              void loadLogs();
            }}
          />
        </>
      )}

      <div aria-live="polite" role="status">
        {toast && (
          <div
            className={`fixed bottom-6 right-6 z-[60] flex max-w-[calc(100vw-3rem)] items-center gap-2 rounded-md border px-4 py-3 text-sm font-medium shadow-lg animate-toast-in ${
              toast.kind === "success"
                ? "border-success/30 bg-success-soft text-success"
                : "border-danger/30 bg-danger-soft text-danger"
            }`}
          >
            {toast.kind === "success" ? (
              <CheckCircle2 size={16} className="shrink-0 animate-pop-in" />
            ) : (
              <AlertCircle size={16} className="shrink-0" />
            )}
            {toast.message}
          </div>
        )}
      </div>
    </div>
  );
}

/* ── Status ───────────────────────────────────────────────────────── */

function StatusSection({
  connection,
  isSyncing,
  isPausing,
  onSyncNow,
  onPausedChange,
}: {
  connection: CompanyConnection;
  isSyncing: boolean;
  isPausing: boolean;
  onSyncNow: () => void;
  onPausedChange: (paused: boolean) => void;
}) {
  return (
    <section aria-labelledby="wa-status-title" className="lp-card overflow-hidden">
      <div className="border-b border-line px-4 py-3">
        <h2 id="wa-status-title" className="text-base font-semibold text-fg">
          Status
        </h2>
        <p className="text-sm text-ink-soft">
          Connected number: {connection.whatsapp_number || "not set"}
        </p>
      </div>

      <dl className="grid grid-cols-1 gap-px border-b border-line bg-line text-sm sm:grid-cols-2">
        <div className="bg-surface px-4 py-3">
          <dt className="text-xs font-medium text-ink-soft">Last sync</dt>
          <dd className="mt-0.5 font-medium text-fg">
            {connection.last_sync_at ? formatIst(connection.last_sync_at) : "No sync yet"}
          </dd>
        </div>
        <div className="bg-surface px-4 py-3">
          <dt className="text-xs font-medium text-ink-soft">Last result</dt>
          <dd className="mt-1">
            <SyncStatusBadge status={connection.last_sync_status} />
          </dd>
        </div>
      </dl>

      <div className="flex flex-wrap items-center justify-between gap-3 p-4">
        <div className="flex items-center gap-3">
          <Switch
            checked={connection.is_paused}
            onChange={onPausedChange}
            ariaLabel="Pause WhatsApp syncing"
            loading={isPausing}
          />
          <div>
            <p className="text-sm font-medium text-fg">{connection.is_paused ? "Paused" : "Running"}</p>
            <p className="text-xs text-ink-soft">
              {connection.is_paused ? "Switch off to resume syncing." : "Switch on to pause syncing."}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={onSyncNow}
          disabled={isSyncing || !connection.is_running}
          title={connection.is_running ? undefined : "Resume syncing to sync now"}
          className="flex items-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {isSyncing ? <Spinner size="sm" className="border-white/30 border-t-white" /> : <RefreshCw size={14} />}
          Sync now
        </button>
      </div>
    </section>
  );
}

/* ── Lead defaults + assignment ───────────────────────────────────── */

interface Draft {
  leadSource: string;
  defaultStatus: string;
  namePrefix: string;
  mode: WhatsAppAssignmentMode;
  /** "" = not chosen. */
  singleOwnerId: string;
  /** Ordered: the order is the rotation order. */
  rotationIds: string[];
}

function draftFromConnection(connection: CompanyConnection): Draft {
  return {
    leadSource: connection.lead_source ?? "",
    defaultStatus: connection.default_status ?? "",
    namePrefix: connection.name_prefix ?? "",
    mode: connection.assignment_mode,
    singleOwnerId: connection.single_owner?.id ?? "",
    rotationIds: [...connection.rotation_owners].sort((a, b) => a.position - b.position).map((owner) => owner.id),
  };
}

function sameIds(a: string[], b: string[]): boolean {
  return a.length === b.length && a.every((id, index) => id === b[index]);
}

function sameDraft(a: Draft, b: Draft): boolean {
  return (
    a.leadSource === b.leadSource &&
    a.defaultStatus === b.defaultStatus &&
    a.namePrefix === b.namePrefix &&
    a.mode === b.mode &&
    a.singleOwnerId === b.singleOwnerId &&
    sameIds(a.rotationIds, b.rotationIds)
  );
}

/**
 * Only what changed. When the assignment mode changes, the owner field of the
 * chosen mode is sent too, because the backend needs the owner setup to be
 * complete for the mode as soon as it is touched.
 */
function diff(connection: CompanyConnection, draft: Draft): UpdateConnectionPayload {
  const base = draftFromConnection(connection);
  const payload: UpdateConnectionPayload = {};

  if (draft.leadSource !== base.leadSource) payload.lead_source = draft.leadSource;
  if (draft.defaultStatus !== base.defaultStatus) payload.default_status = draft.defaultStatus;
  const prefix = draft.namePrefix.trim();
  if (prefix !== base.namePrefix) payload.name_prefix = prefix;

  const modeChanged = draft.mode !== base.mode;
  if (modeChanged) payload.assignment_mode = draft.mode;

  if (draft.mode === "SINGLE_OWNER") {
    if (modeChanged || draft.singleOwnerId !== base.singleOwnerId) {
      payload.single_owner_id = draft.singleOwnerId || null;
    }
  } else if (modeChanged || !sameIds(draft.rotationIds, base.rotationIds)) {
    payload.rotation_owner_ids = draft.rotationIds;
  }

  return payload;
}

function SettingsForm({
  connection,
  owners,
  isOwnersLoading,
  ownersError,
  onRetryOwners,
  onSave,
}: {
  connection: CompanyConnection;
  owners: LeadOwnerOption[];
  isOwnersLoading: boolean;
  ownersError: string | null;
  onRetryOwners: () => void;
  onSave: (payload: UpdateConnectionPayload) => Promise<CompanyConnection>;
}) {
  const [draft, setDraft] = useState<Draft>(() => draftFromConnection(connection));
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const baseline = useRef<Draft>(draftFromConnection(connection));

  const picklists = usePicklists("leads");

  // When the server copy changes (a sync, a save) refresh the form, but never
  // throw away edits the person has not saved yet.
  useEffect(() => {
    const fresh = draftFromConnection(connection);
    setDraft((current) => (sameDraft(current, baseline.current) ? fresh : current));
    baseline.current = fresh;
  }, [connection]);

  const ownersReady = !isOwnersLoading && ownersError === null;
  const eligibleIds = useMemo(() => new Set(owners.map((owner) => owner.id)), [owners]);

  const nameOf = useMemo(() => {
    const names = new Map<string, string>();
    if (connection.single_owner) names.set(connection.single_owner.id, connection.single_owner.name);
    for (const owner of connection.rotation_owners) names.set(owner.id, owner.name);
    for (const owner of owners) names.set(owner.id, owner.name);
    return (id: string) => names.get(id) ?? "Unknown user";
  }, [connection.single_owner, connection.rotation_owners, owners]);

  const payload = useMemo(() => diff(connection, draft), [connection, draft]);
  const isDirty = Object.keys(payload).length > 0;

  const sourceOptions = useMemo<SelectOption[]>(
    () =>
      toSelectOptions(
        picklists.options.lead_source.filter((value) => value !== SYSTEM_NONE),
        connection.lead_source,
      ),
    [picklists.options.lead_source, connection.lead_source],
  );

  const statusOptions = useMemo<SelectOption[]>(
    () =>
      toSelectOptions(
        picklists.options.lead_status.filter((value) => value !== SYSTEM_NONE),
        connection.default_status,
      ),
    [picklists.options.lead_status, connection.default_status],
  );

  const singleOwnerOptions = useMemo<SelectOption[]>(() => {
    const options: SelectOption[] = owners.map((owner) => ({
      value: owner.id,
      label: owner.name,
      description: owner.email,
    }));
    const current = connection.single_owner;
    if (ownersReady && current && !eligibleIds.has(current.id)) {
      options.unshift({ value: current.id, label: `${current.name} (no longer eligible)`, disabled: true });
    }
    return options;
  }, [owners, connection.single_owner, ownersReady, eligibleIds]);

  const addableOwnerOptions = useMemo<SelectOption[]>(
    () =>
      owners
        .filter((owner) => !draft.rotationIds.includes(owner.id))
        .map((owner) => ({ value: owner.id, label: owner.name, description: owner.email })),
    [owners, draft.rotationIds],
  );

  function update(changes: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...changes }));
    if (error) setError(null);
  }

  function moveOwner(index: number, direction: -1 | 1) {
    const target = index + direction;
    if (target < 0 || target >= draft.rotationIds.length) return;
    const next = [...draft.rotationIds];
    [next[index], next[target]] = [next[target], next[index]];
    update({ rotationIds: next });
  }

  function removeOwner(id: string) {
    update({ rotationIds: draft.rotationIds.filter((item) => item !== id) });
  }

  function addOwner(id: string) {
    if (!id || draft.rotationIds.includes(id)) return;
    update({ rotationIds: [...draft.rotationIds, id] });
  }

  /** Mirrors obvious rules so mistakes never need a round trip; the server still checks everything. */
  function validate(): string | null {
    const touchesOwners = "single_owner_id" in payload || "rotation_owner_ids" in payload;
    if (touchesOwners && !ownersReady) {
      return "The list of owners couldn't be loaded. Retry loading it before saving the owner settings.";
    }

    if ("single_owner_id" in payload) {
      if (!payload.single_owner_id) return "Choose the owner who receives the leads.";
      if (!eligibleIds.has(payload.single_owner_id)) {
        return "The selected owner is no longer an active Admin or Superadmin. Choose another owner.";
      }
    }

    if (payload.rotation_owner_ids !== undefined) {
      if (payload.rotation_owner_ids.length === 0) return "Add at least one owner to the rotation.";
      const gone = payload.rotation_owner_ids.filter((id) => !eligibleIds.has(id));
      if (gone.length > 0) {
        return `Remove ${gone.map(nameOf).join(", ")} from the rotation: no longer an active Admin or Superadmin.`;
      }
    }
    return null;
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isSaving || !isDirty) return;

    const problem = validate();
    if (problem) {
      setError(problem);
      return;
    }

    setIsSaving(true);
    setError(null);
    try {
      const saved = await onSave(payload);
      baseline.current = draftFromConnection(saved);
      setDraft(baseline.current);
    } catch (saveError) {
      setError(extractApiError(saveError, "Couldn't save the settings. Try again."));
    } finally {
      setIsSaving(false);
    }
  }

  function handleDiscard() {
    setDraft(draftFromConnection(connection));
    setError(null);
  }

  const inputClass =
    "w-full rounded-md border border-line bg-surface px-3 py-2 text-base text-fg outline-none transition focus:border-slate focus:ring-2 focus:ring-slate-light disabled:opacity-60 sm:text-sm";

  return (
    <form onSubmit={(event) => void handleSubmit(event)} noValidate className="space-y-4">
      {/* Lead defaults */}
      <section aria-labelledby="wa-defaults-title" className="lp-card overflow-hidden">
        <div className="border-b border-line px-4 py-3">
          <h2 id="wa-defaults-title" className="text-base font-semibold text-fg">
            Lead defaults
          </h2>
          <p className="text-sm text-ink-soft">Every chat you approve becomes a lead with these values.</p>
        </div>

        <div className="grid gap-4 p-4 sm:grid-cols-2">
          <div>
            <span className="mb-1.5 block text-sm font-medium text-fg">Lead source</span>
            <Select
              value={draft.leadSource}
              options={sourceOptions}
              onChange={(value) => update({ leadSource: value })}
              placeholder="Select a lead source"
              ariaLabel="Lead source"
              disabled={isSaving || picklists.isLoading}
            />
            <p className="mt-1 text-xs text-ink-soft">
              {picklists.error
                ? "Couldn't load your Lead Source options, so the built-in ones are shown. The server still checks the value you save."
                : "Chosen from your company's Lead Source dropdown options."}
            </p>
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-medium text-fg">Default status</span>
            <Select
              value={draft.defaultStatus}
              options={statusOptions}
              onChange={(value) => update({ defaultStatus: value })}
              placeholder="Select a status"
              ariaLabel="Default lead status"
              disabled={isSaving || picklists.isLoading}
            />
            <p className="mt-1 text-xs text-ink-soft">Chosen from your company&apos;s Lead Status options.</p>
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="wa-name-prefix" className="mb-1.5 block text-sm font-medium text-fg">
              Name prefix
            </label>
            <input
              id="wa-name-prefix"
              value={draft.namePrefix}
              onChange={(event) => update({ namePrefix: event.target.value })}
              autoComplete="off"
              disabled={isSaving}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-ink-soft">
              Added to the name of each new lead, followed by a running number. The next number is{" "}
              {connection.next_lead_number}.
            </p>
          </div>
        </div>
      </section>

      {/* Assignment */}
      <section aria-labelledby="wa-assignment-title" className="lp-card overflow-hidden">
        <div className="border-b border-line px-4 py-3">
          <h2 id="wa-assignment-title" className="text-base font-semibold text-fg">
            Assignment
          </h2>
          <p className="text-sm text-ink-soft">Who receives the leads created from WhatsApp chats.</p>
        </div>

        <div className="space-y-5 p-4">
          <fieldset>
            <legend className="mb-1.5 text-sm font-medium text-fg">Assign new leads to</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <ModeOption
                value="SINGLE_OWNER"
                selected={draft.mode === "SINGLE_OWNER"}
                title="Single owner"
                description="Every lead goes to the same person."
                disabled={isSaving}
                onSelect={() => update({ mode: "SINGLE_OWNER" })}
              />
              <ModeOption
                value="ROTATION"
                selected={draft.mode === "ROTATION"}
                title="Rotation"
                description="Leads go to the owners in turn, in the order below."
                disabled={isSaving}
                onSelect={() => update({ mode: "ROTATION" })}
              />
            </div>
          </fieldset>

          {ownersError && (
            <div className="flex items-center justify-between gap-3 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
              <p>{ownersError}</p>
              <button
                type="button"
                onClick={onRetryOwners}
                className="flex shrink-0 items-center gap-1.5 rounded-md border border-danger/30 px-2.5 py-1 text-xs font-semibold transition hover:bg-surface"
              >
                <RefreshCw size={12} />
                Retry
              </button>
            </div>
          )}

          {draft.mode === "SINGLE_OWNER" ? (
            <div>
              <span className="mb-1.5 block text-sm font-medium text-fg">Owner</span>
              <Select
                value={draft.singleOwnerId}
                options={singleOwnerOptions}
                onChange={(value) => update({ singleOwnerId: value })}
                placeholder={isOwnersLoading ? "Loading owners…" : "Select an owner"}
                ariaLabel="Lead owner"
                disabled={isSaving || !ownersReady}
              />
            </div>
          ) : (
            <div>
              <div className="mb-1.5 flex items-baseline justify-between gap-2">
                <span className="text-sm font-medium text-fg">Rotation order</span>
                <span className="text-xs text-ink-soft">{draft.rotationIds.length} selected</span>
              </div>

              {draft.rotationIds.length === 0 ? (
                <p className="rounded-md border border-dashed border-line px-3 py-4 text-center text-sm text-ink-soft">
                  No owners yet. Add at least one below.
                </p>
              ) : (
                <ol aria-label="Rotation order" className="divide-y divide-line overflow-hidden rounded-md border border-line">
                  {draft.rotationIds.map((id, index) => {
                    const gone = ownersReady && !eligibleIds.has(id);
                    const name = nameOf(id);
                    return (
                      <li key={id} className="flex items-center gap-2 bg-surface px-3 py-2">
                        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-paper text-xs font-semibold text-ink-soft">
                          {index + 1}
                        </span>
                        <span className="min-w-0 flex-1 truncate text-sm text-fg">
                          {name}
                          {gone && (
                            <span className="ml-2 rounded-full bg-danger-soft px-2 py-0.5 text-[11px] font-semibold text-danger">
                              No longer eligible
                            </span>
                          )}
                        </span>
                        <div className="flex shrink-0 items-center">
                          <IconButton
                            label={`Move ${name} up`}
                            disabled={isSaving || index === 0}
                            onClick={() => moveOwner(index, -1)}
                          >
                            <ChevronUp size={16} />
                          </IconButton>
                          <IconButton
                            label={`Move ${name} down`}
                            disabled={isSaving || index === draft.rotationIds.length - 1}
                            onClick={() => moveOwner(index, 1)}
                          >
                            <ChevronDown size={16} />
                          </IconButton>
                          <IconButton label={`Remove ${name}`} disabled={isSaving} onClick={() => removeOwner(id)}>
                            <X size={16} />
                          </IconButton>
                        </div>
                      </li>
                    );
                  })}
                </ol>
              )}

              <div className="mt-2">
                <Select
                  value=""
                  options={addableOwnerOptions}
                  onChange={addOwner}
                  placeholder={
                    isOwnersLoading
                      ? "Loading owners…"
                      : addableOwnerOptions.length === 0
                        ? "All eligible owners are in the rotation"
                        : "Add an owner…"
                  }
                  ariaLabel="Add an owner to the rotation"
                  disabled={isSaving || !ownersReady || addableOwnerOptions.length === 0}
                />
              </div>
              <p className="mt-1 text-xs text-ink-soft">
                The first lead goes to the first owner, the next to the second, and so on, starting over after the
                last.
              </p>
            </div>
          )}

          {error && (
            <p role="alert" className="rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger">
              {error}
            </p>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 border-t border-line pt-4">
            {isDirty && !isSaving && <span className="mr-auto text-xs text-ink-soft">You have unsaved changes.</span>}
            <button
              type="button"
              onClick={handleDiscard}
              disabled={!isDirty || isSaving}
              className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper disabled:cursor-not-allowed disabled:opacity-60"
            >
              Discard
            </button>
            <button
              type="submit"
              disabled={!isDirty || isSaving}
              className="flex items-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isSaving && <Spinner size="sm" className="border-white/30 border-t-white" />}
              Save settings
            </button>
          </div>
        </div>
      </section>
    </form>
  );
}

/* ── Recent syncs ─────────────────────────────────────────────────── */

function SyncLogsSection({
  logs,
  isLoading,
  error,
  onRetry,
}: {
  logs: SyncLog[];
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}) {
  return (
    <section aria-labelledby="wa-logs-title" className="lp-card overflow-hidden">
      <div className="border-b border-line px-4 py-3">
        <h2 id="wa-logs-title" className="text-base font-semibold text-fg">
          Recent syncs
        </h2>
        <p className="text-sm text-ink-soft">Times are shown in Indian Standard Time (IST).</p>
      </div>

      {error ? (
        <div className="m-4 flex items-center justify-between gap-3 rounded-md bg-danger-soft px-3 py-2 text-sm text-danger">
          <p>{error}</p>
          <button
            type="button"
            onClick={onRetry}
            className="flex shrink-0 items-center gap-1.5 rounded-md border border-danger/30 px-2.5 py-1 text-xs font-semibold transition hover:bg-surface"
          >
            <RefreshCw size={12} />
            Retry
          </button>
        </div>
      ) : isLoading ? (
        <div className="animate-pulse space-y-2 p-4" aria-hidden="true">
          <div className="h-8 rounded bg-paper" />
          <div className="h-8 rounded bg-paper" />
          <div className="h-8 rounded bg-paper" />
        </div>
      ) : logs.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-soft">No syncs yet. Use Sync now to run the first one.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs font-semibold uppercase tracking-wide text-ink-soft">
                <th className="px-4 py-2">Time</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Found</th>
                <th className="px-3 py-2 text-right">Created</th>
                <th className="px-3 py-2 text-right">Updated</th>
                <th className="px-3 py-2 text-right">Clients</th>
                <th className="px-3 py-2 text-right">Duplicates</th>
                <th className="px-3 py-2 text-right">Failed</th>
                <th className="px-4 py-2">Error</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {logs.map((log) => (
                <tr key={log.id} className="align-top text-fg">
                  <td className="whitespace-nowrap px-4 py-2">{formatIst(log.started_at)}</td>
                  <td className="px-3 py-2">
                    <SyncStatusBadge status={log.status} />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{log.found}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{log.created}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{log.updated}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{log.skipped_clients}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{log.possible_merges}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{log.failed}</td>
                  <td className="max-w-xs break-words px-4 py-2 text-xs text-ink-soft">{log.error_message || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}

/* ── Small pieces ─────────────────────────────────────────────────── */

function SettingsSkeleton() {
  return (
    <div className="animate-pulse space-y-4" aria-hidden="true">
      <div className="lp-card h-40" />
      <div className="lp-card h-56" />
      <div className="lp-card h-72" />
    </div>
  );
}

function ModeOption({
  value,
  selected,
  title,
  description,
  disabled,
  onSelect,
}: {
  value: WhatsAppAssignmentMode;
  selected: boolean;
  title: string;
  description: string;
  disabled: boolean;
  onSelect: () => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition focus-within:ring-2 focus-within:ring-slate ${
        selected ? "border-slate bg-paper ring-1 ring-slate-light" : "border-line hover:bg-paper"
      } ${disabled ? "cursor-not-allowed opacity-60" : ""}`}
    >
      <input
        type="radio"
        name="whatsapp-assignment-mode"
        value={value}
        checked={selected}
        disabled={disabled}
        onChange={onSelect}
        className="mt-1 accent-slate"
      />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-fg">{title}</span>
        <span className="mt-0.5 block text-xs text-ink-soft">{description}</span>
      </span>
    </label>
  );
}

function IconButton({
  label,
  disabled,
  onClick,
  children,
}: {
  label: string;
  disabled: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="rounded-md p-1.5 text-ink-soft outline-none transition hover:bg-paper hover:text-fg focus-visible:ring-2 focus-visible:ring-slate disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent"
    >
      {children}
    </button>
  );
}

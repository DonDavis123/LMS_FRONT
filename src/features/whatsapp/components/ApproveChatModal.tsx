"use client";

import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AlertCircle } from "lucide-react";
import Link from "next/link";
import Modal from "@/shared/components/Modal";
import OwnerPicker from "@/shared/components/OwnerPicker";
import Select, { type SelectOption } from "@/shared/components/Select";
import Spinner from "@/shared/components/Spinner";
import { userService } from "@/features/users/services/userService";
import type { LeadOwnerOption } from "@/features/auth/types/auth.types";
import { usePicklists } from "@/features/picklists/hooks/useLeadPicklists";
import { toSelectOptions } from "@/features/picklists/utils/optionHelpers";
import { WhatsAppService } from "@/features/whatsapp/services/WhatsAppService";
import type {
  ApproveChatPayload,
  CompanyConnection,
  InboxRow,
  MatchedRecord,
} from "@/features/whatsapp/types/whatsapp.types";
import { readInboxError, type InboxActionError } from "@/features/whatsapp/utils/inboxErrors";
import { extractApiError } from "@/shared/utils/apiError";

interface ApproveChatModalProps {
  chat: InboxRow;
  connection: CompanyConnection;
  onClose: () => void;
  /** The chat became a lead. */
  onApproved: (leadName: string) => void;
  /** The server state changed (e.g. the number turned out to be a client): refresh the list. */
  onChanged: () => void;
  /** LEAD_EXISTS: open the merge modal with the matched lead preselected. */
  onMergeInstead: (chat: InboxRow, lead: MatchedRecord) => void;
}

const SYSTEM_NONE = "None";

const inputClass =
  "w-full rounded-lg border border-line bg-surface px-3.5 py-2.5 text-base text-fg shadow-sm outline-none transition focus:border-slate focus:ring-4 focus:ring-slate/15 disabled:opacity-60 sm:text-sm";

/** Approve a pending chat: it becomes a lead. Everything but the chat is optional. */
export default function ApproveChatModal({
  chat,
  connection,
  onClose,
  onApproved,
  onChanged,
  onMergeInstead,
}: ApproveChatModalProps) {
  const picklists = usePicklists("leads");

  const [name, setName] = useState("");
  const [ownerId, setOwnerId] = useState("");
  const [ownerLabel, setOwnerLabel] = useState("");
  const [leadStatus, setLeadStatus] = useState(connection.default_status ?? "");
  const [leadSource, setLeadSource] = useState(connection.lead_source ?? "");

  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  const [ownersError, setOwnersError] = useState<string | null>(null);

  const [isSaving, setIsSaving] = useState(false);
  const [problem, setProblem] = useState<InboxActionError | null>(null);

  useEffect(() => {
    let cancelled = false;
    userService
      .getLeadOwners()
      .then((data) => {
        if (!cancelled) setOwners(Array.isArray(data) ? data : []);
      })
      .catch((error: unknown) => {
        if (!cancelled) setOwnersError(extractApiError(error, "Couldn't load the list of owners."));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const statusOptions = useMemo<SelectOption[]>(
    () =>
      toSelectOptions(
        picklists.options.lead_status.filter((value) => value !== SYSTEM_NONE),
        connection.default_status,
      ),
    [picklists.options.lead_status, connection.default_status],
  );
  const sourceOptions = useMemo<SelectOption[]>(
    () =>
      toSelectOptions(
        picklists.options.lead_source.filter((value) => value !== SYSTEM_NONE),
        connection.lead_source,
      ),
    [picklists.options.lead_source, connection.lead_source],
  );

  const isClientConflict = problem?.code === "CLIENT_EXISTS";
  const isLeadConflict = problem?.code === "LEAD_EXISTS" && problem.matched?.type === "lead";
  const canSubmit = connection.is_configured && !isSaving && !isClientConflict;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canSubmit) return;

    const payload: ApproveChatPayload = {};
    const trimmed = name.trim();
    if (trimmed) payload.name = trimmed;
    if (ownerId) payload.owner_id = ownerId;
    if (leadStatus && leadStatus !== (connection.default_status ?? "")) payload.lead_status = leadStatus;
    if (leadSource && leadSource !== (connection.lead_source ?? "")) payload.lead_source = leadSource;

    setIsSaving(true);
    setProblem(null);
    try {
      const result = await WhatsAppService.approveChat(chat.id, payload);
      onApproved(result.lead?.name || trimmed || chat.temp_name);
    } catch (error) {
      const parsed = readInboxError(error, "Couldn't approve this chat. Try again.");
      setProblem(parsed);
      // The number is already a client: the row is a Client now, so refresh the list.
      if (parsed.code === "CLIENT_EXISTS") onChanged();
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <Modal isOpen onClose={() => (isSaving ? undefined : onClose())} maxWidthClass="max-w-lg" ariaLabelledBy="wa-approve-title">
      <form onSubmit={(event) => void handleSubmit(event)} noValidate className="flex min-h-0 flex-col">
        <div className="border-b border-line px-5 py-4 pr-12">
          <h2 id="wa-approve-title" className="font-serif text-lg text-fg">
            Approve chat
          </h2>
          <p className="text-sm text-ink-soft">{chat.phone} will become a new lead.</p>
        </div>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          <div>
            <p className="mb-1 text-xs font-medium text-ink-soft">First message</p>
            <p className="max-h-28 overflow-y-auto whitespace-pre-wrap break-words rounded-md border border-line bg-paper/60 px-3 py-2 text-sm text-fg">
              {chat.first_message || "—"}
            </p>
          </div>

          {!connection.is_configured && (
            <p role="status" className="rounded-md border border-amber/40 bg-amber/10 px-3 py-2 text-sm text-fg">
              An owner must be set in{" "}
              <Link href="/dashboard/whatsapp/settings" className="font-medium text-slate hover:underline">
                WhatsApp settings
              </Link>{" "}
              before chats can be approved.
            </p>
          )}

          <div>
            <label htmlFor="wa-approve-name" className="mb-1.5 block text-sm font-medium text-fg">
              Name
            </label>
            <input
              id="wa-approve-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder={chat.temp_name}
              maxLength={150}
              autoComplete="off"
              disabled={isSaving}
              className={inputClass}
            />
            <p className="mt-1 text-xs text-ink-soft">Leave empty to use {chat.temp_name}</p>
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-medium text-fg">Owner</span>
            <OwnerPicker
              owners={owners}
              value={ownerId}
              label={ownerLabel}
              placeholder="Use default assignment"
              onChange={(id, label) => {
                setOwnerId(id);
                setOwnerLabel(label);
              }}
            />
            {ownerId ? (
              <button
                type="button"
                onClick={() => {
                  setOwnerId("");
                  setOwnerLabel("");
                }}
                className="mt-1 text-xs font-medium text-slate hover:underline"
              >
                Use default assignment
              </button>
            ) : (
              <p className="mt-1 text-xs text-ink-soft">The company&apos;s single owner or rotation is used.</p>
            )}
            {ownersError && <p className="mt-1 text-xs text-danger">{ownersError}</p>}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <span className="mb-1.5 block text-sm font-medium text-fg">Lead status</span>
              <Select
                value={leadStatus}
                options={statusOptions}
                onChange={setLeadStatus}
                placeholder="Select a status"
                ariaLabel="Lead status"
                disabled={isSaving}
              />
            </div>
            <div>
              <span className="mb-1.5 block text-sm font-medium text-fg">Lead source</span>
              <Select
                value={leadSource}
                options={sourceOptions}
                onChange={setLeadSource}
                placeholder="Select a source"
                ariaLabel="Lead source"
                disabled={isSaving}
              />
            </div>
          </div>

          {problem && (
            <div
              role="alert"
              className="space-y-2 rounded-md border border-danger/30 bg-danger-soft px-3 py-2 text-sm text-danger"
            >
              <p className="flex items-start gap-2">
                <AlertCircle size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                <span>
                  {problem.message}
                  {isClientConflict && (
                    <>
                      {" "}
                      This number belongs to an existing client
                      {problem.matched?.name ? ` (${problem.matched.name})` : ""}, so the chat now shows under Clients.
                    </>
                  )}
                </span>
              </p>
              {isLeadConflict && problem.matched && (
                <button
                  type="button"
                  onClick={() => onMergeInstead(chat, problem.matched as MatchedRecord)}
                  className="rounded-md border border-danger/30 bg-surface px-3 py-1.5 text-xs font-semibold text-danger transition hover:opacity-90"
                >
                  Merge instead
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-line px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isClientConflict ? "Close" : "Cancel"}
          </button>
          <button
            type="submit"
            disabled={!canSubmit}
            className="flex items-center gap-2 rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white transition hover:bg-ink-2 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-60"
          >
            {isSaving && <Spinner size="sm" className="border-white/30 border-t-white" />}
            Approve
          </button>
        </div>
      </form>
    </Modal>
  );
}

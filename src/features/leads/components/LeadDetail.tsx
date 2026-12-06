"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { backLabelFor, getSafeReturnTo } from "@/shared/utils/returnTo";
import { ChevronDown, MoreVertical } from "lucide-react";
import { LeadService } from "@/features/leads/services/LeadService";
import LeadStatusPipeline from "@/features/leads/components/LeadStatusPipeline";
import LeadStatusChangeModal from "@/features/leads/components/LeadStatusChangeModal";
import LeadFollowUpCard from "@/features/leads/components/LeadFollowUpCard";
import { useLeadStatusChange } from "@/features/leads/hooks/useLeadStatusChange";
import LeadAttentionCard from "@/features/leads/components/LeadAttentionCard";
import LeadSummaryCard from "@/features/leads/components/LeadSummaryCard";
import RecordTimeline from "@/shared/components/RecordTimeline";
import InlineEditRow from "@/shared/components/InlineEditRow";
import { Tabs } from "@/shared/components/Tabs";
import { RecordSection, RecordSectionTitle, recordCardClass, recordGridClass } from "@/shared/components/RecordSection";
import { formatDateTime } from "@/shared/utils/formatDate";
import { useLeadPicklists } from "@/features/picklists/hooks/useLeadPicklists";
import { toSelectOptions } from "@/features/picklists/utils/optionHelpers";
import type { Lead, LeadStatus } from "@/features/leads/types/lead.types";

import CreateTaskFromRecord from "@/shared/components/CreateTaskFromRecord";
import SendMailButton from "@/features/mailing/components/SendMailButton";
import { confirmDelete } from "@/shared/utils/confirmDelete";
import { notifyError } from "@/shared/utils/notify";
import { CALLS_ENABLED } from "@/features/calls/config";
import LogCallFromRecord from "@/features/calls/components/LogCallFromRecord";
import RecordCalls from "@/features/calls/components/RecordCalls";

interface LeadDetailProps {
  lead: Lead;
  onLeadChange: (lead: Lead) => void;
}

type DetailTab = "overview" | "calls" | "timeline";

export default function LeadDetail({ lead, onLeadChange }: LeadDetailProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  // Set when opened from another page (e.g. the WhatsApp "Possible duplicate" link).
  const returnTo = getSafeReturnTo(searchParams.get("returnTo"));
  // "View Lead History" links from converted contacts/accounts open ?tab=timeline;
  // a call's "Back to Lead" link opens ?tab=calls.
  const requestedTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<DetailTab>(
    requestedTab === "timeline" ? "timeline" : requestedTab === "calls" && CALLS_ENABLED ? "calls" : "overview",
  );
  // Bumped when a call is logged from the header so the Calls tab reloads.
  const [callsVersion, setCallsVersion] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // Every role can convert the leads it can see (a Relationship Manager: their own).
  const canConvert = true;
  // Every status change goes through the note / due date dialog.
  const statusChange = useLeadStatusChange({ onChanged: onLeadChange });
  // The company's own Lead Source / Status / Industry / Rating options.
  const { options: picklists } = useLeadPicklists();

  function handleStatusClick(status: LeadStatus) {
    statusChange.requestChange(lead, status);
  }

  // The inline "Lead Status" editors close as soon as a status is picked; the dialog takes over from there.
  async function handleStatusRowSave(status: string) {
    statusChange.requestChange(lead, status);
  }

  async function updateField(field: string, raw: string) {
    const numeric = field === "number_of_employees" || field === "annual_revenue";
    const value = numeric ? (raw.trim() ? Number(raw) : null) : (raw.trim() ? raw : null);
    if (numeric && raw.trim() && Number.isNaN(value)) throw new Error("Invalid number");
    await LeadService.updateLead(lead.id, { [field]: value } as never);
    const updatedLead = await LeadService.getLead(lead.id);
    onLeadChange(updatedLead);
  }

  async function handleDelete() {
    setIsMenuOpen(false);
    if (!await confirmDelete(`Delete ${lead.name || lead.email}? This can't be undone.`)) return;
    try {
      const message = await LeadService.deleteLead(lead.id);
      router.push(`/dashboard/leads?deletedMessage=${encodeURIComponent(message)}`);
    } catch {
      notifyError("Couldn't delete this lead. Try again.");
    }
  }

  const callRelated = { personType: "lead" as const, personId: lead.id, personLabel: lead.name || lead.email || "Lead", accountId: "", accountLabel: "" };

  return (
    <div className="lp-detail mx-auto max-w-5xl">
      <Link href={returnTo ?? "/dashboard/leads"} className="text-sm text-slate hover:text-fg">
        {backLabelFor(returnTo, "← Back to Leads")}
      </Link>

      <div className="lp-detail-head mt-3 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="lp-pop flex h-11 w-11 items-center justify-center rounded-full bg-slate-light text-lg font-semibold text-slate">
            {(lead.name || lead.email || "?").slice(0, 1).toUpperCase()}
          </div>
          <div>
            <h1 className="font-serif text-2xl text-fg">
              {lead.name || "(No name)"}
              {lead.name_pending && (
                <span className="ml-2 inline-flex items-center whitespace-nowrap rounded-full border border-line bg-paper px-2.5 py-0.5 align-middle font-sans text-xs font-medium text-ink-soft">
                  Name pending
                </span>
              )}
              {lead.company_name && (
                <span className="ml-2 text-lg text-ink-soft">- {lead.company_name}</span>
              )}
            </h1>
          </div>
        </div>

        <div className="lp-actions flex flex-wrap items-center justify-end gap-2">
          {canConvert && (
            <Link
              href={`/dashboard/leads/${lead.id}/convert`}
              className="lp-action-primary rounded-md bg-ink px-4 py-2 text-sm font-semibold text-white hover:bg-ink-2"
            >
              Convert
            </Link>
          )}
          {CALLS_ENABLED && <LogCallFromRecord related={callRelated} onLogged={() => setCallsVersion((v) => v + 1)} />}
          <CreateTaskFromRecord related={{ personType: "lead", personId: lead.id, personLabel: lead.name || lead.email || "Lead", accountId: "", accountLabel: "" }} />
          <SendMailButton entity="leads" recordId={lead.id} recordName={lead.name || lead.email || "Lead"} email={lead.email} />
          <Link
            href={`/dashboard/leads/${lead.id}/edit`}
            className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper"
          >
            Edit
          </Link>
          <div className="lp-detail-menu relative">
            <button
              onClick={() => setIsMenuOpen((v) => !v)}
              className="rounded-md border border-line p-2 text-ink-soft hover:bg-paper"
            >
              <MoreVertical size={16} />
            </button>
            {isMenuOpen && (
              <div className="absolute right-0 top-full z-20 mt-1 w-36 rounded-md border border-line bg-surface py-1 shadow-lg">
                <button
                  onClick={handleDelete}
                  className="block w-full px-3 py-1.5 text-left text-sm text-danger hover:bg-danger-soft"
                >
                  Delete
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Saved summary of the lead's history (refreshed on demand); shown above every tab. */}
      <LeadSummaryCard key={lead.id} leadId={lead.id} leadName={lead.name} leadEmail={lead.email} />

      {/* Overview / Calls / Timeline tabs */}
      <Tabs
        tabs={[
          { value: "overview", label: "Overview" },
          ...(CALLS_ENABLED ? [{ value: "calls" as const, label: "Calls" }] : []),
          { value: "timeline", label: "Timeline" },
        ]}
        active={activeTab}
        onChange={setActiveTab}
      />

      <div key={activeTab} className="animate-tab-panel">
      {activeTab === "overview" ? (
        <>
          {/* Follow-up alert: only renders while an alert is pending or overdue. */}
          <LeadAttentionCard lead={lead} onLeadChange={onLeadChange} />

          {/* Status pipeline */}
          <LeadStatusPipeline
            statuses={picklists.lead_status}
            current={lead.lead_status}
            pending={statusChange.pendingStatus}
            onSelect={handleStatusClick}
          />

          {/* Note and due date saved with the current status. */}
          <LeadFollowUpCard lead={lead} onEdit={() => statusChange.requestEdit(lead)} />

          {/* Overview */}
          <div className={`mt-4 ${recordCardClass}`}>
            <RecordSectionTitle>
              Overview
            </RecordSectionTitle>
            <div className={recordGridClass}>
              <Row label="Lead Owner" value={lead.owner?.name} editable={false} />
              <Row label="Email" value={lead.email} onSave={(raw) => updateField("email", raw)} />
              <Row label="Phone" value={lead.phone} onSave={(raw) => updateField("phone", raw)} />
              <Row label="Lead Status" value={lead.lead_status} onSave={handleStatusRowSave} type="select" options={toSelectOptions(picklists.lead_status, lead.lead_status)} />
              <Row label="Description" value={lead.description} onSave={(raw) => updateField("description", raw)} type="textarea" fullWidth />
            </div>
          </div>

          {/* Hide / show full details */}
          <button
            onClick={() => setShowDetails((v) => !v)}
            className="mt-4 flex items-center gap-1 text-sm font-medium text-slate hover:text-fg"
          >
            {showDetails ? "Hide Details" : "Show Details"}
            <ChevronDown size={14} className={`transition ${showDetails ? "rotate-180" : ""}`} />
          </button>

          {/*
            CSS Grid's 0fr -> 1fr trick animates to the content's natural
            height without guessing a max-height value or measuring with JS.
          */}
          <div
            className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${
              showDetails ? "grid-rows-[1fr]" : "grid-rows-[0fr]"
            }`}
          >
            <div className="overflow-hidden">
              <div className="mt-4 space-y-4">
              <RecordSection title="Lead Information">
                <Row label="Lead Owner" value={lead.owner?.name} editable={false} />
                <Row label="Company" value={lead.company_name} onSave={(raw) => updateField("company_name", raw)} />
                <Row label="Name" value={lead.name} onSave={(raw) => updateField("name", raw)} />
                <Row label="Email" value={lead.email} onSave={(raw) => updateField("email", raw)} />
                <Row label="Title" value={lead.title} onSave={(raw) => updateField("title", raw)} />
                <Row label="Fax" value={lead.fax} onSave={(raw) => updateField("fax", raw)} />
                <Row label="Phone" value={lead.phone} onSave={(raw) => updateField("phone", raw)} />
                <Row label="Website" value={lead.website} onSave={(raw) => updateField("website", raw)} />
                <Row label="Mobile" value={lead.mobile_number} onSave={(raw) => updateField("mobile_number", raw)} />
                <Row label="Lead Status" value={lead.lead_status} onSave={handleStatusRowSave} type="select" options={toSelectOptions(picklists.lead_status, lead.lead_status)} />
                <Row label="Lead Source" value={lead.lead_source} onSave={(raw) => updateField("lead_source", raw)} type="select" options={toSelectOptions(picklists.lead_source, lead.lead_source)} />
                <Row label="Rating" value={lead.rating} onSave={(raw) => updateField("rating", raw)} type="select" options={toSelectOptions(picklists.rating, lead.rating)} />
                <Row label="Industry" value={lead.industry} onSave={(raw) => updateField("industry", raw)} type="select" options={toSelectOptions(picklists.industry, lead.industry)} />
                <Row label="No. of Employees" value={lead.number_of_employees} onSave={(raw) => updateField("number_of_employees", raw)} type="number" />
                <Row label="Annual Revenue" value={lead.annual_revenue} onSave={(raw) => updateField("annual_revenue", raw)} type="number" />
              </RecordSection>

              <RecordSection title="Address Information">
                <Row label="Address" value={lead.address} onSave={(raw) => updateField("address", raw)} />
                <Row label="City" value={lead.city} onSave={(raw) => updateField("city", raw)} />
                <Row label="State" value={lead.state} onSave={(raw) => updateField("state", raw)} />
                <Row label="Country" value={lead.country} onSave={(raw) => updateField("country", raw)} />
                <Row label="Zip Code" value={lead.postal_code} onSave={(raw) => updateField("postal_code", raw)} />
              </RecordSection>

              <RecordSection title="System Information">
                <Row label="Created At" value={formatDateTime(lead.created_at)} editable={false} />
                {lead.first_contacted_at && (
                  <Row label="First contacted" value={formatDateTime(lead.first_contacted_at)} editable={false} />
                )}
                <Row label="Updated At" value={formatDateTime(lead.updated_at)} editable={false} />
              </RecordSection>
              </div>
            </div>
          </div>
        </>
      ) : activeTab === "calls" ? (
        <RecordCalls
          kind="lead"
          recordId={lead.id}
          recordName={lead.name || lead.email || "this lead"}
          related={callRelated}
          returnTo={`/dashboard/leads/${lead.id}?tab=calls`}
          refreshKey={callsVersion}
        />
      ) : (
        <Timeline lead={lead} />
      )}
      </div>

      <LeadStatusChangeModal statusChange={statusChange} />
    </div>
  );
}

function Timeline({ lead }: { lead: Lead }) {
  return <RecordTimeline module="leads" recordId={lead.id} />;
}

function Row({
  label, value, fullWidth = false, type = "text", options = [], editable = true, onSave,
}: {
  label: string; value?: string | number | null; fullWidth?: boolean; field?: string;
  type?: "text" | "date" | "number" | "textarea" | "select";
  options?: { value: string; label: string }[]; editable?: boolean;
  onSave?: (raw: string) => Promise<void>;
}) {
  return <InlineEditRow label={label} value={value} fullWidth={fullWidth} type={type} options={options} editable={editable} onSave={onSave} />;
}


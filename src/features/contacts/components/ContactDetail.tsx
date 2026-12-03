"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getSafeReturnTo, withReturnTo } from "@/shared/utils/returnTo";
import { ChevronDown, MoreVertical } from "lucide-react";
import { ContactService } from "@/features/contacts/services/ContactService";
import type { Contact } from "@/features/contacts/types/contact.types";
import ContactSummaryCard from "@/features/contacts/components/ContactSummaryCard";
import RecordTimeline from "@/shared/components/RecordTimeline";
import InlineEditRow from "@/shared/components/InlineEditRow";
import { Tabs } from "@/shared/components/Tabs";
import { RecordSection, RecordSectionTitle, recordCardClass, recordGridClass } from "@/shared/components/RecordSection";
import { formatDateTime } from "@/shared/utils/formatDate";

import { useContactPicklists } from "@/features/picklists/hooks/useLeadPicklists";
import { toSelectOptions } from "@/features/picklists/utils/optionHelpers";
import CreateTaskFromRecord from "@/shared/components/CreateTaskFromRecord";
import SendMailButton from "@/features/mailing/components/SendMailButton";
import { confirmDelete } from "@/shared/utils/confirmDelete";
import { notifyError } from "@/shared/utils/notify";
import { CALLS_ENABLED } from "@/features/calls/config";
import LogCallFromRecord from "@/features/calls/components/LogCallFromRecord";
import RecordCalls from "@/features/calls/components/RecordCalls";
import RecordDeals from "@/features/deals/components/RecordDeals";

interface ContactDetailProps { contact: Contact; onContactChange?: (contact: Contact) => void; }
type DetailTab = "overview" | "calls" | "timeline";

export default function ContactDetail({ contact, onContactChange }: ContactDetailProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const returnTo = getSafeReturnTo(searchParams.get("returnTo"));
  // A call's "Back to Contact" link opens ?tab=calls (or ?tab=timeline).
  const requestedTab = searchParams.get("tab");
  const [activeTab, setActiveTab] = useState<DetailTab>(
    requestedTab === "calls" && CALLS_ENABLED ? "calls" : requestedTab === "timeline" ? "timeline" : "overview",
  );
  // Bumped when a call is logged from the header so the Calls tab reloads.
  const [callsVersion, setCallsVersion] = useState(0);
  const [showDetails, setShowDetails] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // The company's own Lead Source options.
  const { options: picklists } = useContactPicklists();

  async function updateField(field: string, raw: string) {
    if (!onContactChange) return;
    let value: unknown = raw.trim() ? raw : null;
    if (field === "email_opt_out") value = raw === "true";
    await ContactService.updateContact(contact.id, { [field]: value } as never);
    onContactChange(await ContactService.getContact(contact.id));
  }

  async function handleDelete() {
    setIsMenuOpen(false);
    if (!await confirmDelete(`Delete ${contact.name}?`)) return;
    try {
      await ContactService.deleteContact(contact.id);
      router.push("/dashboard/contacts");
    } catch {
      notifyError("Couldn't delete this contact. Try again.");
    }
  }

  const callRelated = { personType: "contact" as const, personId: contact.id, personLabel: contact.name || contact.email || "Contact", accountId: contact.account_id || "", accountLabel: contact.account_name || "" };

  return (
    <div className="lp-detail mx-auto max-w-5xl">
      <Link href={returnTo ?? "/dashboard/contacts"} className="text-sm text-slate hover:text-fg">{returnTo?.startsWith("/dashboard/whatsapp") ? "← Back to WhatsApp" : returnTo ? "← Back to Lead Conversion" : "← Back to Contacts"}</Link>

      <div className="lp-detail-head mt-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="lp-pop flex h-11 w-11 items-center justify-center rounded-full bg-slate-light text-lg font-semibold text-slate">
            {(contact.name || contact.email || "?").slice(0, 1).toUpperCase()}
          </div>
          <div>
            <h1 className="font-serif text-2xl text-fg">{contact.name || "Unnamed Contact"}</h1>
            <p className="text-sm text-ink-soft">{contact.account_name || contact.title || "Contact"}</p>
          </div>
        </div>

        <div className="lp-actions flex flex-wrap items-center justify-end gap-2">
          {CALLS_ENABLED && <LogCallFromRecord related={callRelated} onLogged={() => setCallsVersion((v) => v + 1)} />}
          <CreateTaskFromRecord related={{ personType: "contact", personId: contact.id, personLabel: contact.name || contact.email || "Contact", accountId: contact.account_id || "", accountLabel: contact.account_name || "" }} />
          <SendMailButton entity="contacts" recordId={contact.id} recordName={contact.name || contact.email || "Contact"} email={contact.email} emailOptOut={contact.email_opt_out} />
          <Link href={`/dashboard/contacts/${contact.id}?edit=1`} className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper">Edit</Link>
          <div className="lp-detail-menu relative">
            <button type="button" onClick={() => setIsMenuOpen((v) => !v)} className="rounded-md border border-line p-2 text-ink-soft hover:bg-paper" aria-label="Contact actions">
              <MoreVertical size={16} />
            </button>
            {isMenuOpen && (
              <div className="absolute right-0 top-full z-20 mt-1 w-36 rounded-md border border-line bg-surface py-1 shadow-lg">
                <button type="button" onClick={() => router.push(withReturnTo(`/dashboard/contacts/${contact.id}?edit=1`, returnTo))} className="block w-full px-3 py-2 text-left text-sm text-fg hover:bg-paper">Edit</button>
                <button type="button" onClick={handleDelete} className="block w-full px-3 py-2 text-left text-sm text-danger hover:bg-danger-soft">Delete</button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Saved summary of the contact's history (refreshed on demand); shown above every tab. */}
      <ContactSummaryCard
        key={contact.id}
        contactId={contact.id}
        contactName={contact.name}
        contactEmail={contact.email}
        accountId={contact.account_id}
        accountName={contact.account_name}
      />

      <Tabs
        tabs={[
          { value: "overview", label: "Overview" },
          ...(CALLS_ENABLED ? [{ value: "calls" as const, label: "Calls" }] : []),
          { value: "timeline", label: "Timeline" },
        ]}
        active={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === "timeline" ? (
        <div key="timeline" className="animate-tab-panel">
          <RecordTimeline module="contacts" recordId={contact.id} showLeadOrigin />
        </div>
      ) : activeTab === "calls" ? (
        <div key="calls" className="animate-tab-panel">
          <RecordCalls
            kind="contact"
            recordId={contact.id}
            recordName={contact.name || contact.email || "this contact"}
            related={callRelated}
            returnTo={`/dashboard/contacts/${contact.id}?tab=calls`}
            refreshKey={callsVersion}
          />
        </div>
      ) : (
        <div className="animate-tab-panel">
          <div className={`mt-4 ${recordCardClass}`}>
            <RecordSectionTitle>Overview</RecordSectionTitle>
            <div className={recordGridClass}>
              <Row label="Contact Owner" value={contact.contact_owner_name} editable={false} />
              <Row label="Company" value={contact.account_name} editable={false} />
              <Row label="Email" value={contact.email} onSave={(raw) => updateField("email", raw)} />
              <Row label="Phone" value={contact.phone} onSave={(raw) => updateField("phone", raw)} />
              <Row label="Mobile" value={contact.mobile} onSave={(raw) => updateField("mobile", raw)} />
              <Row label="Title" value={contact.title} onSave={(raw) => updateField("title", raw)} />
            </div>
          </div>

          <RecordDeals
            kind="contact"
            recordId={contact.id}
            recordName={contact.name || contact.email || "this contact"}
            returnTo={`/dashboard/contacts/${contact.id}`}
            account={contact.account_id ? { id: contact.account_id, label: contact.account_name || "Company" } : undefined}
          />

          <button type="button" onClick={() => setShowDetails((v) => !v)} className="mt-4 flex items-center gap-1 text-sm font-medium text-slate hover:text-fg">
            {showDetails ? "Hide Details" : "Show Details"}
            <ChevronDown size={14} className={`transition ${showDetails ? "rotate-180" : ""}`} />
          </button>

          <div className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${showDetails ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
            <div className="overflow-hidden">
              <div className="mt-4 space-y-4">
                <RecordSection title="Contact Information">
                  <Row label="Contact Owner" value={contact.contact_owner_name} editable={false} />
                  <Row label="Company Name" value={contact.account_name} editable={false} />
                  <Row label="Name" value={contact.name} onSave={(raw) => updateField("name", raw)} />
                  <Row label="Title" value={contact.title} onSave={(raw) => updateField("title", raw)} />
                  <Row label="Email" value={contact.email} onSave={(raw) => updateField("email", raw)} />
                  <Row label="Secondary Email" value={contact.secondary_email} onSave={(raw) => updateField("secondary_email", raw)} />
                  <Row label="Phone" value={contact.phone} onSave={(raw) => updateField("phone", raw)} />
                  <Row label="Mobile" value={contact.mobile} onSave={(raw) => updateField("mobile", raw)} />
                  <Row label="Home Phone" value={contact.home_phone} onSave={(raw) => updateField("home_phone", raw)} />
                  <Row label="Other Phone" value={contact.other_phone} onSave={(raw) => updateField("other_phone", raw)} />
                  <Row label="Department" value={contact.department} onSave={(raw) => updateField("department", raw)} />
                  <Row label="Lead Source" value={contact.lead_source} type="select" options={toSelectOptions(picklists.lead_source, contact.lead_source)} onSave={(raw) => updateField("lead_source", raw)} />
                  <Row label="Vendor Name" value={contact.vendor_name} onSave={(raw) => updateField("vendor_name", raw)} />
                  <Row label="Date of Birth" value={contact.date_of_birth} type="date" onSave={(raw) => updateField("date_of_birth", raw)} />
                  <Row label="Assistant" value={contact.assistant} onSave={(raw) => updateField("assistant", raw)} />
                  <Row label="Assistant Phone" value={contact.assistant_phone} onSave={(raw) => updateField("assistant_phone", raw)} />
                  <Row label="Reporting To" value={contact.reporting_to_name} editable={false} />
                  <Row label="Email Opt Out" value={contact.email_opt_out ? "true" : "false"} displayValue={contact.email_opt_out ? "Yes" : "No"} type="select" options={[{value:"false",label:"No"},{value:"true",label:"Yes"}]} onSave={(raw) => updateField("email_opt_out", raw)} />
                </RecordSection>
                <RecordSection title="Address Information">
                  <Row label="Mailing Address" value={contact.mailing_address} onSave={(raw) => updateField("mailing_address", raw)} />
                  <Row label="Mailing City" value={contact.mailing_city} onSave={(raw) => updateField("mailing_city", raw)} />
                  <Row label="Mailing State" value={contact.mailing_state} onSave={(raw) => updateField("mailing_state", raw)} />
                  <Row label="Mailing Country" value={contact.mailing_country} onSave={(raw) => updateField("mailing_country", raw)} />
                  <Row label="Mailing Postal Code" value={contact.mailing_postal_code} onSave={(raw) => updateField("mailing_postal_code", raw)} />
                  <Row label="Other Address" value={contact.other_address} onSave={(raw) => updateField("other_address", raw)} />
                </RecordSection>
                <RecordSection title="Description Information"><Row label="Description" value={contact.description} type="textarea" onSave={(raw) => updateField("description", raw)} fullWidth /></RecordSection>
                <RecordSection title="System Information">
                  <Row label="Created At" value={formatDateTime(contact.created_at)} editable={false} />
                  <Row label="Updated At" value={formatDateTime(contact.updated_at)} editable={false} />
                </RecordSection>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, fullWidth = false, type = "text", options = [], editable = true, displayValue, onSave }: {
  label: string; value?: string | number | null; fullWidth?: boolean; type?: "text" | "date" | "number" | "textarea" | "select";
  options?: { value: string; label: string }[]; editable?: boolean; displayValue?: string; onSave?: (raw: string) => Promise<void>;
}) {
  return <InlineEditRow label={label} value={value} displayValue={displayValue} fullWidth={fullWidth} type={type} options={options} editable={editable} onSave={onSave} />;
}

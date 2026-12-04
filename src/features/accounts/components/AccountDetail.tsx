"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { getSafeReturnTo, withReturnTo } from "@/shared/utils/returnTo";
import { ChevronDown, MoreVertical } from "lucide-react";
import { AccountService } from "@/features/accounts/services/AccountService";
import type { Account } from "@/features/accounts/types/account.types";
import AccountSummaryCard from "@/features/accounts/components/AccountSummaryCard";
import RecordTimeline from "@/shared/components/RecordTimeline";
import InlineEditRow from "@/shared/components/InlineEditRow";
import { Tabs } from "@/shared/components/Tabs";
import { RecordSection, RecordSectionTitle, recordCardClass, recordGridClass } from "@/shared/components/RecordSection";
import { formatDateTime } from "@/shared/utils/formatDate";
import type { AccountContactSummary } from "@/features/accounts/types/account.types";
import { useAccountPicklists } from "@/features/picklists/hooks/useLeadPicklists";
import { toSelectOptions } from "@/features/picklists/utils/optionHelpers";
import { ContactService } from "@/features/contacts/services/ContactService";
import CreateTaskFromRecord from "@/shared/components/CreateTaskFromRecord";
import SendMailButton from "@/features/mailing/components/SendMailButton";
import AccountDocuments from "@/features/accounts/components/AccountDocuments";
import { isRelationshipManager } from "@/features/auth/types/auth.types";
import { authService } from "@/features/auth/services/authService";
import RecordDeals from "@/features/deals/components/RecordDeals";

import { confirmDelete } from "@/shared/utils/confirmDelete";
import { notifyError } from "@/shared/utils/notify";

interface AccountDetailProps {
  account: Account;
  onAccountChange?: (account: Account) => void;
}

type DetailTab = "overview" | "timeline";

export default function AccountDetail({ account, onAccountChange }: AccountDetailProps) {
  const router = useRouter();
  const returnTo = getSafeReturnTo(useSearchParams().get("returnTo"));
  const [activeTab, setActiveTab] = useState<DetailTab>("overview");
  const [showDetails, setShowDetails] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  // A Relationship Manager can view every company but not edit or delete it.
  const [readOnly] = useState(() => isRelationshipManager(authService.getSessionUser()));
  // The company's own Industry / Rating / Ownership options.
  const { options: picklists } = useAccountPicklists();
  const [associatedContacts, setAssociatedContacts] = useState<AccountContactSummary[]>(account.contacts ?? []);

  useEffect(() => {
    if (account.contacts?.length) { setAssociatedContacts(account.contacts); return; }
    ContactService.getContacts().then((rows) => {
      setAssociatedContacts(rows.filter((contact) => contact.account_id === account.id).map((contact) => ({ id: contact.id, name: contact.name, email: contact.email, phone: contact.phone, mobile: contact.mobile })));
    }).catch(() => setAssociatedContacts([]));
  }, [account.contacts, account.id]);

  async function updateField(field: string, raw: string) {
    if (!onAccountChange) return;

    const numeric = field === "annual_revenue" || field === "employees";
    const value = numeric
      ? raw.trim()
        ? Number(raw)
        : null
      : raw.trim()
        ? raw
        : null;

    if (numeric && raw.trim() && Number.isNaN(value)) {
      throw new Error("Invalid number");
    }

    // The Accounts update endpoint uses PUT and expects the complete
    // account payload. Inline editing sends only one changed field, so
    // merge that field with the current record before sending it.
    const payload = {
      account_owner_id: account.account_owner_id,
      account_name: account.account_name,
      account_site: account.account_site,
      account_number: account.account_number,
      account_type: account.account_type,
      industry: account.industry,
      annual_revenue: account.annual_revenue,
      rating: account.rating,
      phone: account.phone,
      website: account.website,
      ticker_symbol: account.ticker_symbol,
      ownership: account.ownership,
      employees: account.employees,
      sic_code: account.sic_code,
      billing_address: account.billing_address,
      billing_city: account.billing_city,
      billing_state: account.billing_state,
      billing_country: account.billing_country,
      billing_postal_code: account.billing_postal_code,
      description: account.description,
      [field]: value,
    };

    await AccountService.updateAccount(account.id, payload);
    onAccountChange(await AccountService.getAccount(account.id));
  }

  async function handleDelete() {
    setIsMenuOpen(false);
    if (!await confirmDelete(`Delete ${account.account_name}?`)) return;
    try {
      await AccountService.deleteAccount(account.id);
      router.push("/dashboard/accounts");
    } catch {
      notifyError("Couldn't delete this company. Try again.");
    }
  }

  return (
    <div className="lp-detail mx-auto max-w-5xl">
      <Link href={returnTo ?? "/dashboard/accounts"} className="text-sm text-slate hover:text-fg">
        {returnTo?.startsWith("/dashboard/whatsapp") ? "← Back to WhatsApp" : returnTo ? "← Back to Lead Conversion" : "← Back to Companies"}
      </Link>

      <div className="lp-detail-head mt-3 flex items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="lp-pop flex h-11 w-11 items-center justify-center rounded-full bg-slate-light text-lg font-semibold text-slate">
            {account.account_name?.trim()?.charAt(0).toUpperCase() || "?"}
          </div>
          <div>
            <h1 className="font-serif text-2xl text-fg">{account.account_name || "Unnamed Company"}</h1>
            <p className="text-sm text-ink-soft">{account.industry || "Company"}</p>
          </div>
        </div>

        <div className="lp-actions flex flex-wrap items-center justify-end gap-2">
          <CreateTaskFromRecord related={{ personType: "", personId: "", personLabel: "", accountId: account.id, accountLabel: account.account_name }} />
          <SendMailButton entity="accounts" recordId={account.id} recordName={account.account_name || "Company"} />
          {!readOnly && (
          <Link
            href={`/dashboard/accounts/${account.id}?edit=1`}
            className="rounded-md border border-line px-4 py-2 text-sm font-medium text-fg hover:bg-paper"
          >
            Edit
          </Link>
          )}
          {!readOnly && (
          <div className="lp-detail-menu relative">
            <button
              type="button"
              onClick={() => setIsMenuOpen((v) => !v)}
              className="rounded-md border border-line p-2 text-ink-soft hover:bg-paper"
              aria-label="Company actions"
            >
              <MoreVertical size={16} />
            </button>
            {isMenuOpen && (
              <div className="absolute right-0 top-full z-20 mt-1 w-36 rounded-md border border-line bg-surface py-1 shadow-lg">
                <button
                  type="button"
                  onClick={() => router.push(withReturnTo(`/dashboard/accounts/${account.id}?edit=1`, returnTo))}
                  className="block w-full px-3 py-2 text-left text-sm text-fg hover:bg-paper"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  className="block w-full px-3 py-2 text-left text-sm text-danger hover:bg-danger-soft"
                >
                  Delete
                </button>
              </div>
            )}
          </div>
          )}
        </div>
      </div>

      {/* Saved summary of the account's history (refreshed on demand); shown above every tab. */}
      <AccountSummaryCard key={account.id} accountId={account.id} accountName={account.account_name} />

      <Tabs
        tabs={[
          { value: "overview", label: "Overview" },
          { value: "timeline", label: "Timeline" },
        ]}
        active={activeTab}
        onChange={setActiveTab}
      />

      {activeTab === "timeline" ? (
        <div key="timeline" className="animate-tab-panel">
          <RecordTimeline module="accounts" recordId={account.id} showLeadOrigin />
        </div>
      ) : (
        <div className="animate-tab-panel">
          <div className={`mt-4 ${recordCardClass}`}>
            <RecordSectionTitle>Overview</RecordSectionTitle>
            <div className={recordGridClass}>
              <Row label="Company Owner" value={account.account_owner_name} editable={false} />
              <Row label="Website" value={account.website} onSave={(raw) => updateField("website", raw)} />
              <Row label="Phone" value={account.phone} onSave={(raw) => updateField("phone", raw)} />
              <Row label="Industry" value={account.industry} type="select" options={toSelectOptions(picklists.industry, account.industry)} onSave={(raw) => updateField("industry", raw)} />
            </div>
          </div>

          <RecordDeals
            kind="account"
            recordId={account.id}
            recordName={account.account_name || "this company"}
            returnTo={`/dashboard/accounts/${account.id}`}
          />

          <AccountDocuments accountId={account.id} initialDocuments={account.documents} />

          <button
            type="button"
            onClick={() => setShowDetails((v) => !v)}
            className="mt-4 flex items-center gap-1 text-sm font-medium text-slate hover:text-fg"
          >
            {showDetails ? "Hide Details" : "Show Details"}
            <ChevronDown size={14} className={`transition ${showDetails ? "rotate-180" : ""}`} />
          </button>

          <div className={`grid transition-[grid-template-rows] duration-300 ease-in-out ${showDetails ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
            <div className="overflow-hidden">
              <div className="mt-4 space-y-4">
                <RecordSection title="Company Information">
                  <Row label="Company Owner" value={account.account_owner_name} editable={false} />
                  <Row label="Company Name" value={account.account_name} onSave={(raw) => updateField("account_name", raw)} />
                  <Row label="Company Site" value={account.account_site} onSave={(raw) => updateField("account_site", raw)} />
                  <Row label="Company Number" value={account.account_number} onSave={(raw) => updateField("account_number", raw)} />
                  <Row label="Company Type" value={account.account_type} onSave={(raw) => updateField("account_type", raw)} />
                  <Row label="Ownership" value={account.ownership} type="select" options={toSelectOptions(picklists.ownership, account.ownership)} onSave={(raw) => updateField("ownership", raw)} />
                  <Row label="Website" value={account.website} onSave={(raw) => updateField("website", raw)} />
                  <Row label="Phone" value={account.phone} onSave={(raw) => updateField("phone", raw)} />
                  <Row label="Industry" value={account.industry} type="select" options={toSelectOptions(picklists.industry, account.industry)} onSave={(raw) => updateField("industry", raw)} />
                  <Row label="Rating" value={account.rating} type="select" options={toSelectOptions(picklists.rating, account.rating)} onSave={(raw) => updateField("rating", raw)} />
                  <Row label="No. of Employees" value={account.employees} type="number" onSave={(raw) => updateField("employees", raw)} />
                  <Row label="Annual Revenue" value={account.annual_revenue} type="number" onSave={(raw) => updateField("annual_revenue", raw)} />
                  <Row label="Ticker Symbol" value={account.ticker_symbol} onSave={(raw) => updateField("ticker_symbol", raw)} />
                  <Row label="SIC Code" value={account.sic_code} onSave={(raw) => updateField("sic_code", raw)} />
                </RecordSection>

                <RecordSection title="Billing Address">
                  <Row label="Billing Address" value={account.billing_address} onSave={(raw) => updateField("billing_address", raw)} />
                  <Row label="Billing City" value={account.billing_city} onSave={(raw) => updateField("billing_city", raw)} />
                  <Row label="Billing State" value={account.billing_state} onSave={(raw) => updateField("billing_state", raw)} />
                  <Row label="Billing Country" value={account.billing_country} onSave={(raw) => updateField("billing_country", raw)} />
                  <Row label="Billing Postal Code" value={account.billing_postal_code} onSave={(raw) => updateField("billing_postal_code", raw)} />
                </RecordSection>

                <RecordSection title="Description Information">
                  <Row label="Description" value={account.description} type="textarea" onSave={(raw) => updateField("description", raw)} fullWidth />
                </RecordSection>

          <div className={`mt-4 ${recordCardClass}`}>
            <h3 className="mb-4 text-xs font-semibold uppercase tracking-wide text-ink-soft">Associated Contacts</h3>
            {associatedContacts.length === 0 ? (
              <p className="text-sm text-ink-soft">No contacts are associated with this company.</p>
            ) : (
              <div className="divide-y divide-line">
                {associatedContacts.map((contact) => (
                  <Link key={contact.id} href={`/dashboard/contacts/${contact.id}`} className="flex items-center justify-between gap-4 py-3 hover:bg-paper">
                    <div><p className="text-sm font-medium text-slate">{contact.name}</p><p className="text-xs text-ink-soft">{contact.email || contact.phone || contact.mobile || "No contact details"}</p></div>
                    <span className="text-xs text-ink-soft">View</span>
                  </Link>
                ))}
              </div>
            )}
          </div>

                <RecordSection title="System Information">
                  <Row label="Created At" value={formatDateTime(account.created_at)} editable={false} />
                  <Row label="Updated At" value={formatDateTime(account.updated_at)} editable={false} />
                </RecordSection>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Row({ label, value, fullWidth = false, type = "text", options = [], editable = true, onSave }: {
  label: string; value?: string | number | null; fullWidth?: boolean; type?: "text" | "date" | "number" | "textarea" | "select";
  options?: { value: string; label: string }[]; editable?: boolean; onSave?: (raw: string) => Promise<void>;
}) {
  const [readOnly] = useState(() => isRelationshipManager(authService.getSessionUser()));
  return <InlineEditRow label={label} value={value} fullWidth={fullWidth} type={type} options={options} editable={editable && !readOnly} onSave={onSave} />;
}

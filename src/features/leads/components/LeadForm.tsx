"use client";

import FormWarning from "@/shared/components/FormWarning";
import { useNoChangeGuard } from "@/shared/hooks/useNoChangeGuard";
import { useEffect, useState, type FormEvent } from "react";
import { CalendarClock, ChevronDown } from "lucide-react";
import { userService } from "@/features/users/services/userService";
import type { LeadOwnerOption } from "@/features/auth/types/auth.types";
import { authService } from "@/features/auth/services/authService";
import { isRelationshipManager } from "@/features/auth/types/auth.types";
import OwnerPicker from "@/shared/components/OwnerPicker";
import Spinner from "@/shared/components/Spinner";
import {
  Field,
  FormHeader,
  inputClass,
  primaryButtonClass,
  secondaryButtonClass,
  Section,
} from "@/shared/components/FormLayout";
import ModernStatusSelect from "@/shared/components/ModernStatusSelect";
import { DateTimeInput } from "@/shared/components/DateInput";
import { useLeadPicklists } from "@/features/picklists/hooks/useLeadPicklists";
import {
  leadStatusRequiresDueDate,
  toSelectOptions,
  toStatusOptions,
} from "@/features/picklists/utils/optionHelpers";
import { isPastValue, localValueToIso } from "@/features/leads/utils/followUpPresets";
import {
  type CreateLeadPayload,
  type Lead,
  type LeadIndustry,
  type LeadRating,
  type LeadSource,
  type LeadStatus,
} from "@/features/leads/types/lead.types";
import Select from "@/shared/components/Select";
import ValidatedInput from "@/shared/components/ValidatedInput";
import { allContactFieldErrors } from "@/shared/utils/contactFieldRules";
import { extractApiErrors } from "@/shared/utils/apiError";
import FormErrorMessage from "@/shared/components/FormErrorMessage";
import { useFormError } from "@/shared/hooks/useFormError";

interface LeadFormProps {
  mode: "create" | "edit";
  initialLead?: Lead;
  onSubmit: (payload: CreateLeadPayload) => Promise<void>;
  onSaveAndNext?: (payload: CreateLeadPayload) => Promise<void>;
  onCancel: () => void;
}

interface FormState {
  owner_id: string;
  ownerLabel: string;
  name: string;
  title: string;
  company_name: string;
  email: string;
  phone: string;
  mobile_number: string;
  fax: string;
  website: string;
  lead_source: LeadSource;
  lead_status: LeadStatus;
  industry: LeadIndustry;
  rating: LeadRating;
  number_of_employees: string;
  annual_revenue: string;
  address: string;
  city: string;
  state: string;
  country: string;
  postal_code: string;
  description: string;
}

/**
 * A rejected value comes back as a 400 `{ detail, errors? }` — show every
 * message (e.g. duplicate email *and* duplicate phone) as-is.
 */
function saveErrorMessages(error: unknown): string[] {
  const fallback = "Couldn't save this lead. Check the fields and try again.";
  const response = (error as { response?: { status?: number; data?: { detail?: unknown } } } | null)?.response;
  if (response?.status === 400 && typeof response.data?.detail === "string") {
    return extractApiErrors(error, fallback);
  }
  return [fallback];
}

function emptyForm(): FormState {
  return {
    owner_id: "",
    ownerLabel: "",
    name: "",
    title: "",
    company_name: "",
    email: "",
    phone: "",
    mobile_number: "",
    fax: "",
    website: "",
    lead_source: "None",
    lead_status: "None",
    industry: "None",
    rating: "None",
    number_of_employees: "",
    annual_revenue: "",
    address: "",
    city: "",
    state: "",
    country: "",
    postal_code: "",
    description: "",
  };
}

function formFromLead(lead: Lead): FormState {
  return {
    owner_id: lead.owner?.id ?? "",
    ownerLabel: lead.owner?.name ?? "",
    name: lead.name ?? "",
    title: lead.title ?? "",
    company_name: lead.company_name ?? "",
    email: lead.email ?? "",
    phone: lead.phone ?? "",
    mobile_number: lead.mobile_number ?? "",
    fax: lead.fax ?? "",
    website: lead.website ?? "",
    lead_source: lead.lead_source ?? "None",
    lead_status: lead.lead_status ?? "None",
    industry: lead.industry ?? "None",
    rating: lead.rating ?? "None",
    number_of_employees: lead.number_of_employees?.toString() ?? "",
    annual_revenue: lead.annual_revenue?.toString() ?? "",
    address: lead.address ?? "",
    city: lead.city ?? "",
    state: lead.state ?? "",
    country: lead.country ?? "",
    postal_code: lead.postal_code ?? "",
    description: lead.description ?? "",
  };
}

export default function LeadForm({
  mode,
  initialLead,
  onSubmit,
  onSaveAndNext,
  onCancel,
}: LeadFormProps) {
  const [form, setForm] = useState<FormState>(() =>
    initialLead ? formFromLead(initialLead) : emptyForm()
  );
  const { warning, isUnchanged } = useNoChangeGuard(form, mode === "edit");
  const [owners, setOwners] = useState<LeadOwnerOption[]>([]);
  // A Relationship Manager can only own their own leads, so the owner is fixed.
  const [ownerLocked] = useState(() => isRelationshipManager(authService.getSessionUser()));
  // The company's own Lead Source / Status / Industry / Rating options.
  const { options: picklists, colors: picklistColors, requiresDueDate } = useLeadPicklists();
  // Changing the status while editing also asks for the next follow-up date.
  const [followUpDue, setFollowUpDue] = useState("");
  const [error, setError, errorRef] = useFormError();
  const [notice, setNotice] = useState<string | null>(null);
  const [attempted, setAttempted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSavingNext, setIsSavingNext] = useState(false);
  // Create starts with a quick form; edit always shows every field.
  const [showMore, setShowMore] = useState(mode === "edit");

  function defaultOwnerToCurrentUser() {
    const current = authService.getSessionUser();
    if (current) {
      update("owner_id", current.id);
      update("ownerLabel", current.name);
    }
  }

  // Default the owner to the signed-in user on create, and load the
  // owner picker's options either way.
  useEffect(() => {
    userService
      .getLeadOwners()
      .then(setOwners)
      .catch(() => setOwners([]));

    if (mode === "create") {
      defaultOwnerToCurrentUser();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mode]);

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [key]: value }));
  }

  const statusChanged = mode === "edit" && !!initialLead && form.lead_status !== initialLead.lead_status;
  const dueRequired = statusChanged && leadStatusRequiresDueDate(requiresDueDate, form.lead_status);

  function buildPayload(): (CreateLeadPayload & { next_due_date?: string | null }) | null {
    setAttempted(true);
    // Collect every problem so the banner lists them all, not just the first.
    const problems = [
      ...(form.name.trim() ? [] : ["Name is required."]),
      ...(dueRequired && !followUpDue
        ? [`A next follow-up date is required for the “${form.lead_status}” status.`]
        : []),
      ...(statusChanged && followUpDue && isPastValue(followUpDue) ? ["The next follow-up date has already passed."] : []),
      ...allContactFieldErrors([
        ["phone", form.phone, true],
        ["email", form.email],
        ["phone", form.mobile_number],
      ]),
    ];
    if (problems.length > 0) {
      setError(problems);
      return null;
    }
    setError(null);
    const dueIso = statusChanged && followUpDue ? localValueToIso(followUpDue) : null;
    return {
      ...(dueIso ? { next_due_date: dueIso } : {}),
      name: form.name.trim(),
      company_name: form.company_name.trim() || null,
      owner_id: form.owner_id,
      email: form.email.trim() || null,
      title: form.title.trim() || null,
      phone: form.phone.trim() || null,
      mobile_number: form.mobile_number.trim() || null,
      fax: form.fax.trim() || null,
      website: form.website.trim() || null,
      lead_source: form.lead_source,
      lead_status: form.lead_status,
      industry: form.industry,
      rating: form.rating,
      number_of_employees: form.number_of_employees ? Number(form.number_of_employees) : null,
      annual_revenue: form.annual_revenue ? Number(form.annual_revenue) : null,
      address: form.address.trim() || null,
      city: form.city.trim() || null,
      state: form.state.trim() || null,
      country: form.country.trim() || null,
      postal_code: form.postal_code.trim() || null,
      description: form.description.trim() || null,
    };
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (isUnchanged()) return;
    const payload = buildPayload();
    if (!payload) return;

    setIsSubmitting(true);
    try {
      await onSubmit(payload);
    } catch (err) {
      setError(saveErrorMessages(err));
      setIsSubmitting(false);
    }
  }

  async function handleSaveAndNext() {
    if (!onSaveAndNext) return;
    if (isUnchanged()) return;
    const payload = buildPayload();
    if (!payload) return;

    setIsSavingNext(true);
    try {
      await onSaveAndNext(payload);
      if (mode === "create") {
        // Stay on the page, ready for the next lead — mirrors Zoho's
        // "Save and New." Edit mode navigates away, so no reset needed there.
        setForm(emptyForm());
        setAttempted(false);
        defaultOwnerToCurrentUser();
        setNotice("Lead created successfully. Ready for the next one.");
        window.setTimeout(() => setNotice(null), 3000);
      }
    } catch (err) {
      setError(saveErrorMessages(err));
    } finally {
      setIsSavingNext(false);
    }
  }

  return (
    <form onSubmit={handleSubmit}>
      <FormHeader
        title={mode === "create" ? "Create Lead" : "Edit Lead"}
        subtitle={mode === "create" ? "Add a new lead to your pipeline." : "Update this lead's details."}
      >
        <button type="button" onClick={onCancel} className={secondaryButtonClass}>
          Cancel
        </button>
        {onSaveAndNext && (
          <button
            type="button"
            onClick={handleSaveAndNext}
            disabled={isSavingNext || isSubmitting}
            className={secondaryButtonClass}
          >
            {isSavingNext && <Spinner size="sm" />}
            {isSavingNext ? "Saving…" : "Save and Next"}
          </button>
        )}
        <button type="submit" disabled={isSubmitting || isSavingNext} className={primaryButtonClass}>
          {isSubmitting && <Spinner size="sm" className="border-white/30 border-t-white" />}
          {isSubmitting ? "Saving…" : "Save"}
        </button>
      </FormHeader>

      {warning && <FormWarning message={warning} className="mt-4" />}
      {error && (
        <FormErrorMessage message={error} errorRef={errorRef} />
      )}

      {/* Quick form — the only fields shown when creating a lead. */}
      <Section title="Lead Information" last={mode === "create"}>
        <Field label="Lead Owner">
          <OwnerPicker
            owners={owners}
            value={form.owner_id}
            label={form.ownerLabel}
            disabled={ownerLocked}
            onChange={(id, label) => {
              update("owner_id", id);
              update("ownerLabel", label);
            }}
          />
        </Field>
        <Field label="Name" required>
          <input
            value={form.name}
            onChange={(e) => update("name", e.target.value)}
            className={inputClass}
            placeholder="Priya Sharma"
          />
        </Field>

        <Field label="Phone" required>
          <ValidatedInput
            kind="phone"
            value={form.phone}
            onChange={(value) => update("phone", value)}
            required
            placeholder="98765 43210"
            showError={attempted}
            duplicateCheck={{ excludeType: "lead", excludeId: initialLead?.id, originalValue: initialLead?.phone ?? "" }}
          />
        </Field>
        <Field label="Email">
          <ValidatedInput
            kind="email"
            value={form.email}
            onChange={(value) => update("email", value)}
            placeholder="priya.sharma@acmeindustries.com"
            showError={attempted}
            duplicateCheck={{ excludeType: "lead", excludeId: initialLead?.id, originalValue: initialLead?.email ?? "" }}
          />
        </Field>

        <Field label="Lead Source">
          <Select
            value={form.lead_source}
            onChange={(next) => update("lead_source", next as LeadSource)}
            ariaLabel="Lead source"
            options={toSelectOptions(picklists.lead_source, form.lead_source)}
          />
        </Field>

        <Field label="Description" fullWidth>
          <textarea
            value={form.description}
            onChange={(e) => update("description", e.target.value)}
            className={`${inputClass} min-h-[96px] resize-y`}
            placeholder="Requested a product demo and pricing details."
          />
        </Field>
      </Section>

      {mode === "create" && (
        <button
          type="button"
          onClick={() => setShowMore((value) => !value)}
          aria-expanded={showMore}
          className="mt-4 flex items-center gap-1 text-sm font-medium text-slate hover:text-fg"
        >
          {showMore ? "Show less" : "Show more"}
          <ChevronDown size={14} className={`transition ${showMore ? "rotate-180" : ""}`} />
        </button>
      )}

      {/* Everything else — shown on edit, or after "Show more" on create. */}
      {showMore && (
        <div className="animate-fade-in">
          <Section title="More Information">
            <Field label="Company">
              <input
                value={form.company_name}
                onChange={(e) => update("company_name", e.target.value)}
                className={inputClass}
                placeholder="Acme Industries Pvt Ltd"
              />
            </Field>
            <Field label="Title">
              <input
                value={form.title}
                onChange={(e) => update("title", e.target.value)}
                className={inputClass}
                placeholder="Operations Manager"
              />
            </Field>

            <Field label="Fax">
              <input
                value={form.fax}
                onChange={(e) => update("fax", e.target.value)}
                className={inputClass}
                placeholder="+91 80 4123 4567"
              />
            </Field>
            <Field label="Website">
              <input
                value={form.website}
                onChange={(e) => update("website", e.target.value)}
                className={inputClass}
                placeholder="https://www.acmeindustries.com"
              />
            </Field>

            <Field label="Mobile">
              <ValidatedInput
            kind="phone"
            value={form.mobile_number}
            onChange={(value) => update("mobile_number", value)}
            placeholder="98765 43210"
            showError={attempted}
            duplicateCheck={{ excludeType: "lead", excludeId: initialLead?.id, originalValue: initialLead?.mobile_number ?? "" }}
          />
            </Field>
            <Field label="Lead Status">
              <ModernStatusSelect
                value={form.lead_status}
                onChange={(value) => update("lead_status", value as LeadStatus)}
                fullWidth
                options={toStatusOptions(picklists.lead_status, form.lead_status, picklistColors.lead_status)}
              />
            </Field>

            {statusChanged && (
              <div
                className={`animate-fade-in-up rounded-xl border p-3.5 transition-colors duration-300 sm:col-span-2 ${
                  !dueRequired
                    ? "border-line bg-paper/50"
                    : followUpDue
                      ? "border-success/30 bg-success-soft/40"
                      : attempted
                        ? "border-danger/40 bg-danger-soft/50"
                        : "border-amber/40 bg-amber/5"
                }`}
              >
                <div className="mb-2 flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                  <span className="flex items-center gap-1.5 text-[13px] font-semibold tracking-wide text-fg">
                    <CalendarClock size={15} aria-hidden="true" className="text-amber-dark" />
                    Next follow-up
                    {dueRequired && (
                      <span aria-hidden="true" className="text-danger">
                        *
                      </span>
                    )}
                  </span>
                  <span className="text-xs text-ink-soft">
                    {dueRequired ? `Required for “${form.lead_status}”` : "Optional"}
                  </span>
                </div>
                <DateTimeInput value={followUpDue} onChange={setFollowUpDue} ariaLabel="Next follow-up" />
                {attempted && dueRequired && !followUpDue && (
                  <p role="alert" className="mt-1.5 text-xs text-danger">
                    Choose a follow-up date to save this status.
                  </p>
                )}
              </div>
            )}

            <Field label="Rating">
              <Select
                value={form.rating}
                onChange={(next) => update("rating", next as LeadRating)}
                ariaLabel="Rating"
                options={toSelectOptions(picklists.rating, form.rating)}
              />
            </Field>
            <Field label="Industry">
              <Select
                value={form.industry}
                onChange={(next) => update("industry", next as LeadIndustry)}
                ariaLabel="Industry"
                options={toSelectOptions(picklists.industry, form.industry)}
              />
            </Field>

            <Field label="No. of Employees">
              <input
                type="number"
                min="0"
                value={form.number_of_employees}
                onChange={(e) => update("number_of_employees", e.target.value)}
                className={inputClass}
                placeholder="250"
              />
            </Field>
            <Field label="Annual Revenue">
              <input
                type="number"
                min="0"
                value={form.annual_revenue}
                onChange={(e) => update("annual_revenue", e.target.value)}
                className={inputClass}
                placeholder="50000000"
              />
            </Field>
          </Section>

          <Section title="Address Information" last>
            <Field label="Country / Region">
              <input
                value={form.country}
                onChange={(e) => update("country", e.target.value)}
                className={inputClass}
                placeholder="India"
              />
            </Field>
            <Field label="City">
              <input
                value={form.city}
                onChange={(e) => update("city", e.target.value)}
                className={inputClass}
                placeholder="Bengaluru"
              />
            </Field>

            <Field label="Address" fullWidth>
              <input
                value={form.address}
                onChange={(e) => update("address", e.target.value)}
                className={inputClass}
                placeholder="21, MG Road"
              />
            </Field>

            <Field label="State / Province">
              <input
                value={form.state}
                onChange={(e) => update("state", e.target.value)}
                className={inputClass}
                placeholder="Karnataka"
              />
            </Field>
            <Field label="Zip / Postal Code">
              <input
                value={form.postal_code}
                onChange={(e) => update("postal_code", e.target.value)}
                className={inputClass}
                placeholder="560001"
              />
            </Field>
          </Section>
        </div>
      )}
    </form>
  );
}

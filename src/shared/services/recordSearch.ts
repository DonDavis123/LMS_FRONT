import { LeadService } from "@/features/leads/services/LeadService";
import { ContactService } from "@/features/contacts/services/ContactService";
import { AccountService } from "@/features/accounts/services/AccountService";

export type RecordKind = "lead" | "contact" | "account";

export interface RecordSearchItem {
  id: string;
  kind: RecordKind;
  label: string;
  sublabel?: string;
  email?: string | null;
}

export interface RecordSearchPage {
  items: RecordSearchItem[];
  page: number;
  total: number;
  hasMore: boolean;
}

export const RECORD_KIND_LABEL: Record<RecordKind, string> = {
  lead: "Lead",
  contact: "Contact",
  account: "Company",
};

// The backend list endpoints (/leads/, /contacts/, /accounts/) accept a
// free-text `search` param. It matches name, email, company/website and every
// phone number field, so pickers find records by phone as well.

/**
 * Server-side lookup used by every Lead / Contact / Account picker.
 * Never fetches more than one page — the dropdown asks for further pages
 * as the user scrolls.
 */
export async function searchRecords(
  kind: RecordKind,
  query: string,
  page = 1,
  pageSize = 20
): Promise<RecordSearchPage> {
  // An empty search sends no `search` param and returns the first page.
  const params = { page, page_size: pageSize, search: query.trim() };

  if (kind === "lead") {
    const res = await LeadService.getLeadsPage(params);
    return toPage(
      res.results.map((row) => ({
        id: row.id,
        kind,
        label: row.name || row.company_name || "Unnamed Lead",
        sublabel: row.company_name || row.email || row.phone || row.mobile_number || undefined,
        email: row.email,
      })),
      res.pagination
    );
  }

  if (kind === "contact") {
    const res = await ContactService.getContactsPage(params);
    return toPage(
      res.results.map((row) => ({
        id: row.id,
        kind,
        label: row.name || "Unnamed Contact",
        sublabel: row.email || row.account_name || row.phone || row.mobile || undefined,
        email: row.email,
      })),
      res.pagination
    );
  }

  const res = await AccountService.getAccountsPage(params);
  return toPage(
    res.results.map((row) => ({
      id: row.id,
      kind,
      label: row.account_name || "Unnamed Company",
      sublabel: row.website || row.phone || undefined,
      email: null,
    })),
    res.pagination
  );
}

function toPage(
  items: RecordSearchItem[],
  pagination: { page: number; total: number; total_pages: number }
): RecordSearchPage {
  return {
    items,
    page: pagination.page,
    total: pagination.total,
    hasMore: pagination.page < pagination.total_pages,
  };
}

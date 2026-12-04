import { normalizeEnumValue } from "@/shared/utils/enumValue";

/**
 * Role comes straight from the backend's `role` field (e.g. "SUPERADMIN").
 * Kept as a plain string rather than a strict union since the exact set of
 * roles/casing is defined server-side — use isSuperAdmin/isAdmin below
 * instead of comparing this directly.
 */
export type UserRole = string;

/**
 * Company summary returned by GET /users/me/. It is `null` for platform
 * admins (they belong to no company) and may be missing on older cached
 * sessions, so treat it as optional.
 */
export interface AuthUserCompany {
  id: string;
  name: string;
  status: string;
}

export interface AuthUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  company?: AuthUserCompany | null;
  /**
   * Optional Google account the user sends mail from (set by the user in the
   * Send Mail menu). `null`/missing means "use the login email".
   */
  google_email?: string | null;
  /** `google_email` when set, otherwise the login email (from GET /users/me/). */
  mail_account_email?: string;
}

/**
 * The Google account a Gmail draft should open in. Sessions cached before
 * this field existed lack `mail_account_email`, so fall back to the login email.
 */
export function getMailAccountEmail(user: AuthUser | null): string {
  return user?.google_email || user?.mail_account_email || user?.email || "";
}

function normalizeRole(role: string | null | undefined): string {
  // Also tolerates the "UserRole.ADMIN" shape the backend can emit for enums.
  return normalizeEnumValue(role).replace(/[\s_-]/g, "");
}

export function isSuperAdmin(user: AuthUser | null): boolean {
  return normalizeRole(user?.role) === "SUPERADMIN";
}

export function isAdmin(user: AuthUser | null): boolean {
  const normalized = normalizeRole(user?.role);
  return normalized === "SUPERADMIN" || normalized === "ADMIN";
}

/**
 * Relationship Managers only see and own their own slice of the data (their
 * leads/contacts and the tasks, meetings and calls tied to them). They cannot
 * hand records to other users. The backend enforces this; the UI uses it to
 * lock owner/host/assignee fields and hide actions they cannot use.
 */
export function isRelationshipManager(user: AuthUser | null): boolean {
  return normalizeRole(user?.role) === "RELATIONSHIPMANAGER";
}

/**
 * Platform superadmins run the whole product (companies, their users, the
 * audit trail) and belong to no company, so they use the separate
 * `/platform` area instead of `/dashboard`. Deliberately NOT part of
 * `isSuperAdmin()` / `isAdmin()`, which describe roles *inside* a company.
 */
export function isPlatformAdmin(user: AuthUser | null): boolean {
  return normalizeRole(user?.role) === "PLATFORMSUPERADMIN";
}

/** Landing page after sign-in: one login for everyone, two separate workspaces. */
export function getHomePath(user: AuthUser | null): string {
  return isPlatformAdmin(user) ? "/platform" : "/dashboard";
}

export interface LoginCredentials {
  email: string;
  password: string;
}

/**
 * Shape returned by POST /auth/login/ on the Django backend.
 * The refresh token is intentionally NOT included in JSON; it is set as
 * an HttpOnly cookie by Django.
 */
export interface AuthTokens {
  access_token: string;
  token_type: string;
}

export interface LoginResponse extends AuthTokens {
  user?: AuthUser;
}

/** GET /lead-owners/ — used to populate the Lead Owner picker. */
export interface LeadOwnerOption {
  id: string;
  name: string;
  email: string;
}

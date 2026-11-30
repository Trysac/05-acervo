import type { Session } from "./auth";

/** The six module areas, in the order the API and the profile list them (ADR 0013). */
export const MODULES = [
  "operations",
  "sales",
  "purchasing",
  "processes",
  "questions",
  "onboarding",
] as const;

export type ModuleName = (typeof MODULES)[number];

/** `owner` reaches every module and manages members; `member` reaches only its areas. */
export type Role = "owner" | "member";

export const isModuleName = (v: unknown): v is ModuleName =>
  typeof v === "string" && (MODULES as readonly string[]).includes(v);

/** The single permission check (M7-R1). Deny by default: unknown roles or modules get false. */
export function canAccess(session: Session, module: ModuleName): boolean {
  if (!isModuleName(module)) return false;
  if (session.role === "owner") return true;
  if (session.role === "member") return session.areas.includes(module);
  return false;
}

/** Modules the session may reach, in MODULES order. */
export function accessibleModules(session: Session): ModuleName[] {
  return MODULES.filter((m) => canAccess(session, m));
}

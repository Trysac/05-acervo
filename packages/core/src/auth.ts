import type { Locale } from "./i18n";
import type { Plan } from "./plans";

/** Who is calling. Built only by an AuthPort; tenant and plan never come from the request. */
export interface Session {
  tenantId: string;
  userId: string;
  locale: Locale;
  plan: Plan;
}

export interface AuthPort {
  resolve(token: string): Promise<Session | null>;
}

export interface Tenant {
  id: string;
  plan: Plan;
  locale: Locale;
}

export interface FakeUser {
  userId: string;
  tenantId: string;
}

/** ADR 0005: token → user map plus tenant records. Local and tests only. */
export class FakeAuth implements AuthPort {
  constructor(
    private readonly users: Record<string, FakeUser>,
    private readonly tenants: Record<string, Tenant>,
  ) {}

  async resolve(_token: string): Promise<Session | null> {
    void this.users;
    void this.tenants;
    throw new Error("not implemented");
  }
}

/** The token in `Authorization: Bearer <token>`, or null. */
export function bearerToken(_header: string | null | undefined): string | null {
  throw new Error("not implemented");
}

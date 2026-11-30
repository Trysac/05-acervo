import { jwtVerify, type JWTVerifyGetKey } from "jose";
import type { AuthPort, Session } from "./auth";
import type { MembershipRepository, TenantDirectory } from "./memberships";

export interface OidcAuthOptions {
  issuer: string;
  /** Acervo's client id; the token's `aud` must contain it. */
  audience: string;
  /** The provider's public keys, e.g. `createRemoteJWKSet(new URL(jwksUri))` from jose. */
  keys: JWTVerifyGetKey;
  members: MembershipRepository;
  tenants: TenantDirectory;
}

/**
 * M7-R3: verifies an OIDC ID token with jose (signature, issuer, audience, exp/nbf with 60 s
 * skew, asymmetric algorithms only) and maps issuer + subject to a membership. Tenant, role and
 * areas come from the membership, never from token claims. Any failure resolves to null.
 */
export class OidcAuth implements AuthPort {
  constructor(private readonly opts: OidcAuthOptions) {}

  async resolve(token: string): Promise<Session | null> {
    if (!token) return null;
    try {
      const { payload } = await jwtVerify(token, this.opts.keys, {
        issuer: this.opts.issuer,
        audience: this.opts.audience,
        algorithms: ["RS256", "ES256"],
        clockTolerance: 60,
      });
      if (typeof payload.sub !== "string" || payload.sub === "") return null;
      const m = await this.opts.members.findByIdentity(this.opts.issuer, payload.sub);
      if (!m) return null;
      const tenant = await this.opts.tenants.get(m.tenantId);
      if (!tenant) return null;
      return {
        tenantId: tenant.id,
        userId: m.userId,
        locale: tenant.locale,
        plan: tenant.plan,
        role: m.role,
        areas: [...m.areas],
      };
    } catch {
      return null;
    }
  }
}

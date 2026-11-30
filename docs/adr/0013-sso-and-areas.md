# ADR-0013: OIDC ID tokens, memberships and one area check

- Status: accepted
- Date: 2026-11-30

## Context

- Module 7 (Perfil empresa): real sign-in and permissions per area. ADR 0005 left an `AuthPort` for this.
- Rule: session and token handling from an auth library, no own crypto; roles checked in one place, deny by default.
- No identity provider is configured yet (needs-miguel); CI runs offline.

## Decision

- `OidcAuth` verifies the bearer as an OIDC ID token with `jose` (`jwtVerify`, RS256/ES256, issuer, audience, 60 s clock tolerance). Keys come from a `jose` resolver: a local JWKS in tests, the provider's remote JWKS in production.
- The token only proves who the person is. Tenant, role and areas come from a `memberships` row keyed by (`iss`, `sub`); plan and locale from `tenants`. Migration 0003 adds both tables.
- `findByIdentity` is the single tenant-unscoped read, used only to build the session; every other membership query takes the session tenant.
- Areas are module names. `owner` sees every module; a `member` sees only its areas. The handler checks `canAccess` once, before any module route runs.
- `FakeAuth` keeps working for `local-lite`; users without a role are owners.
- Optional `OllamaLlm` for module 1, loopback only, selected by `ACERVO_LLM=ollama`.

## Alternatives

- Tenant and roles as token claims: rejected; they would move tenancy to the identity provider's configuration and let a misissued token cross tenants.
- Session cookies and the redirect login inside the API: deferred; they need the provider's client secret.

## Consequences

- Gain: one swap of the `AuthPort` turns on SSO; handlers stay unchanged; the leak eval proves isolation per area.
- Cost: members must be registered (`POST /v1/profile/members`) before their first sign-in.
- Revisit when: the identity provider is chosen (login flow, key rotation against its JWKS).

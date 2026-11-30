import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT, UnsecuredJWT } from "jose";
import {
  MemoryMembershipRepository,
  MemoryTenantDirectory,
  OidcAuth,
  type Membership,
} from "../index";

const ISS = "https://idp.example.test";
const AUD = "acervo-test";
const now = () => Math.floor(Date.now() / 1000);

type Key = Awaited<ReturnType<typeof generateKeyPair>>["privateKey"];
let rsa: Key;
let ec: Key;
let stranger: Key;
let keys: ReturnType<typeof createLocalJWKSet>;

beforeAll(async () => {
  const r = await generateKeyPair("RS256");
  const e = await generateKeyPair("ES256");
  rsa = r.privateKey;
  ec = e.privateKey;
  stranger = (await generateKeyPair("RS256")).privateKey;
  keys = createLocalJWKSet({
    keys: [
      { ...(await exportJWK(r.publicKey)), kid: "rsa", alg: "RS256", use: "sig" },
      { ...(await exportJWK(e.publicKey)), kid: "ec", alg: "ES256", use: "sig" },
    ],
  });
});

const seller: Membership = {
  tenantId: "t-a",
  userId: "u-s",
  issuer: ISS,
  subject: "sub-seller",
  role: "member",
  areas: ["sales"],
  createdAt: "2026-11-30T10:00:00.000Z",
};

let auth: OidcAuth;
let members: MemoryMembershipRepository;

beforeEach(async () => {
  members = new MemoryMembershipRepository();
  await members.create(seller);
  await members.create({ ...seller, tenantId: "t-gone", userId: "u-g", subject: "sub-orphan" });
  const tenants = new MemoryTenantDirectory({ "t-a": { id: "t-a", plan: "pro", locale: "en" } });
  auth = new OidcAuth({ issuer: ISS, audience: AUD, keys, members, tenants });
});

interface Opts {
  key?: Key;
  /** Sign with a key outside the JWKS (resolved at run time, after beforeAll). */
  foreign?: boolean;
  alg?: "RS256" | "ES256";
  kid?: string;
  iss?: string;
  aud?: string | string[];
  sub?: string;
  exp?: number;
  nbf?: number;
  claims?: Record<string, unknown>;
}

function sign(o: Opts = {}): Promise<string> {
  const alg = o.alg ?? "RS256";
  const jwt = new SignJWT({ ...o.claims })
    .setProtectedHeader({ alg, kid: o.kid ?? (alg === "RS256" ? "rsa" : "ec") })
    .setIssuer(o.iss ?? ISS)
    .setAudience(o.aud ?? AUD)
    .setSubject(o.sub ?? "sub-seller")
    .setIssuedAt()
    .setExpirationTime(o.exp ?? now() + 300);
  if (o.nbf !== undefined) jwt.setNotBefore(o.nbf);
  return jwt.sign(o.foreign ? stranger : (o.key ?? (alg === "RS256" ? rsa : ec)));
}

const session = { tenantId: "t-a", userId: "u-s", locale: "en", plan: "pro" };

describe("OidcAuth (M7-R3)", () => {
  it("an RS256 or ES256 ID token of a registered member resolves to its membership session", async () => {
    expect(await auth.resolve(await sign())).toEqual({
      ...session,
      role: "member",
      areas: ["sales"],
    });
    expect((await auth.resolve(await sign({ alg: "ES256" })))?.userId).toBe("u-s");
  });

  it("accepts an audience list that contains Acervo and 60 s of clock skew", async () => {
    expect(await auth.resolve(await sign({ aud: ["other", AUD] }))).not.toBeNull();
    expect(await auth.resolve(await sign({ exp: now() - 30 }))).not.toBeNull();
    expect(await auth.resolve(await sign({ nbf: now() + 30 }))).not.toBeNull();
  });

  it.each<[string, Opts]>([
    ["a key outside the JWKS", { foreign: true }],
    ["another issuer", { iss: "https://evil.example.test" }],
    ["another audience", { aud: "someone-else" }],
    ["an expired token", { exp: now() - 120 }],
    ["a token not valid yet", { nbf: now() + 120 }],
    ["an unregistered subject", { sub: "sub-nobody" }],
    ["a member whose tenant does not exist", { sub: "sub-orphan" }],
  ])("returns null for %s", async (_label, o) => {
    expect(await auth.resolve(await sign(o))).toBeNull();
  });

  it("returns null for garbage, an unsigned token and an HS256 token", async () => {
    expect(await auth.resolve("not-a-jwt")).toBeNull();
    expect(await auth.resolve("")).toBeNull();
    const unsigned = new UnsecuredJWT({})
      .setIssuer(ISS)
      .setAudience(AUD)
      .setSubject("sub-seller")
      .setExpirationTime(now() + 300)
      .encode();
    expect(await auth.resolve(unsigned)).toBeNull();
    const hs = await new SignJWT({})
      .setProtectedHeader({ alg: "HS256", kid: "rsa" })
      .setIssuer(ISS)
      .setAudience(AUD)
      .setSubject("sub-seller")
      .setExpirationTime(now() + 300)
      .sign(new TextEncoder().encode("a-shared-secret-of-at-least-32-bytes!"));
    expect(await auth.resolve(hs)).toBeNull();
  });

  it("tenant, role and areas come from the membership, never from token claims", async () => {
    const token = await sign({
      claims: { tenantId: "t-b", tenant_id: "t-b", role: "owner", areas: ["operations"] },
    });
    expect(await auth.resolve(token)).toEqual({ ...session, role: "member", areas: ["sales"] });
  });

  it("a removed member no longer signs in", async () => {
    await members.remove("t-a", "u-s", "2026-11-30T12:00:00.000Z");
    expect(await auth.resolve(await sign())).toBeNull();
  });
});

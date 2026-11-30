import type { SqlDatabase } from "@acervo/core";
import { fakeAuth, sqlDeps, type FakeDirectory } from "./deps";
import { handle } from "./handler";

/** Bindings from `wrangler.toml`. D1 matches the `SqlDatabase` port (ADR 0004). */
export interface Env {
  DB: SqlDatabase;
  /** Only `local-lite` exists until module 7 brings real SSO (ADR 0005). */
  ACERVO_MODE?: string;
  /** JSON `FakeDirectory`, for `wrangler dev` only. */
  ACERVO_FAKE_DIRECTORY?: string;
}

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (
      env.ACERVO_MODE !== "local-lite" ||
      !env.ACERVO_FAKE_DIRECTORY ||
      // S-5: fake tokens are for `wrangler dev` on this machine; never on a deployed host.
      !LOOPBACK.has(new URL(request.url).hostname)
    ) {
      // No real AuthPort yet: refuse to serve rather than expose fake tokens.
      return new Response(null, { status: 503 });
    }
    const directory = JSON.parse(env.ACERVO_FAKE_DIRECTORY) as FakeDirectory;
    return handle(request, await sqlDeps({ db: env.DB, auth: fakeAuth(directory) }));
  },
};

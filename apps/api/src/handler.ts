import type { AuthPort } from "@acervo/core";
import type { OperationsDeps } from "@acervo/module-operations";

export interface ApiDeps {
  auth: AuthPort;
  operations: OperationsDeps;
}

/** Cloudflare Workers `fetch` shape. Routes and bodies follow `contracts/openapi.json`. */
export async function handle(_request: Request, _deps: ApiDeps): Promise<Response> {
  throw new Error("not implemented");
}

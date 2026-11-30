import {
  AppError,
  bearerToken,
  pickLocale,
  t,
  toSummary,
  type AuthPort,
  type ErrorCode,
  type Locale,
  type Review,
  type Session,
} from "@acervo/core";
import { runOperationsReview, type OperationsDeps } from "@acervo/module-operations";
import { z } from "zod";

export interface ApiDeps {
  auth: AuthPort;
  operations: OperationsDeps;
}

const MAX_TEXT = 2_000_000;

/** `contracts/openapi.json#/components/schemas/ReviewInput`; unknown keys (a tenantId) are dropped. */
const ReviewInput = z.object({
  chatText: z.string().min(1).max(MAX_TEXT),
  sheetCsv: z.string().min(1).max(MAX_TEXT),
  today: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .refine(
      (d) =>
        !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) &&
        new Date(`${d}T00:00:00Z`).toISOString().startsWith(d),
    )
    .optional(),
});

const JSON_HEADERS = { "content-type": "application/json; charset=utf-8" };

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: JSON_HEADERS });
}

function errorResponse(
  locale: Locale,
  code: ErrorCode,
  params: Record<string, string | number> = {},
): Response {
  return json(new AppError(code).status, { error: { code, message: t(locale, code, params) } });
}

/** API shape of a review: the tenant id never leaves the server. */
function publicReview(r: Review): Omit<Review, "tenantId"> {
  const { tenantId: _tenantId, ...rest } = r;
  return rest;
}

const REVIEWS = "/v1/operations/reviews";

async function readInput(request: Request): Promise<z.infer<typeof ReviewInput>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError("input.invalid");
  }
  const parsed = ReviewInput.safeParse(raw);
  if (!parsed.success) throw new AppError("input.invalid");
  return parsed.data;
}

async function route(
  request: Request,
  url: URL,
  session: Session,
  deps: ApiDeps,
): Promise<Response> {
  const { tenantId } = session;
  const ops = deps.operations;
  const method = request.method.toUpperCase();

  if (url.pathname === REVIEWS) {
    if (method === "POST") {
      const input = await readInput(request);
      const review = await runOperationsReview(ops, session, {
        chatText: input.chatText,
        sheetCsv: input.sheetCsv,
        ...(input.today ? { today: input.today } : {}),
      });
      return json(201, publicReview(review));
    }
    if (method === "GET") {
      return json(200, { items: (await ops.reviews.list(tenantId)).map(toSummary) });
    }
    throw new AppError("route.not_found");
  }

  if (url.pathname.startsWith(`${REVIEWS}/`)) {
    const segment = url.pathname.slice(REVIEWS.length + 1);
    if (!segment || segment.includes("/")) throw new AppError("route.not_found");
    let id: string;
    try {
      id = decodeURIComponent(segment);
    } catch {
      throw new AppError("review.not_found");
    }
    if (method === "GET") {
      const review = await ops.reviews.get(tenantId, id);
      if (!review) throw new AppError("review.not_found");
      return json(200, publicReview(review));
    }
    if (method === "DELETE") {
      if (!(await ops.reviews.softDelete(tenantId, id, ops.now().toISOString()))) {
        throw new AppError("review.not_found");
      }
      return new Response(null, { status: 204 });
    }
  }
  throw new AppError("route.not_found");
}

/** Cloudflare Workers `fetch` shape. Routes and bodies follow `contracts/openapi.json`. */
export async function handle(request: Request, deps: ApiDeps): Promise<Response> {
  let locale = pickLocale(request.headers.get("accept-language"));
  try {
    const url = new URL(request.url);
    if (url.pathname === "/v1/health") {
      if (request.method.toUpperCase() !== "GET") throw new AppError("route.not_found");
      return json(200, { status: "ok" });
    }
    if (!url.pathname.startsWith("/v1/operations/")) throw new AppError("route.not_found");

    const token = bearerToken(request.headers.get("authorization"));
    const session = token ? await deps.auth.resolve(token) : null;
    if (!session) throw new AppError("auth.required");
    locale = session.locale;

    return await route(request, url, session, deps);
  } catch (e) {
    if (e instanceof AppError) return errorResponse(locale, e.code, e.params);
    return errorResponse(locale, "internal.error");
  }
}

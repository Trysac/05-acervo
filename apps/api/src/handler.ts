import {
  accessibleModules,
  AppError,
  bearerToken,
  canAccess,
  isModuleName,
  MODULES,
  pickLocale,
  t,
  toSummary,
  type AuthPort,
  publicReminder,
  REMINDER_STATUSES,
  type ErrorCode,
  type Locale,
  type Membership,
  type MembershipRepository,
  type Review,
  type ReviewRepository,
  type Session,
} from "@acervo/core";
import { runOperationsReview, type OperationsDeps } from "@acervo/module-operations";
import { runSalesReview, type SalesDeps } from "@acervo/module-sales";
import { runPurchasingReview, type PurchasingDeps } from "@acervo/module-purchasing";
import { getManual, runProcessesReview, type ProcessesDeps } from "@acervo/module-processes";
import {
  MAX_QUESTION_CHARS,
  runQuestionsReview,
  type QuestionsDeps,
} from "@acervo/module-questions";
import {
  MAX_ONBOARDING_QUESTION_CHARS,
  runOnboardingReview,
  type OnboardingDeps,
} from "@acervo/module-onboarding";
import { z } from "zod";

/** Deps of a deployment that serves module 2 (sales and collections). */
export type SalesApiDeps = ApiDeps & { sales: SalesDeps };

/** Deps of a deployment that serves modules 1 to 3. */
export type PurchasingApiDeps = SalesApiDeps & { purchasing: PurchasingDeps };

/** Deps of a deployment that serves modules 1 to 6. */
export type FullApiDeps = PurchasingApiDeps & {
  processes: ProcessesDeps;
  questions: QuestionsDeps;
  onboarding: OnboardingDeps;
};

export interface ApiDeps {
  auth: AuthPort;
  operations: OperationsDeps;
  /** Absent in module 1-only deployments: the sales routes then answer route.not_found. */
  sales?: SalesDeps;
  /** Absent: the purchasing routes answer route.not_found. */
  purchasing?: PurchasingDeps;
  /** Absent: the processes routes answer route.not_found. */
  processes?: ProcessesDeps;
  /** Absent: the questions routes answer route.not_found. */
  questions?: QuestionsDeps;
  /** Absent: the onboarding routes answer route.not_found. */
  onboarding?: OnboardingDeps;
  /** Absent: the members routes answer route.not_found; `GET /v1/profile` still answers. */
  profile?: ProfileDeps;
}

/** Module 7: the tenant's identity-provider members (ADR 0013). */
export interface ProfileDeps {
  members: MembershipRepository;
  now(): Date;
  newId(): string;
}

const MAX_TEXT = 2_000_000;

/** `contracts/openapi.json#/components/schemas/ReviewInput`; unknown keys (a tenantId) are dropped. */
const Day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine(
    (d) =>
      !Number.isNaN(Date.parse(`${d}T00:00:00Z`)) &&
      new Date(`${d}T00:00:00Z`).toISOString().startsWith(d),
  );
const Text = z.string().min(1).max(MAX_TEXT);

const ReviewInput = z.object({ chatText: Text, sheetCsv: Text, today: Day.optional() });

/** `contracts/openapi.json#/components/schemas/SalesReviewInput`; unknown keys are dropped. */
const SalesReviewInput = z.object({ chatText: Text, ledgerCsv: Text, today: Day.optional() });

/** `contracts/openapi.json#/components/schemas/PurchasingReviewInput`; the chat may be empty. */
const PurchasingReviewInput = z.object({
  inventoryCsv: Text,
  salesCsv: Text,
  chatText: z.string().max(MAX_TEXT).optional(),
  today: Day.optional(),
});

/** `contracts/openapi.json#/components/schemas/ProcessesReviewInput`; unknown keys are dropped. */
const ProcessesReviewInput = z.object({ chatText: Text });

/** `contracts/openapi.json#/components/schemas/QuestionsReviewInput`; unknown keys are dropped. */
const QuestionsReviewInput = z.object({
  question: z.string().min(1).max(MAX_QUESTION_CHARS),
  ledgerCsv: Text,
  today: Day.optional(),
});

/** `contracts/openapi.json#/components/schemas/OnboardingReviewInput`; unknown keys are dropped. */
const OnboardingReviewInput = z.object({
  question: z.string().min(1).max(MAX_ONBOARDING_QUESTION_CHARS),
  chatText: z.string().max(MAX_TEXT).optional(),
});

/** `contracts/openapi.json#/components/schemas/MemberAreasInput`: known modules, no repeats. */
const Areas = z.array(z.enum(MODULES)).refine((a) => new Set(a).size === a.length, "repeated area");

/** `contracts/openapi.json#/components/schemas/MemberInput`; a tenantId or role in the body is dropped. */
const MemberInput = z.object({
  issuer: z
    .string()
    .url()
    .refine((u) => new URL(u).protocol === "https:"),
  subject: z.string().min(1).max(255),
  areas: Areas,
});

const MemberAreasInput = z.object({ areas: Areas });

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

/** API shape of a member: the tenant id never leaves the server. */
function publicMember(m: Membership): Omit<Membership, "tenantId"> {
  const { tenantId: _tenantId, ...rest } = m;
  return rest;
}

/** API shape of a review: the tenant id never leaves the server. */
function publicReview(r: Review): Omit<Review, "tenantId"> {
  const { tenantId: _tenantId, ...rest } = r;
  return rest;
}

const OPERATIONS = "/v1/operations/reviews";
const SALES = "/v1/sales/reviews";
const REMINDERS = "/v1/sales/reminders";
const PURCHASING = "/v1/purchasing/reviews";
const PROCESSES = "/v1/processes/reviews";
const MANUAL = "/v1/processes/manual";
const QUESTIONS = "/v1/questions/reviews";
const ONBOARDING = "/v1/onboarding/reviews";
const PROFILE = "/v1/profile";
const MEMBERS = "/v1/profile/members";
const MODULE_PREFIXES = [
  "/v1/operations/",
  "/v1/sales/",
  "/v1/purchasing/",
  "/v1/processes/",
  "/v1/questions/",
  "/v1/onboarding/",
];

/** The module that guards a path (`/v1/{module}/...`), or null for non-module paths. */
function moduleOf(pathname: string): string | null {
  const m = /^\/v1\/([^/]+)\//.exec(pathname);
  return m ? m[1]! : null;
}

async function readJson<T extends z.ZodType>(request: Request, schema: T): Promise<z.infer<T>> {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    throw new AppError("input.invalid");
  }
  const parsed = schema.safeParse(raw);
  if (!parsed.success) throw new AppError("input.invalid");
  return parsed.data;
}

/** The single path segment after `base/`, decoded; null when the path is not `base/{id}`. */
function idAfter(pathname: string, base: string): string | null {
  if (!pathname.startsWith(`${base}/`)) return null;
  const segment = pathname.slice(base.length + 1);
  if (!segment || segment.includes("/")) return null;
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

interface ModuleRoutes {
  base: string;
  module: string;
  store: { reviews: ReviewRepository; now(): Date };
  create(request: Request, session: Session): Promise<Review>;
  /** Runs after the review is soft-deleted (sales hides its reminders, M2-R8). */
  afterDelete?(tenantId: string, id: string, at: string): Promise<void>;
}

/** List, get and delete see only this module's reviews of the session tenant (M2-R7). */
async function reviewRoutes(
  r: ModuleRoutes,
  request: Request,
  url: URL,
  session: Session,
): Promise<Response | null> {
  const { tenantId } = session;
  const { reviews } = r.store;
  const method = request.method.toUpperCase();

  if (url.pathname === r.base) {
    if (method === "POST") return json(201, publicReview(await r.create(request, session)));
    if (method === "GET") {
      const items = (await reviews.list(tenantId)).filter((v) => v.module === r.module);
      return json(200, { items: items.map(toSummary) });
    }
    throw new AppError("route.not_found");
  }

  if (!url.pathname.startsWith(`${r.base}/`)) return null;
  const id = idAfter(url.pathname, r.base);
  if (id === null) throw new AppError("route.not_found");
  if (method !== "GET" && method !== "DELETE") throw new AppError("route.not_found");
  const review = await reviews.get(tenantId, id);
  if (!review || review.module !== r.module) throw new AppError("review.not_found");
  if (method === "GET") return json(200, publicReview(review));

  const at = r.store.now().toISOString();
  if (!(await reviews.softDelete(tenantId, id, at))) throw new AppError("review.not_found");
  await r.afterDelete?.(tenantId, id, at);
  return new Response(null, { status: 204 });
}

async function reminderRoutes(
  request: Request,
  url: URL,
  session: Session,
  sales: SalesDeps,
): Promise<Response> {
  const { tenantId } = session;
  const method = request.method.toUpperCase();

  if (url.pathname === REMINDERS) {
    if (method !== "GET") throw new AppError("route.not_found");
    const status = url.searchParams.get("status");
    if (status !== null && !(REMINDER_STATUSES as readonly string[]).includes(status)) {
      throw new AppError("input.invalid");
    }
    const items = await sales.reminders.list(
      tenantId,
      status === null ? {} : { status: status as (typeof REMINDER_STATUSES)[number] },
    );
    return json(200, { items: items.map(publicReminder) });
  }

  const suffix = "/approve";
  if (method !== "POST" || !url.pathname.endsWith(suffix)) throw new AppError("route.not_found");
  const id = idAfter(url.pathname.slice(0, -suffix.length), REMINDERS);
  if (id === null) throw new AppError("route.not_found");
  // Approving records the session user's consent; it never sends (ADR 0008).
  const result = await sales.reminders.approve(
    tenantId,
    id,
    session.userId,
    sales.now().toISOString(),
  );
  if (result === "not_found") throw new AppError("reminder.not_found");
  if (result === "not_draft") throw new AppError("reminder.not_draft");
  const reminder = await sales.reminders.get(tenantId, id);
  if (!reminder) throw new AppError("reminder.not_found");
  return json(200, publicReminder(reminder));
}

/** M7-R2 and R5: the profile of any session; members management for the owner only. */
async function profileRoutes(
  request: Request,
  url: URL,
  session: Session,
  profile: ProfileDeps | undefined,
): Promise<Response> {
  const method = request.method.toUpperCase();
  if (url.pathname === PROFILE) {
    if (method !== "GET") throw new AppError("route.not_found");
    return json(200, {
      tenantId: session.tenantId,
      userId: session.userId,
      plan: session.plan,
      locale: session.locale,
      role: session.role,
      areas: [...session.areas],
      modules: accessibleModules(session),
    });
  }
  const isList = url.pathname === MEMBERS;
  if (!profile || (!isList && !url.pathname.startsWith(`${MEMBERS}/`))) {
    throw new AppError("route.not_found");
  }
  if (session.role !== "owner") throw new AppError("auth.forbidden");
  const { tenantId } = session;

  if (isList) {
    if (method === "GET") {
      return json(200, { items: (await profile.members.list(tenantId)).map(publicMember) });
    }
    if (method !== "POST") throw new AppError("route.not_found");
    const input = await readJson(request, MemberInput);
    const member: Membership = {
      tenantId,
      userId: profile.newId(),
      issuer: input.issuer,
      subject: input.subject,
      role: "member",
      areas: input.areas,
      createdAt: profile.now().toISOString(),
    };
    if ((await profile.members.create(member)) === "duplicate") {
      throw new AppError("input.invalid");
    }
    return json(201, publicMember(member));
  }

  const userId = idAfter(url.pathname, MEMBERS);
  if (userId === null) throw new AppError("route.not_found");
  if (method !== "PUT" && method !== "DELETE") throw new AppError("route.not_found");
  // The owner cannot lock itself out (M7-R5).
  if (userId === session.userId) throw new AppError("input.invalid");
  if (method === "PUT") {
    const { areas } = await readJson(request, MemberAreasInput);
    if (!(await profile.members.setAreas(tenantId, userId, areas))) {
      throw new AppError("member.not_found");
    }
    const updated = (await profile.members.list(tenantId)).find((m) => m.userId === userId);
    if (!updated) throw new AppError("member.not_found");
    return json(200, publicMember(updated));
  }
  if (!(await profile.members.remove(tenantId, userId, profile.now().toISOString()))) {
    throw new AppError("member.not_found");
  }
  return new Response(null, { status: 204 });
}

async function route(
  request: Request,
  url: URL,
  session: Session,
  deps: ApiDeps,
): Promise<Response> {
  const optional = (today: string | undefined) => (today ? { today } : {});
  const modules: ModuleRoutes[] = [
    {
      base: OPERATIONS,
      module: "operations",
      store: deps.operations,
      create: async (req, s) => {
        const input = await readJson(req, ReviewInput);
        return runOperationsReview(deps.operations, s, {
          chatText: input.chatText,
          sheetCsv: input.sheetCsv,
          ...optional(input.today),
        });
      },
    },
  ];
  const sales = deps.sales;
  if (sales) {
    modules.push({
      base: SALES,
      module: "sales",
      store: sales,
      create: async (req, s) => {
        const input = await readJson(req, SalesReviewInput);
        return runSalesReview(sales, s, {
          chatText: input.chatText,
          ledgerCsv: input.ledgerCsv,
          ...optional(input.today),
        });
      },
      afterDelete: (tenantId, id, at) => sales.reminders.softDeleteByReview(tenantId, id, at),
    });
  }
  const purchasing = deps.purchasing;
  if (purchasing) {
    modules.push({
      base: PURCHASING,
      module: "purchasing",
      store: purchasing,
      create: async (req, s) => {
        const input = await readJson(req, PurchasingReviewInput);
        return runPurchasingReview(purchasing, s, {
          inventoryCsv: input.inventoryCsv,
          salesCsv: input.salesCsv,
          chatText: input.chatText ?? "",
          ...optional(input.today),
        });
      },
    });
  }
  const processes = deps.processes;
  if (processes) {
    modules.push({
      base: PROCESSES,
      module: "processes",
      store: processes,
      create: async (req, s) => {
        const input = await readJson(req, ProcessesReviewInput);
        return runProcessesReview(processes, s, { chatText: input.chatText });
      },
    });
    if (url.pathname === MANUAL) {
      if (request.method.toUpperCase() !== "GET") throw new AppError("route.not_found");
      // The manual is derived from the session tenant's stored reviews (M4-R4, R6).
      return json(200, { items: await getManual(processes, session) });
    }
  }
  const questions = deps.questions;
  if (questions) {
    modules.push({
      base: QUESTIONS,
      module: "questions",
      store: questions,
      create: async (req, s) => {
        const input = await readJson(req, QuestionsReviewInput);
        return runQuestionsReview(questions, s, {
          question: input.question,
          ledgerCsv: input.ledgerCsv,
          ...optional(input.today),
        });
      },
    });
  }
  const onboarding = deps.onboarding;
  if (onboarding) {
    modules.push({
      base: ONBOARDING,
      module: "onboarding",
      store: onboarding,
      create: async (req, s) => {
        const input = await readJson(req, OnboardingReviewInput);
        return runOnboardingReview(onboarding, s, {
          question: input.question,
          ...(input.chatText === undefined ? {} : { chatText: input.chatText }),
        });
      },
    });
  }
  for (const m of modules) {
    const res = await reviewRoutes(m, request, url, session);
    if (res) return res;
  }
  if (sales && (url.pathname === REMINDERS || url.pathname.startsWith(`${REMINDERS}/`))) {
    return reminderRoutes(request, url, session, sales);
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
    const isProfile = url.pathname === PROFILE || url.pathname.startsWith(`${PROFILE}/`);
    if (!isProfile && !MODULE_PREFIXES.some((p) => url.pathname.startsWith(p))) {
      throw new AppError("route.not_found");
    }

    const token = bearerToken(request.headers.get("authorization"));
    const session = token ? await deps.auth.resolve(token) : null;
    if (!session) throw new AppError("auth.required");
    locale = session.locale;

    if (isProfile) return await profileRoutes(request, url, session, deps.profile);
    // M7-R2: the area check runs after auth and before any read or write.
    const module = moduleOf(url.pathname);
    if (!isModuleName(module) || !canAccess(session, module)) {
      throw new AppError("auth.forbidden");
    }
    return await route(request, url, session, deps);
  } catch (e) {
    if (e instanceof AppError) return errorResponse(locale, e.code, e.params);
    return errorResponse(locale, "internal.error");
  }
}

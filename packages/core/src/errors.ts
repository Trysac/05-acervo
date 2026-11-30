/** Error codes are catalog keys; the value is the HTTP status the API answers with. */
export const ERROR_CODES = {
  "auth.required": 401,
  "input.invalid": 400,
  "plan.limit_reached": 402,
  "review.not_found": 404,
  "route.not_found": 404,
  "internal.error": 500,
} as const;

export type ErrorCode = keyof typeof ERROR_CODES;

/** A failure the user may see. `params` fill the catalog message; never raw exception text. */
export class AppError extends Error {
  readonly status: number;
  constructor(
    readonly code: ErrorCode,
    readonly params: Record<string, string | number> = {},
  ) {
    super(code);
    this.name = "AppError";
    this.status = 0;
    throw new Error("not implemented");
  }
}

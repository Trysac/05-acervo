import type { BudgetState } from "./types.ts";

/** Base class: every error Medidor throws carries a stable `code`. */
export class MedidorError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = new.target.name;
    this.code = code;
  }
}

/** Input broke a contract; `issues` lists `path: problem` lines. */
export class ValidationError extends MedidorError {
  readonly issues: string[];
  constructor(issues: string[], what = "input") {
    super("validation", `invalid ${what}: ${issues.join("; ")}`);
    this.issues = issues;
  }
}

export class UnknownModelError extends MedidorError {
  readonly model: string;
  constructor(model: string) {
    super("unknown_model", `model not in price table: ${model}`);
    this.model = model;
  }
}

export class NoPriceError extends MedidorError {
  readonly model: string;
  readonly at: string;
  constructor(model: string, at: string) {
    super("no_price", `no price row for ${model} at ${at}`);
    this.model = model;
    this.at = at;
  }
}

export class StalePricingError extends MedidorError {
  readonly verifiedOn: string;
  readonly staleAfterDays: number;
  constructor(verifiedOn: string, staleAfterDays: number) {
    super(
      "stale_pricing",
      `price table verified on ${verifiedOn} is older than ${staleAfterDays} days; re-verify it`,
    );
    this.verifiedOn = verifiedOn;
    this.staleAfterDays = staleAfterDays;
  }
}

export class BudgetExceededError extends MedidorError {
  readonly budgetId: string;
  readonly state: BudgetState;
  readonly spent: number;
  readonly limit: number;
  constructor(budgetId: string, state: BudgetState, spent: number, limit: number) {
    super(
      "budget_exceeded",
      `budget ${budgetId} would be exceeded: spent ${spent} of ${limit} USD`,
    );
    this.budgetId = budgetId;
    this.state = state;
    this.spent = spent;
    this.limit = limit;
  }
}

export class DuplicateIdError extends MedidorError {
  readonly id: string;
  constructor(id: string) {
    super("duplicate_id", `record id already stored: ${id}`);
    this.id = id;
  }
}

export class MissingRecordingError extends MedidorError {
  readonly key: string;
  constructor(key: string) {
    super("missing_recording", `no recording for ${key}; run make demo-recordings`);
    this.key = key;
  }
}

/** A real provider was asked to run without its API key in the environment. */
export class MissingKeyError extends MedidorError {
  readonly variable: string;
  constructor(variable: string) {
    super("missing_key", `${variable} is not set; live calls need it in the environment`);
    this.variable = variable;
  }
}

/** The provider answered with an HTTP error or a body Medidor cannot read. */
export class ProviderError extends MedidorError {
  readonly status: number | null;
  constructor(status: number | null, message: string) {
    super("provider", message);
    this.status = status;
  }
}

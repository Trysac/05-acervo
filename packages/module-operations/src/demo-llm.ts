import type { ClassifyRequest, ClassifyResponse, LlmPort } from "@acervo/engine";

export type Recording = Pick<ClassifyResponse, "text" | "usage">;

/** Thrown when no recording matches; the use case reports it as `fallbackReason: "demo_miss"`. */
export class DemoMissError extends Error {
  constructor(readonly key: string) {
    super(`demo_miss ${key}`);
    this.name = "DemoMissError";
  }
}

/** SHA-256 hex of the request as canonical JSON (object keys sorted at every level). */
export async function requestKey(_req: ClassifyRequest): Promise<string> {
  throw new Error("not implemented");
}

/** R6: answers from recordings keyed by `requestKey`; never calls a network. */
export class DemoLlm implements LlmPort {
  constructor(private readonly recordings: Record<string, Recording>) {}
  async classify(_req: ClassifyRequest): Promise<ClassifyResponse> {
    void this.recordings;
    throw new Error("not implemented");
  }
}

/**
 * Recordings for every eval case: each case is run through the real pipeline with a capturing
 * LLM, and the request it would send is keyed to the case's cassette.
 */
export async function evalRecordings(): Promise<Record<string, Recording>> {
  throw new Error("not implemented");
}

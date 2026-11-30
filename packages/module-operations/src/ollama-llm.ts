import {
  LlmHttpError,
  type ClassifyRequest,
  type ClassifyResponse,
  type LlmPort,
} from "@acervo/engine";
import { contradictionPrompt } from "@acervo/engine/lib/prompts";

export interface OllamaLlmOptions {
  /** Loopback only (127.0.0.1, localhost, [::1]); the model never leaves the machine (M7-R7). */
  baseUrl: string;
  model: string;
  fetch: typeof fetch;
  clock?: () => number;
  /**
   * C-3: the request is aborted after this many ms, matching the engine's 20 s timeout, so a
   * slow model never finishes after the review has fallen back and its usage is never metered.
   */
  timeoutMs?: number;
}

export const OLLAMA_TIMEOUT_MS = 20_000;

const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

function loopbackBase(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("OllamaLlm: baseUrl is not a URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("OllamaLlm: baseUrl must be http or https");
  }
  if (!LOOPBACK.has(url.hostname)) throw new Error("OllamaLlm: baseUrl must be a loopback host");
  return raw.replace(/\/+$/, "");
}

interface ChatReply {
  message?: { content?: unknown };
  prompt_eval_count?: number;
  eval_count?: number;
}

/** A local Ollama model behind the engine's LlmPort: one non-streaming chat at temperature 0. */
export class OllamaLlm implements LlmPort {
  private readonly base: string;
  private readonly clock: () => number;

  constructor(private readonly opts: OllamaLlmOptions) {
    this.base = loopbackBase(opts.baseUrl);
    this.clock = opts.clock ?? Date.now;
  }

  async classify(req: ClassifyRequest): Promise<ClassifyResponse> {
    const system = contradictionPrompt(req.promptId);
    if (system === null) throw new Error(`OllamaLlm: unknown prompt ${req.promptId}`);
    const started = this.clock();
    const res = await this.opts.fetch(`${this.base}/api/chat`, {
      method: "POST",
      // S-1: the loopback check covers the configured URL only, so never follow a redirect.
      redirect: "error",
      signal: AbortSignal.timeout(this.opts.timeoutMs ?? OLLAMA_TIMEOUT_MS),
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model: this.opts.model,
        stream: false,
        options: { temperature: 0 },
        messages: [
          { role: "system", content: system },
          { role: "user", content: JSON.stringify(req.pairs) },
        ],
      }),
    });
    // C-4: the engine maps this to fallbackReason "http_<status>".
    if (!res.ok) throw new LlmHttpError(res.status);
    const body = (await res.json()) as ChatReply;
    const text = body.message?.content;
    if (typeof text !== "string") throw new Error("OllamaLlm: reply has no message.content");
    return {
      text,
      usage: {
        model: this.opts.model,
        tokensIn: body.prompt_eval_count ?? 0,
        tokensOut: body.eval_count ?? 0,
        latencyMs: this.clock() - started,
        costUsd: 0,
      },
    };
  }
}

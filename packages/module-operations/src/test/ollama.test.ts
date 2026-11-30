import { describe, expect, it } from "vitest";
import { LlmHttpError, type ClassifyRequest } from "@acervo/engine";
import { contradictionPrompt } from "@acervo/engine/lib/prompts";
import { OLLAMA_TIMEOUT_MS, OllamaLlm } from "../index";

const req: ClassifyRequest = {
  promptId: "contradiction-v2",
  promptHash: "h",
  pairs: [
    {
      messageId: "m1",
      rowNo: 2,
      matchedOn: "client",
      chat: { author: "Ana", ts: "2026-11-29T10:00:00", text: "Son 12 cajas" },
      row: { cliente: "Bodega Sur", cantidad: "10" },
    },
  ],
};

interface Call {
  url: string;
  init: RequestInit;
}

function fakeFetch(reply: () => Response): { fetch: typeof fetch; calls: Call[] } {
  const calls: Call[] = [];
  const f = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return reply();
  }) as typeof fetch;
  return { fetch: f, calls };
}

const ok = (body: unknown) => () =>
  new Response(JSON.stringify(body), {
    status: 200,
    headers: { "content-type": "application/json" },
  });

function ticking(...values: number[]): () => number {
  let i = 0;
  return () => values[Math.min(i++, values.length - 1)]!;
}

describe("OllamaLlm (M7-R7)", () => {
  it("posts one non-streaming chat at temperature 0 with the versioned prompt", async () => {
    const { fetch, calls } = fakeFetch(
      ok({
        message: { role: "assistant", content: '{"items":[]}' },
        prompt_eval_count: 321,
        eval_count: 12,
      }),
    );
    const llm = new OllamaLlm({ baseUrl: "http://127.0.0.1:11434", model: "qwen3:8b", fetch });
    await llm.classify(req);
    expect(calls).toHaveLength(1);
    expect(calls[0]!.url).toBe("http://127.0.0.1:11434/api/chat");
    expect(calls[0]!.init.method).toBe("POST");
    // S-1: a redirect could leave loopback, so it is an error, never followed.
    expect(calls[0]!.init.redirect).toBe("error");
    const sent = JSON.parse(String(calls[0]!.init.body));
    expect(sent.model).toBe("qwen3:8b");
    expect(sent.stream).toBe(false);
    expect(sent.options.temperature).toBe(0);
    expect(sent.messages[0]).toEqual({
      role: "system",
      content: contradictionPrompt(req.promptId),
    });
    expect(sent.messages[1].role).toBe("user");
    expect(JSON.parse(sent.messages[1].content)).toEqual(req.pairs);
  });

  it("maps the reply text, token counts and measured latency at zero cost", async () => {
    const { fetch } = fakeFetch(
      ok({ message: { content: '{"items":[]}' }, prompt_eval_count: 321, eval_count: 12 }),
    );
    const llm = new OllamaLlm({
      baseUrl: "http://localhost:11434/",
      model: "qwen3:8b",
      fetch,
      clock: ticking(1000, 1450),
    });
    expect(await llm.classify(req)).toEqual({
      text: '{"items":[]}',
      usage: { model: "qwen3:8b", tokensIn: 321, tokensOut: 12, latencyMs: 450, costUsd: 0 },
    });
  });

  it("missing token counts are 0", async () => {
    const { fetch } = fakeFetch(ok({ message: { content: "{}" } }));
    const llm = new OllamaLlm({ baseUrl: "http://[::1]:11434", model: "m", fetch });
    const { usage } = await llm.classify(req);
    expect([usage.tokensIn, usage.tokensOut]).toEqual([0, 0]);
  });

  it.each([
    ["a 500", () => new Response("boom", { status: 500 })],
    ["a non-JSON body", () => new Response("<html>", { status: 200 })],
    ["a reply without message.content", ok({ done: true })],
  ])("throws on %s", async (_label, reply) => {
    const { fetch } = fakeFetch(reply);
    const llm = new OllamaLlm({ baseUrl: "http://127.0.0.1:11434", model: "m", fetch });
    await expect(llm.classify(req)).rejects.toThrow();
  });

  it("throws LlmHttpError with the status on a non-2xx reply (C-4)", async () => {
    const { fetch } = fakeFetch(() => new Response("busy", { status: 503 }));
    const llm = new OllamaLlm({ baseUrl: "http://127.0.0.1:11434", model: "m", fetch });
    const err = await llm.classify(req).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(LlmHttpError);
    expect((err as LlmHttpError).status).toBe(503);
  });

  it("aborts a request that outlives the timeout (C-3)", async () => {
    let signal: AbortSignal | undefined;
    const hanging = ((_url: string, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        signal = init?.signal ?? undefined;
        signal?.addEventListener("abort", () => reject(signal!.reason));
      })) as typeof fetch;
    const llm = new OllamaLlm({
      baseUrl: "http://127.0.0.1:11434",
      model: "m",
      fetch: hanging,
      timeoutMs: 20,
    });
    await expect(llm.classify(req)).rejects.toThrow();
    expect(signal?.aborted).toBe(true);
    expect(OLLAMA_TIMEOUT_MS).toBe(20_000);
  });

  it("throws for an unknown prompt id without calling the model", async () => {
    const { fetch, calls } = fakeFetch(ok({ message: { content: "{}" } }));
    const llm = new OllamaLlm({ baseUrl: "http://127.0.0.1:11434", model: "m", fetch });
    await expect(llm.classify({ ...req, promptId: "nope" })).rejects.toThrow();
    expect(calls).toHaveLength(0);
  });

  it.each([
    "http://ollama.example.test:11434",
    "http://10.0.0.5:11434",
    "http://127.0.0.1.example.test",
    "ftp://127.0.0.1:11434",
    "not a url",
  ])("refuses the non-loopback base URL %s", (baseUrl) => {
    const { fetch } = fakeFetch(ok({}));
    expect(() => new OllamaLlm({ baseUrl, model: "m", fetch })).toThrow();
  });
});

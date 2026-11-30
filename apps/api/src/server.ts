import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { pickLocale, t } from "@acervo/core";
import { handle, type ApiDeps } from "./handler";

/** Local-lite only (ADR 0005): fake tokens, so it binds to loopback and never to a public interface. */
export const HOST = "127.0.0.1";
export const PORT_MIN = 10500;
const PORT_MAX = 10599;
const MAX_BODY = 5_000_000;

async function toRequest(req: IncomingMessage, port: number): Promise<Request> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    // Past the cap the rest is read and dropped, so the client still gets the error body.
    if (size <= MAX_BODY) chunks.push(chunk);
  }
  if (size > MAX_BODY) throw new Error("body too large");
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (typeof v === "string") headers.set(k, v);
    else if (Array.isArray(v)) headers.set(k, v.join(", "));
  }
  const method = req.method ?? "GET";
  const hasBody = method !== "GET" && method !== "HEAD" && chunks.length > 0;
  return new Request(`http://${HOST}:${port}${req.url ?? "/"}`, {
    method,
    headers,
    body: hasBody ? Buffer.concat(chunks) : null,
  });
}

async function send(res: ServerResponse, out: Response): Promise<void> {
  res.statusCode = out.status;
  out.headers.forEach((v, k) => res.setHeader(k, v));
  res.end(Buffer.from(await out.arrayBuffer()));
}

export function serve(deps: ApiDeps, port: number): ReturnType<typeof createServer> {
  if (!Number.isInteger(port) || port < PORT_MIN || port > PORT_MAX) {
    throw new Error(`port must be in ${PORT_MIN}-${PORT_MAX}`);
  }
  const server = createServer((req, res) => {
    toRequest(req, port)
      .then((request) => handle(request, deps))
      .then((out) => send(res, out))
      .catch(() => {
        // C-5: the same {error:{code,message}} shape as every other API error, from the catalog.
        const locale = pickLocale(req.headers["accept-language"]);
        res.statusCode = 400;
        res.setHeader("content-type", "application/json; charset=utf-8");
        res.end(
          JSON.stringify({
            error: { code: "input.invalid", message: t(locale, "input.invalid") },
          }),
        );
      });
  });
  server.listen(port, HOST);
  return server;
}

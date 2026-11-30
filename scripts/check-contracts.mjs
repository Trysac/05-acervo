// `make contracts`: static checks on `contracts/openapi.json` (SPEC R13, R14). Response bodies are
// validated against it by the api contract tests; this script checks the document itself.
import { readFileSync } from "node:fs";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020.js";
import addFormats from "ajv-formats";

const ROOT = path.resolve(import.meta.dirname, "..");
const read = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), "utf8"));
const doc = read("contracts/openapi.json");
const catalogs = {
  en: read("packages/core/src/messages/en.json"),
  es: read("packages/core/src/messages/es.json"),
};
const problems = [];

if (!/^3\.1\./.test(doc.openapi ?? "")) problems.push(`openapi must be 3.1.x, got ${doc.openapi}`);

// Every component schema compiles under JSON Schema 2020-12 (the OpenAPI 3.1 dialect).
const ajv = new Ajv2020({ strict: false, allErrors: true });
addFormats(ajv);
ajv.addSchema({ ...doc, $id: "openapi" });
for (const name of Object.keys(doc.components?.schemas ?? {})) {
  try {
    if (!ajv.getSchema(`openapi#/components/schemas/${name}`))
      problems.push(`schema ${name}: no validator`);
  } catch (e) {
    problems.push(`schema ${name}: ${e.message}`);
  }
}

// Every local $ref resolves.
const resolve = (ref) =>
  ref
    .slice(2)
    .split("/")
    .reduce(
      (node, k) => (node == null ? node : node[k.replace(/~1/g, "/").replace(/~0/g, "~")]),
      doc,
    );
(function walk(node, at) {
  if (Array.isArray(node)) return node.forEach((n, i) => walk(n, `${at}/${i}`));
  if (node && typeof node === "object") {
    if (typeof node.$ref === "string") {
      if (!node.$ref.startsWith("#/")) problems.push(`${at}: external $ref ${node.$ref}`);
      else if (resolve(node.$ref) === undefined) problems.push(`${at}: dangling $ref ${node.$ref}`);
    }
    for (const [k, v] of Object.entries(node)) walk(v, `${at}/${k}`);
  }
})(doc, "#");

// Operations: unique operationId, explicit security, at least one 2xx response.
const METHODS = ["get", "post", "put", "patch", "delete"];
const ids = new Set();
for (const [p, item] of Object.entries(doc.paths ?? {})) {
  if (!p.startsWith("/v1/")) problems.push(`${p}: paths are versioned under /v1/`);
  for (const m of METHODS.filter((x) => item[x])) {
    const op = item[m];
    const where = `${m.toUpperCase()} ${p}`;
    if (!op.operationId) problems.push(`${where}: missing operationId`);
    else if (ids.has(op.operationId)) problems.push(`${where}: duplicate operationId`);
    ids.add(op.operationId);
    if (!Array.isArray(op.security)) problems.push(`${where}: security must be explicit`);
    const codes = Object.keys(op.responses ?? {});
    if (!codes.some((c) => c.startsWith("2"))) problems.push(`${where}: no 2xx response`);
    if (op.security?.length && !codes.includes("401"))
      problems.push(`${where}: secured but no 401`);
  }
}

// Every error code in the contract has a message in both catalogs, and vice versa.
const codes = doc.components?.schemas?.Error?.properties?.error?.properties?.code?.enum ?? [];
for (const [locale, cat] of Object.entries(catalogs)) {
  for (const c of codes)
    if (!(c in cat)) problems.push(`error code ${c}: missing in ${locale}.json`);
  for (const k of Object.keys(cat))
    if (!codes.includes(k)) problems.push(`${locale}.json ${k}: not in contract`);
}

if (problems.length) {
  for (const p of problems) process.stderr.write(`contracts: ${p}\n`);
  process.exit(1);
}
process.stdout.write(
  `contracts: openapi ${doc.openapi}, ${ids.size} operations, ${codes.length} error codes, en/es catalogs aligned\n`,
);

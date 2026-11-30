import type { Contradiction } from "@/data/ledger";
import type { RunInfo } from "@/lib/detection";
import { plural } from "@/lib/read-files";

/** Plain-Spanish reason for showing sample data instead of the user's own result. */
export function fallbackText(reason: string | undefined): string {
  if (!reason) return "No pude revisar tus archivos esta vez.";
  if (reason === "unreadable_files") return "No pude leer el chat o la planilla.";
  if (reason === "timeout") return "La revisión tardó más de 30 segundos y la corté.";
  if (reason === "invalid_json" || reason === "schema")
    return "La respuesta del modelo no venía en el formato esperado y la descarté.";
  if (reason === "http_429") return "El modelo está saturado por ahora.";
  if (reason.startsWith("http_")) return "El servicio del modelo no respondió bien.";
  return "No pude conectarme con el servicio que revisa tus archivos.";
}

/** Who else signs off on a red-tier approval, by kind of contradiction. */
export function redTierApprover(kind: Contradiction["kind"]): string {
  if (kind === "date_conflict") return "Despacho (cambio de ruta o fecha)";
  if (kind === "qty_mismatch") return "Ventas (cambio de cantidad facturada)";
  if (kind === "price_mismatch") return "Ventas (cambio de precio facturado)";
  if (kind === "address_mismatch") return "Despacho (cambio de dirección de entrega)";
  return "Finanzas (nota de crédito)";
}

const line = (c: Contradiction, n: number) =>
  [
    `## ${n}. ${c.summary}`,
    "",
    `- Chat${c.chat.file ? ` ${c.chat.file}` : ""}, línea ${c.chat.line} (${c.chat.author}, ${c.chat.timestamp}): "${c.chat.quote}"`,
    `- Planilla, fila ${c.sheet.row}: ${c.sheet.producto || c.sheet.sku}, ${c.conflict.sheetField} = ${c.conflict.sheet}`,
    ...(c.missing.length ? [`- Falta: ${c.missing.join(", ")}`] : []),
    ...(c.draft ? ["", `> Borrador: ${c.draft}`] : []),
    "",
  ].join("\n");

/** Markdown X-ray Rosa can save or forward. Quotes only the cited lines, never the whole chat. */
export function buildReport(opts: {
  items: Contradiction[];
  more: Contradiction[];
  run?: RunInfo | undefined;
  date?: string;
}): string {
  const { items, more, run } = opts;
  const out = [
    "# Radiografía del día uno · Bolete",
    "",
    opts.date ? `Fecha: ${opts.date}` : "",
    run
      ? `Revisé ${plural(run.messages, "mensaje", "mensajes")} y ${plural(run.rows, "fila", "filas")}; comparé ${plural(run.pairs, "par", "pares")}.`
      : "Datos de ejemplo (Distribuidora Andina).",
    "",
    ...items.map((c, i) => line(c, i + 1)),
  ];
  if (more.length) {
    out.push("# Guardadas para después", "", ...more.map((c, i) => line(c, items.length + i + 1)));
  }
  if (run) {
    out.push(
      "---",
      `Modelo ${run.model} · ${(run.latencyMs / 1000).toFixed(1)} s · ${run.tokensIn}+${run.tokensOut} tokens · prompt ${run.promptId} ${run.promptHash.slice(0, 12)}`,
    );
  }
  return out.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n") + "\n";
}

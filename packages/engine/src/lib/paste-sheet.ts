/** A table pasted from Excel or Google Sheets arrives tab-separated; the sheet parser reads CSV. */
export function pastedToCsv(text: string): string {
  const t = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  const first = t.split("\n")[0] ?? "";
  if (!first.includes("\t")) return t;
  const cell = (c: string) => (/[",\n]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c);
  return t
    .split("\n")
    .map((line) => line.split("\t").map((c) => cell(c.trim())).join(","))
    .join("\n");
}

/**
 * The CSV export URL of a Google Sheets link, or null for anything else. Only https on the exact
 * host docs.google.com and a /spreadsheets/d/<id> path are accepted, so the server never fetches
 * an address the user did not mean.
 */
export function sheetsExportUrl(link: string): string | null {
  let u: URL;
  try {
    u = new URL(link.trim());
  } catch {
    return null;
  }
  if (u.protocol !== "https:" || u.hostname !== "docs.google.com") return null;
  const m = /^\/spreadsheets\/d\/([A-Za-z0-9_-]+)/.exec(u.pathname);
  if (!m) return null;
  const gid = /gid=(\d+)/.exec(u.hash + u.search)?.[1] ?? "0";
  return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`;
}

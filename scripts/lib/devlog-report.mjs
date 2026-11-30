// Pure aggregation and rendering for docs/development-report.md (protocol §4.3).
// No I/O and no clock: the same devlog always renders the same bytes.

const round = (n, d = 2) => Math.round(n * 10 ** d) / 10 ** d;
const sum = (xs) => xs.reduce((a, b) => a + b, 0);
const TOKEN_KINDS = ["input", "output", "cache_creation", "cache_read"];

/** `{ key: count }`, largest first, ties by key. */
export function countBy(items, key) {
  const out = new Map();
  for (const item of items) {
    const k = item[key] ?? "unknown";
    out.set(k, (out.get(k) ?? 0) + 1);
  }
  return [...out].sort(([a, x], [b, y]) => y - x || (a < b ? -1 : 1));
}

/** Rows of the `## Tasks` table in an odd/tasks file. */
export function parseTaskTable(md, file) {
  return md
    .split("\n")
    .filter((l) => /^\|\s*T\d+\s*\|/.test(l))
    .map((l) => {
      const [id, task, specs, route, status, commit] = l
        .split("|")
        .slice(1, -1)
        .map((c) => c.trim());
      return { file, id, task, specs, route, status, commit: commit || null };
    });
}

/** `{ id, title }` from an ADR file name and its first heading. */
export function parseAdr(md, file) {
  const id = file.match(/^(\d{4})/)?.[1] ?? file;
  const heading = md.split("\n").find((l) => l.startsWith("# ")) ?? file;
  const title = heading.replace(/^# /, "").replace(/^ADR-\d+:\s*/, "");
  return { id, title, file };
}

export function aggregate({ sessions, errors, phases, ci, adrs, tasks }) {
  const measured = sessions.filter((s) => s.token_source !== "unavailable" && s.tokens);
  const tokens = Object.fromEntries(
    TOKEN_KINDS.map((k) => [k, sum(measured.map((s) => s.tokens[k] ?? 0))]),
  );
  const runs = ci.filter((r) => r.type === "ci");
  const firstRun = new Map();
  for (const r of runs) {
    const key = `${r.target}:${r.sha}`;
    if (!firstRun.has(key)) firstRun.set(key, r);
  }
  const firsts = [...firstRun.values()];
  const timed = errors.filter((e) => typeof e.minutes_to_fix === "number");
  const miguel = tasks.filter(
    (t) => t.route === "user" || t.route === "miguel" || t.status.startsWith("needs-miguel"),
  );
  return {
    totals: {
      hours: round(sum(sessions.map((s) => s.minutes ?? 0)) / 60),
      sessions: sessions.length,
      tokens,
      tokensTotal: sum(Object.values(tokens)),
      costUsd: round(sum(measured.map((s) => s.cost_usd ?? 0))),
      costBasis: measured.find((s) => s.cost_basis)?.cost_basis ?? null,
      unmeasuredSessions: sessions.length - measured.length,
      errors: errors.length,
      ciRuns: runs.length,
    },
    phases: phases.map((p) => ({
      phase: p.phase,
      block: p.block ?? "",
      hours: round((p.minutes ?? 0) / 60),
      sessions: p.sessions ?? 0,
      tokens: p.tokens_total ?? 0,
      costUsd: p.cost_usd ?? 0,
      errors: p.errors ?? 0,
      tests: p.tests_total ?? null,
      coverage: p.coverage_pct ?? null,
      exit: p.exit_criteria ?? "",
    })),
    errorsByCategory: countBy(errors, "category"),
    errorsByDetector: countBy(errors, "detected_by"),
    meanMinutesToFix: timed.length
      ? round(sum(timed.map((e) => e.minutes_to_fix)) / timed.length, 1)
      : null,
    recurrenceRate: errors.length
      ? errors.filter((e) => e.recurrence_of).length / errors.length
      : null,
    firstTimeGreen: firsts.length
      ? firsts.filter((r) => r.conclusion === "success").length / firsts.length
      : null,
    firstTimeGreenRuns: firsts.length,
    ciTests: runs
      .filter((r) => typeof r.tests_total === "number")
      .map((r) => ({ label: r.sha, value: r.tests_total, at: r.at })),
    coverage: sessions
      .filter((s) => typeof s.coverage_pct === "number")
      .map((s) => ({ label: s.id, value: s.coverage_pct })),
    preventedBy: countBy(
      errors.filter((e) => e.prevented_by && e.prevented_by !== "none"),
      "prevented_by",
    ),
    adrs: [...adrs].sort((a, b) => (a.id < b.id ? -1 : 1)),
    needsMiguelOpen: miguel.filter((t) => t.status.startsWith("needs-miguel")),
    needsMiguelClosed: miguel.filter((t) => t.status.startsWith("done")),
  };
}

const esc = (s) =>
  String(s).replace(
    /[&<>"']/g,
    (c) => `&${{ "&": "amp", "<": "lt", ">": "gt", '"': "quot", "'": "apos" }[c]};`,
  );

// Reference palette (dataviz skill): series-1 blue, text and surface tokens, light and dark.
const STYLE =
  "<style>.s{fill:#fcfcfb}.t{fill:#0b0b0b}.m{fill:#52514e}.b{fill:#2a78d6}.g{stroke:#e4e3df}" +
  "@media (prefers-color-scheme:dark){.s{fill:#1a1a19}.t{fill:#f0efec}.m{fill:#c3c2b7}" +
  ".b{fill:#3987e5}.g{stroke:#383835}}</style>";
const FONT = 'font-family="system-ui,-apple-system,Segoe UI,sans-serif"';

/** Horizontal bars: one series, value labels at the bar end, native tooltips per bar. */
export function barChart(title, items) {
  const W = 640;
  const ROW = 28;
  const LABEL = 200;
  const TOP = 40;
  const max = Math.max(1, ...items.map(([, v]) => v));
  const plot = W - LABEL - 60;
  const H = TOP + items.length * ROW + 12;
  const bars = items
    .map(([label, v], i) => {
      const y = TOP + i * ROW;
      const w = Math.max(2, round((v / max) * plot, 1));
      return (
        `<g><title>${esc(label)}: ${esc(v)}</title>` +
        `<text class="m" x="${LABEL - 8}" y="${y + 17}" text-anchor="end" font-size="12">${esc(label)}</text>` +
        `<rect class="b" x="${LABEL}" y="${y + 4}" width="${w}" height="18" rx="4"/>` +
        `<text class="t" x="${LABEL + w + 6}" y="${y + 17}" font-size="12">${esc(v)}</text></g>`
      );
    })
    .join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${FONT} role="img" aria-label="${esc(title)}">` +
    `${STYLE}<rect class="s" width="${W}" height="${H}"/>` +
    `<text class="t" x="16" y="24" font-size="14" font-weight="600">${esc(title)}</text>` +
    `<line class="g" x1="${LABEL}" y1="${TOP}" x2="${LABEL}" y2="${H - 12}" stroke-width="1"/>` +
    `${bars}</svg>\n`
  );
}

/** Columns in time order (e.g. tests per ci run), baseline at zero, labels under each column. */
export function columnChart(title, items) {
  const W = 640;
  const H = 260;
  const TOP = 44;
  const BASE = H - 40;
  const LEFT = 16;
  const max = Math.max(1, ...items.map((i) => i.value));
  const slot = (W - LEFT * 2) / Math.max(1, items.length);
  const bw = Math.min(48, round(slot * 0.6, 1));
  const cols = items
    .map((it, i) => {
      const h = Math.max(2, round((it.value / max) * (BASE - TOP), 1));
      const x = round(LEFT + i * slot + (slot - bw) / 2, 1);
      const cx = round(x + bw / 2, 1);
      return (
        `<g><title>${esc(it.label)}: ${esc(it.value)}</title>` +
        `<rect class="b" x="${x}" y="${round(BASE - h, 1)}" width="${bw}" height="${h}" rx="4"/>` +
        `<text class="t" x="${cx}" y="${round(BASE - h - 6, 1)}" text-anchor="middle" font-size="11">${esc(it.value)}</text>` +
        `<text class="m" x="${cx}" y="${BASE + 16}" text-anchor="middle" font-size="11">${esc(it.label)}</text></g>`
      );
    })
    .join("");
  return (
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" ${FONT} role="img" aria-label="${esc(title)}">` +
    `${STYLE}<rect class="s" width="${W}" height="${H}"/>` +
    `<text class="t" x="16" y="24" font-size="14" font-weight="600">${esc(title)}</text>` +
    `<line class="g" x1="${LEFT}" y1="${BASE}" x2="${W - LEFT}" y2="${BASE}" stroke-width="1"/>` +
    `${cols}</svg>\n`
  );
}

const pct = (r) => (r === null ? "n/a" : `${round(r * 100, 1)} %`);
const int = (n) => n.toLocaleString("en-US");
const table = (head, rows) =>
  [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`]
    .concat(rows.map((r) => `| ${r.join(" | ")} |`))
    .join("\n");

/** Chart files keyed by name, rendered from the aggregate. */
export function charts(stats) {
  return {
    "errors-by-category.svg": barChart("Errors by category", stats.errorsByCategory),
    "errors-by-detector.svg": barChart("Errors by who detected them", stats.errorsByDetector),
    "tests-per-ci-run.svg": columnChart("Tests per local ci run", stats.ciTests),
    "coverage-per-session.svg": barChart(
      "Line coverage per session (%)",
      stats.coverage.map((c) => [c.label, c.value]),
    ),
  };
}

export function renderReport(stats, { imgDir, retro }) {
  const t = stats.totals;
  const img = (name, alt) => `![${alt}](${imgDir}/${name})`;
  const none = "_none_";
  const out = [
    "# Development report",
    "",
    "Generated by `make report` (`scripts/devlog-report.mjs`) from `devlog/*.jsonl`. Do not edit by hand.",
    "",
    "## Totals",
    "",
    table(
      ["Metric", "Value"],
      [
        ["Hours", t.hours],
        ["Sessions", t.sessions],
        ["Tokens input / output", `${int(t.tokens.input)} / ${int(t.tokens.output)}`],
        [
          "Tokens cache creation / read",
          `${int(t.tokens.cache_creation)} / ${int(t.tokens.cache_read)}`,
        ],
        ["Cost (USD)", `${t.costUsd}${t.costBasis ? ` (${t.costBasis})` : ""}`],
        ["Sessions without token data", t.unmeasuredSessions],
        ["Errors logged", t.errors],
        ["Mean minutes to fix", stats.meanMinutesToFix ?? "n/a"],
        ["Recurrence rate", pct(stats.recurrenceRate)],
        ["Local ci runs", t.ciRuns],
        [
          "Green at the first run (per commit and target)",
          `${pct(stats.firstTimeGreen)} of ${stats.firstTimeGreenRuns}`,
        ],
      ],
    ),
    "",
    "## Per phase",
    "",
    stats.phases.length
      ? table(
          [
            "Phase",
            "Block",
            "Hours",
            "Sessions",
            "Tokens",
            "Cost (USD)",
            "Errors",
            "Tests",
            "Coverage %",
            "Exit",
          ],
          stats.phases.map((p) => [
            p.phase,
            p.block,
            p.hours,
            p.sessions,
            int(p.tokens),
            p.costUsd,
            p.errors,
            p.tests ?? "n/a",
            p.coverage ?? "n/a",
            p.exit,
          ]),
        )
      : none,
    "",
    "## Errors",
    "",
    img("errors-by-category.svg", "Errors by category"),
    "",
    table(["Category", "Errors"], stats.errorsByCategory),
    "",
    img("errors-by-detector.svg", "Errors by who detected them"),
    "",
    table(["Detected by", "Errors"], stats.errorsByDetector),
    "",
    "## Tests and coverage",
    "",
    img("tests-per-ci-run.svg", "Tests per local ci run"),
    "",
    table(
      ["Run", "Commit", "Tests"],
      stats.ciTests.map((c) => [c.at, c.label, c.value]),
    ),
    "",
    img("coverage-per-session.svg", "Line coverage per session"),
    "",
    table(
      ["Session", "Line coverage %"],
      stats.coverage.map((c) => [c.label, c.value]),
    ),
    "",
    "## Decisions (ADRs)",
    "",
    stats.adrs.length
      ? stats.adrs.map((a) => `- [${a.id}](adr/${a.file}) ${a.title}`).join("\n")
      : none,
    "",
    "## Needs Miguel",
    "",
    `Open: ${stats.needsMiguelOpen.length}. Closed: ${stats.needsMiguelClosed.length}.`,
    "",
    stats.needsMiguelOpen.length || stats.needsMiguelClosed.length
      ? table(
          ["Task", "File", "What", "Status"],
          [...stats.needsMiguelOpen, ...stats.needsMiguelClosed].map((x) => [
            x.id,
            x.file,
            x.task,
            x.status,
          ]),
        )
      : none,
    "",
    "## What worked and what we would improve",
    "",
    retro?.trim() || "_Write `devlog/retro.md` to fill this section._",
    "",
    "Controls that would have prevented the logged errors:",
    "",
    stats.preventedBy.length ? stats.preventedBy.map(([c, n]) => `- ${c} (${n})`).join("\n") : none,
    "",
  ];
  return out.join("\n");
}

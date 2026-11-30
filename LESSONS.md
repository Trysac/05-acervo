# Lessons

## Module 1 — Operaciones (2026-11-29)

- Don't leave `.claude/.tdd-green` after GREEN → remove it in the GREEN commit (E007).
- Don't sort with a random comparator → Fisher-Yates over a seeded PRNG; the pack test compares `buildPack` output with the committed files (E009).
- Seed minute counters can overflow (9:63) → keep generated clock values inside 0–59 and let the pack test catch drift (E008).
- Don't run `make ci` on unformatted new scripts → `make format` first; the pre-push hook is the backstop (E010).
- Copied suites assumed Bolete's root and UI → chdir setupFile per package, copy fixtures with the engine, drop UI-coupled suites at the copy boundary (E002–E005, ADR 0002).
- Plan-limit check runs before save: two concurrent requests can each pass and exceed the limit by one. Real D1 needs an atomic check (conditional INSERT or counter row); tracked as T15 (diff-reviewer, Medium). Fixed by `saveWithinLimit` (one conditional `INSERT … SELECT … WHERE count < limit`); the early count stays only to spare the LLM call.
- v8 counts every `??` and optional chain as a branch → gate branches lower than lines (ADR 0006).
- Don't rerun `make ci` in pre-push for a commit that only adds its ledger line → `make push` + `scripts/pre-push.mjs` (ADR 0007, E012).
- Engram write tools refuse `05-acervo` (unknown_project) though `mem_current_project` detects it → keep LESSONS and devlog as the record; don't guess another project (E011).

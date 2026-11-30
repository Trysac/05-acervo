# ADR-0007: Commit the ci ledger without rerunning `make ci` on push

- Status: accepted (amends the pre-push line of ADR 0006)
- Date: 2026-11-29

## Context
- `make ci` appends one line to `devlog/ci.jsonl` (protocol §4). The pre-push hook ran `make ci` again, so every push left a new uncommitted ledger line, and committing it needed another push.
- The protocol asks for no local leftovers after a push and for every local validation in the ledger.

## Decision
- `run-target.mjs` records `clean: true` when nothing besides `devlog/ci.jsonl` is uncommitted, so the run tested exactly `HEAD`.
- `.githooks/pre-push` runs `scripts/pre-push.mjs`. For each pushed commit it reads that commit's own `devlog/ci.jsonl`. It skips `make ci` when a clean, successful `ci` run exists on an ancestor (or the commit itself) whose diff to the pushed commit is only `devlog/ci.jsonl`. Otherwise it runs `make ci`, as before.
- `make push`: needs a clean tree, then runs `make ci`, commits the ledger line as `chore(devlog): record ci run on <sha>` and pushes `HEAD`.

## Alternatives
- Gitignore `ci.jsonl`: rejected; the ledger is part of the deliverable.
- Commit the ledger from inside the hook: rejected; git has already fixed the pushed refs when the hook runs.
- Skip the hook when a ci line exists for `HEAD` regardless of the tree: rejected; a dirty run does not prove the commit.

## Consequences
- + A push after `make push` leaves the tree clean, and each pushed commit carries the proof of its own run.
- − Trust relies on the ledger in the pushed commit. Forging a line bypasses the hook locally, as `--no-verify` would, and is visible in review.

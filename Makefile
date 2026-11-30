# Local validation only (protocol §3.4: no GitHub Actions). `make help` lists the targets.
# Every `ci`/`eval` run appends one line to devlog/ci.jsonl through scripts/run-target.mjs.
.DEFAULT_GOAL := help
.PHONY: help setup doctor ci eval format format-check lint typecheck test coverage contracts \
        gitleaks audit sast eval-fast seed build serve deploy push report

RUN_TARGET := node scripts/run-target.mjs
VITEST     := npx vitest run --maxWorkers=2

help: ## List targets
	@grep -E '^[a-z-]+:.*## ' Makefile | sed 's/:.*## /\t/'

setup: ## Install dependencies and the pre-push hook
	npm ci
	git config --local core.hooksPath .githooks

doctor: ## Check this machine can run make ci (local-lite)
	@node scripts/doctor.mjs

ci: ## Format, lint, types, tests+coverage, contracts, secrets, audit, SAST, fast evals (< 10 min)
	@$(RUN_TARGET) ci format-check lint typecheck coverage contracts gitleaks audit sast eval-fast

push: ## make ci on a clean tree, commit its ledger line, push the branch (ADR 0007)
	@test -z "$$(git status --porcelain)" || { echo "push: commit or stash changes first"; exit 1; }
	@$(MAKE) -s --no-print-directory ci
	git add devlog/ci.jsonl
	git commit -q -m "chore(devlog): record ci run on $$(git rev-parse --short HEAD)"
	git push origin HEAD

eval: ## Full eval suite over recorded cassettes (block close)
	@$(RUN_TARGET) eval eval-fast

format: ## Rewrite code with prettier
	npm run -s format

format-check:
	npm run -s format:check

lint:
	npx eslint .
	node scripts/check-split-literals.mjs

typecheck:
	npm run -s typecheck

test: ## Unit, property, contract and domain tests
	$(VITEST)

coverage: ## Tests with coverage gates (domain >= 90 %, total >= 80 %)
	$(VITEST) --coverage --reporter=default --reporter=json --outputFile.json=.build/vitest.json

contracts: ## Static checks on contracts/openapi.json and the message catalogs
	node scripts/check-contracts.mjs

gitleaks: ## Secret scan over the git history
	gitleaks git --redact --no-banner .

audit: ## Dependency audit (high and critical fail)
	npm audit --audit-level=high

sast: ## Local semgrep rules (tenancy, dynamic code, raw errors)
	semgrep scan --config .semgrep/rules.yml --error --quiet --metrics=off packages apps scripts

eval-fast: ## Contradiction evals vs baseline + demo LLM replay + collections + purchasing + processes + questions + onboarding + cross-area leak evals
	$(VITEST) --project engine src/test/eval.test.ts
	$(VITEST) --project operations src/test/demo-llm.test.ts
	$(VITEST) --project sales src/test/eval.test.ts
	$(VITEST) --project purchasing src/test/eval.test.ts
	$(VITEST) --project processes src/test/eval.test.ts
	$(VITEST) --project questions src/test/eval.test.ts
	$(VITEST) --project onboarding src/test/eval.test.ts
	$(VITEST) --project api src/test/eval.test.ts

report: ## docs/development-report.md + SVG charts from devlog/*.jsonl (protocol §4.3)
	node scripts/devlog-report.mjs
	npx prettier --write --log-level warn docs/development-report.md

seed: ## Regenerate packs/distribuidora (byte-identical)
	node scripts/seed.ts

build: ## Bundle the local server to .build/api/server.mjs
	npx vite build --config apps/api/vite.config.ts

serve: build ## Run the API on 127.0.0.1 (ACERVO_PORT, default 10500; local-lite, in-memory)
	node .build/api/server.mjs

deploy: ## Cloudflare deploy: needs Miguel (account, D1, secrets)
	@echo "deploy: needs-miguel (Cloudflare account, D1 database and secrets). See odd/tasks." && exit 1

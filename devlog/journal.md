# Journal

## 2026-11-29

- Done: keystone 2.5.1 already applied (5533a1a). Copied Bolete pure engine from 619b423 into `packages/engine`; 140/140 tests green, typecheck clean. SPEC for module 1; ADRs 0001–0005.
- Failed: pnpm shim broken (E001); four copied suites failed on cwd, fixture and UI coupling (E002–E004); typecheck on UI imports (E005).
- Learned: Bolete's `src/lib` is mostly pure; only the store and server functions couple it to the UI.
- Decisions: [0002](../docs/adr/0002-engine-copied-from-bolete.md), [0003](../docs/adr/0003-npm-workspaces.md), [0004](../docs/adr/0004-d1-shaped-sql-port.md), [0005](../docs/adr/0005-auth-and-tenancy-fakes.md).

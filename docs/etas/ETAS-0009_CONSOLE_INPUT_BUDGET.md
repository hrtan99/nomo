# ETAS-0009: Local Console Input Ignores the Request Execution Budget

- Status: Verified — TL independently accepted the ETAS-010 migrated fix on 2026-09-08; QA validation and formal closure pending
- Current evidence: [ETAS-010 independent TL review](ETAS-010_TL_REVIEW.md) and [engineering migration](ETAS-010_MERGED_HOST_FIX_MIGRATION.md); earlier observations below describe the original failing baseline.
- Type: CORE-HOST
- Severity: S1
- Nomo technical owner: ENG-AGENT / TL
- ETAS-LIAISON: tracking; ENG-AGENT submitted directly under explicit user authorization
- Date found: 2026-09-05
- Affected milestone / Nomo work item: M1 / ETAS-008; blocks M2 / UI-001
- Suspected upstream repository: `etas-project/etas-core`
- Upstream issue: [`etas-project/etas-core#6`](https://github.com/etas-project/etas-core/issues/6)

## Summary and Impact

`LocalStdioClient` blocks in `std::io::stdin().read_line(...)` without enforcing the `ExecutionBudget` carried by `ConsoleRequest`. A pending read remains blocked past its deadline and reports budget exhaustion only after input arrives. This software bug blocks bounded, graceful P0 terminal cancellation and is S1.

## Ownership and Routing

- Runtime / Host Service / adapter / authority implementation owner: ENG-AGENT / TL
- ETAS-LIAISON engagement: upstream tracking after direct submission
- Handoff or attribution note: route to `etas-core`, which owns `ConsoleRequest`, `ExecutionBudget`, and `LocalStdioClient`; interpreter integration may also need cancellation plumbing.

## Reproduction Environment

| Item | Value |
|---|---|
| `etas.toml` | `tests/fixtures/etas008/single_line_project/etas.toml`; zero package dependencies |
| `etas.lock` | absent |
| Etas CLI / version | `etas 0.1.0` |
| Relevant upstream revision | Etas `e8a38bc86ad9a5d9706da6f3c28735d29203e555`; etas-core `64997eedc8436e9a9124b41e2e0de4723dafa056`; etas-interpreter `a5252c9c60f96327b91cb6647ef4fc4ef8404799` |
| Rust version | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |
| OS / architecture | Ubuntu 26.04 container, Linux `aarch64` |
| Runtime profile | local-static `console=allow`, approval denied; `--budget-time 100ms` |

The revisions are necessary because this report concerns the concrete Host implementation and the experimental CLI version is not a unique source identity.

## Minimal Reproduction

- Path: `tests/fixtures/etas008/single_line_project/`
- Complete canonical command: `docker compose run --rm --no-deps --tty=false dev /workspace/scripts/etas-008-verify.sh`
- Regression cases: `non_tty_read_budget` and `tty_input_interrupt`

## Expected Result

A pending Console read stops at the run-owned deadline or cancellation signal and returns a stable Host outcome without requiring input or terminating the whole CLI process.

## Actual Result

After `READY`, the read remains blocked more than 350 ms despite a 100 ms budget. Supplying input releases the read, after which the CLI exits `3` with `execution time budget is exhausted`. In a pseudo-terminal, Ctrl-C terminates the CLI with `SIGINT`; no structured active-turn cancellation result is emitted.

## Specification Basis and Attribution

`ConsoleRequest` explicitly contains `budget: ExecutionBudget`. The interpreter checks time before dispatch, but `LocalStdioClient::execute_local` performs a blocking standard-input call and never reads the request budget. Discarding a request-owned resource bound is a Host implementation software bug.

## Workaround

- Approach: none accepted; whole-process/container termination remains final containment only
- Risk / SLOC cost: a downstream input thread or process supervisor would duplicate Host lifecycle and session semantics
- Owner: ENG-AGENT / TL if a workaround is proposed
- Removal trigger / criteria: pending Console reads honor deadline/cancellation and return a stable result; ETAS-008 cancellation regressions pass
- Related ADR: none

## Upstream and Fix

- Duplicate search: completed 2026-09-05; no matching Issue found in `etas-core`
- Upstream issue: [`etas-project/etas-core#6`](https://github.com/etas-project/etas-core/issues/6), submitted 2026-09-05
- Submission authorization: the project user explicitly approved publishing the reproduction, versions, and environment on 2026-09-05
- Upstream response / status: Liaison rechecked on 2026-09-08: Issue remains CLOSED and referenced fix PRs remain MERGED. ETAS-010 migration and regression subsequently received independent TL acceptance; QA validation and formal Nomo closure remain pending.
- Fix / release reference: merged [`etas-core#7`](https://github.com/etas-project/etas-core/pull/7) at `5406b4b`.

## Regression and Closure Evidence

- Nomo regression test: `scripts/etas-008-verify.sh`, cases `non_tty_read_budget` and `tty_input_interrupt`
- Result before fix: reproduced in the canonical container
- Result after fix: TL independently reran the affected regression and accepted CLI `eb3d22b` / core `5406b4b` / interpreter `673383b` / frontend `f24b445` on 2026-09-08. Full identities, actual counts and bounded conclusions are recorded in [ETAS-010 TL review](ETAS-010_TL_REVIEW.md). This supersedes the earlier engineering-only disposition; QA-REL validation and formal closure remain pending.
- QA verification: pending QA-REL
- Workaround removed: not applicable
- Closure approval: pending

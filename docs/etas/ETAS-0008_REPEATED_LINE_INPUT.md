# ETAS-0008: Repeated `std.io.read_line()` Skips the Second Input Continuation

- Status: Verified — TL independently accepted the ETAS-010 migrated fix on 2026-09-08; QA validation and formal closure pending
- Current evidence: [ETAS-010 independent TL review](ETAS-010_TL_REVIEW.md) and [engineering migration](ETAS-010_MERGED_HOST_FIX_MIGRATION.md); earlier observations below describe the original failing baseline.
- Type: INTERPRETER
- Severity: S1
- Nomo technical owner: ENG-AGENT / TL
- ETAS-LIAISON: tracking; ENG-AGENT submitted directly under explicit user authorization
- Date found: 2026-09-05
- Affected milestone / Nomo work item: M1 / ETAS-008; blocks M2 / UI-001
- Suspected upstream repository: `etas-project/etas-interpreter`
- Upstream issue: [`etas-project/etas-interpreter#1`](https://github.com/etas-project/etas-interpreter/issues/1)

## Summary and Impact

A checked Etas flow that calls `std.io.read_line()` twice performs only the first `Console.stdin_read_line`. The second call and its dependent stdout writes are skipped, later independent stderr output still runs, and the CLI exits `0`. This software bug blocks a multi-turn P0 line terminal and is S1 because no project-side interpreter workaround is accepted.

## Ownership and Routing

- Runtime / Host Service / adapter / authority implementation owner: ENG-AGENT / TL
- ETAS-LIAISON engagement: upstream tracking after direct submission
- Handoff or attribution note: route to `etas-interpreter`, which executes checked HIR and resumes the continuation after Console boundaries. The Host services the first request successfully, and the trace contains no second request.

## Reproduction Environment

| Item | Value |
|---|---|
| `etas.toml` | `tests/fixtures/etas008/line_project/etas.toml`; zero package dependencies |
| `etas.lock` | absent |
| Etas CLI / version | `etas 0.1.0` |
| Relevant upstream revision | Etas `e8a38bc86ad9a5d9706da6f3c28735d29203e555`; etas-core `64997eedc8436e9a9124b41e2e0de4723dafa056`; etas-interpreter `a5252c9c60f96327b91cb6647ef4fc4ef8404799` |
| Rust version | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |
| OS / architecture | Ubuntu 26.04 container, Linux `aarch64` |
| Runtime profile | local-static `console=allow`, approval denied |

The revisions are necessary because the experimental CLI reports only `0.1.0` and does not uniquely identify the implementation.

## Minimal Reproduction

- Path: `tests/fixtures/etas008/line_project/`
- Complete canonical command: `docker compose run --rm --no-deps --tty=false dev /workspace/scripts/etas-008-verify.sh`
- Regression case: `stdlib_repeated_line_io`

## Expected Result

Both calls consume one line and all stdout/stderr writes execute in source order.

## Actual Result

With input `alpha\nbeta`, stdout ends at `SECOND<`, stderr contains `ERR_DONE`, and the command exits `0`. The trace contains one `Console.stdin_read_line` instead of two.

## Specification Basis and Attribution

The standard API and interpreter design define `std.io.read_line()` as a Console call returning a string. The checked source contains two sequential calls, so silently omitting the second call and dependent work while returning success is an interpreter software bug rather than an undefined rich-terminal behavior.

## Workaround

- Approach: none accepted
- Risk / SLOC cost: a project-side interpreter or one-read-per-process loop would duplicate execution/session semantics and cannot provide a correct multi-turn terminal
- Owner: ENG-AGENT / TL if a workaround is proposed
- Removal trigger / criteria: two or more sequential standard-library Console calls resume correctly and the ETAS-008 regression passes
- Related ADR: none

## Upstream and Fix

- Duplicate search: completed 2026-09-05; no matching Issue found in `etas-interpreter`
- Upstream issue: [`etas-project/etas-interpreter#1`](https://github.com/etas-project/etas-interpreter/issues/1), submitted 2026-09-05
- Submission authorization: the project user explicitly approved publishing the reproduction, versions, and environment on 2026-09-05
- Upstream response / status: Liaison rechecked on 2026-09-08: Issue remains CLOSED and referenced fix PRs remain MERGED. ETAS-010 migration and regression subsequently received independent TL acceptance; QA validation and formal Nomo closure remain pending.
- Fix / release reference: merged [`etas-interpreter#2`](https://github.com/etas-project/etas-interpreter/pull/2) at `673383b`.

## Regression and Closure Evidence

- Nomo regression test: `scripts/etas-008-verify.sh`, case `stdlib_repeated_line_io`
- Result before fix: reproduced in the canonical container
- Result after fix: TL independently reran the affected regression and accepted CLI `eb3d22b` / core `5406b4b` / interpreter `673383b` / frontend `f24b445` on 2026-09-08. Full identities, actual counts and bounded conclusions are recorded in [ETAS-010 TL review](ETAS-010_TL_REVIEW.md). This supersedes the earlier engineering-only disposition; QA-REL validation and formal closure remain pending.
- QA verification: pending QA-REL
- Workaround removed: not applicable
- Closure approval: pending

# ETAS-0005: Command Host Does Not Enforce Time or Output Bounds

- Status: Verified — TL independently accepted the ETAS-010 migrated fix on 2026-09-08; QA validation and formal closure pending
- Current evidence: [ETAS-010 independent TL review](ETAS-010_TL_REVIEW.md) and [engineering migration](ETAS-010_MERGED_HOST_FIX_MIGRATION.md); earlier observations below describe the original failing baseline.
- Type: CORE-HOST
- Severity: S1
- Nomo technical owner: ENG-AGENT / TL
- ETAS-LIAISON: submitted and tracking
- Date found: 2026-09-04
- Affected milestone / Nomo work item: M1 / ETAS-005; blocks M2 / TOOL-003
- Suspected upstream repository: `etas-project/etas-core`
- Upstream issue: [`etas-project/etas-core#3`](https://github.com/etas-project/etas-core/issues/3)

## Summary and Impact

`LocalCommandClient` ignores the request's execution deadline and buffers stdout/stderr without a configurable limit. This software bug prevents Nomo from enforcing the P0 command timeout and output-bound requirements through the locked Host path. No accepted workaround exists, so it is S1.

## Ownership and Routing

- Runtime / Host Service / adapter / authority implementation owner: ENG-AGENT / TL
- ETAS-LIAISON engagement: submitted and tracking
- Handoff or attribution note: keep time and output together as the command request's resource-bounds contract. Route to `etas-core`, which owns `CommandRequest`, `ExecutionBudget`, `CommandOutput`, and `LocalCommandClient`; split upstream only if maintainers require independent fixes.

## Reproduction Environment

| Item | Value |
|---|---|
| Probe manifest | `examples/repros/ETAS-0005/host_probe/Cargo.toml`; offline path dependency on the exact locked `etas-core` checkout |
| `etas.lock` | Integrated CLI lock SHA-256 `f2c001fcd3227fcedc9f6c32c83ee3c512d4fedf695f011b4f89dbfbb300d550` |
| Etas CLI / version | `etas 0.1.0`; installed CLI SHA-256 `4a3c99b35f2761e0f7d77ddd3d2c4ec1a1571e340d894c740598e6a9ee90c18c` |
| Relevant upstream revision | etas-core `a1636207a8c5c2aadbebf11543871ab058d86e00` plus reviewed Nomo diff `f6645ad702a04f11d571ab18fa5d81b34093fedd858d788f5eb5bcd93ad089a2` |
| Rust version | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |
| OS / architecture | Ubuntu 26.04 LTS, Linux `aarch64`, canonical network-disabled container |
| Runtime profile | Not required; the probe invokes the locked Host client directly with explicit checked grant and sandbox policy |

## Minimal Reproduction

- Standalone path: [`examples/repros/ETAS-0005/`](../../examples/repros/ETAS-0005/README.md)
- Complete command:

```bash
./scripts/container-shell.sh /workspace/examples/repros/ETAS-0005/reproduce.sh
```

## Expected Result

Command execution stops at the run-owned deadline and captures only a configured bounded amount of output, returning stable typed timeout/overflow results without deadlock or unbounded allocation.

## Actual Result

A request with a 50 ms `ExecutionBudget` completed a 300 ms sleep successfully after 328 ms. A command producing 1 MiB on each stream returned all 2 MiB; the request and Host API expose no output limit. Source inspection confirms a direct `wait_with_output().await` with no budget or output-bound path.

## Specification Basis and Attribution

Nomo P0 and the quality gates explicitly require command timeouts and output limits. The locked protocol already carries `ExecutionBudget`; ignoring its deadline is a software bug, and the absent output-limit contract is part of the same resource-bounds bug. Both belong to `etas-core`.

## Workaround

- Approach: none accepted
- Risk / SLOC cost: wrapping the Host client downstream would duplicate lifecycle-sensitive runtime logic and cannot be implemented through the current standard Etas source path
- Owner: ENG-AGENT / TL if a workaround is proposed
- Removal trigger / criteria: approved upstream bounds are locked and timeout/output regressions plus ETAS-005 pass without project-side command runtime code
- Related ADR: none

## Upstream and Fix

- Duplicate search: completed 2026-09-05; no matching Issue in `etas-core`
- Upstream Issue draft: [`examples/repros/ETAS-0005/UPSTREAM_ISSUE.md`](../../examples/repros/ETAS-0005/UPSTREAM_ISSUE.md)
- Upstream issue: [`etas-project/etas-core#3`](https://github.com/etas-project/etas-core/issues/3), submitted 2026-09-05
- Submission authorization: the project user explicitly approved publishing this Issue and its reproduction details on 2026-09-05
- Upstream response / status: Liaison rechecked on 2026-09-08: Issue remains CLOSED and referenced fix PRs remain MERGED. ETAS-010 migration and regression subsequently received independent TL acceptance; QA validation and formal Nomo closure remain pending.
- Fix / release reference: merged [`etas-core#7`](https://github.com/etas-project/etas-core/pull/7) at `5406b4b`.

## Regression and Closure Evidence

- Nomo regression test: ETAS-005 `command_timeout` and `bounded_output`
- Result before fix: reproduced; deadline ignored and full 2 MiB captured
- Result after fix: TL independently reran the affected regression and accepted CLI `eb3d22b` / core `5406b4b` / interpreter `673383b` / frontend `f24b445` on 2026-09-08. Full identities, actual counts and bounded conclusions are recorded in [ETAS-010 TL review](ETAS-010_TL_REVIEW.md). This supersedes the earlier engineering-only disposition; QA-REL validation and formal closure remain pending.
- QA verification: pending QA-REL
- Workaround removed: not applicable
- Closure approval: pending

# ETAS-0006: Cancelling a Command Request Leaves Its Process Running

- Status: Verified — TL independently accepted the ETAS-010 migrated fix on 2026-09-08; QA validation and formal closure pending
- Current evidence: [ETAS-010 independent TL review](ETAS-010_TL_REVIEW.md) and [engineering migration](ETAS-010_MERGED_HOST_FIX_MIGRATION.md); earlier observations below describe the original failing baseline.
- Type: CORE-HOST
- Severity: S1
- Nomo technical owner: ENG-AGENT / TL
- ETAS-LIAISON: submitted and tracking
- Date found: 2026-09-04
- Affected milestone / Nomo work item: M1 / ETAS-005; blocks M2 / TOOL-003 and the P0 cancellation gate
- Suspected upstream repository: `etas-project/etas-core`
- Upstream issue: [`etas-project/etas-core#4`](https://github.com/etas-project/etas-core/issues/4)

## Summary and Impact

Dropping or cancelling `LocalCommandClient::execute` drops the Rust Future but leaves the spawned process running. The implementation establishes neither kill-on-drop nor owned process-group/descendant cleanup. This software bug violates the P0 cancellation and no-orphan requirements with no accepted workaround, so it is S1.

## Ownership and Routing

- Runtime / Host Service / adapter / authority implementation owner: ENG-AGENT / TL
- ETAS-LIAISON engagement: submitted and tracking
- Handoff or attribution note: route to `etas-core`, which owns process creation and lifetime in `LocalCommandClient`. Keep this separate from ETAS-0005 because cancellation correctness requires explicit child/process-group ownership even after deadline enforcement exists.

## Reproduction Environment

| Item | Value |
|---|---|
| Probe manifest | `examples/repros/ETAS-0006/host_probe/Cargo.toml`; offline path dependency on the exact locked `etas-core` checkout |
| `etas.lock` | Integrated CLI lock SHA-256 `f2c001fcd3227fcedc9f6c32c83ee3c512d4fedf695f011b4f89dbfbb300d550` |
| Etas CLI / version | `etas 0.1.0`; Host-layer probe invokes the locked client directly |
| Relevant upstream revision | etas-core `a1636207a8c5c2aadbebf11543871ab058d86e00` plus reviewed Nomo diff `f6645ad702a04f11d571ab18fa5d81b34093fedd858d788f5eb5bcd93ad089a2` |
| Rust version | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |
| OS / architecture | Ubuntu 26.04 LTS, Linux `aarch64`, canonical network-disabled container |
| Runtime profile | Not required; the probe invokes the locked Host client directly with explicit checked grant and sandbox policy |

## Minimal Reproduction

- Standalone path: [`examples/repros/ETAS-0006/`](../../examples/repros/ETAS-0006/README.md)
- Complete command: `./scripts/container-shell.sh /workspace/examples/repros/ETAS-0006/reproduce.sh`

## Expected Result

Cancelling the caller terminates and reaps the owned command process and descendants, reaches a stable Host result, and leaves no orphan work.

## Actual Result

The probe starts a process that records its PID and waits for 30 seconds. After the Tokio caller task is aborted and confirmed cancelled, PID `2231` remained live in the recorded run. The test harness then terminated it. Source inspection finds no cancellation branch, kill-on-drop, process group, or descendant cleanup.

## Specification Basis and Attribution

Nomo P0 explicitly requires cancellation to stop active tool work and leave no orphan command. The failure is in the concrete `etas-core` local Command Host implementation.

## Workaround

- Approach: none accepted
- Risk / SLOC cost: container teardown is only final containment and cannot implement per-command cancellation, session correctness, or descendant cleanup
- Owner: ENG-AGENT / TL if a workaround is proposed
- Removal trigger / criteria: approved upstream ownership/cancellation behavior is locked and direct-child plus descendant regressions and ETAS-005 pass
- Related ADR: none

## Upstream and Fix

- Duplicate search: completed 2026-09-05; no matching Issue in `etas-core`
- Upstream Issue draft: [`examples/repros/ETAS-0006/UPSTREAM_ISSUE.md`](../../examples/repros/ETAS-0006/UPSTREAM_ISSUE.md)
- Upstream issue: [`etas-project/etas-core#4`](https://github.com/etas-project/etas-core/issues/4), submitted 2026-09-05
- Submission authorization: the project user explicitly approved publishing this Issue and its reproduction details on 2026-09-05
- Upstream response / status: Liaison rechecked on 2026-09-08: Issue remains CLOSED and referenced fix PRs remain MERGED. ETAS-010 migration and regression subsequently received independent TL acceptance; QA validation and formal Nomo closure remain pending.
- Fix / release reference: merged [`etas-core#7`](https://github.com/etas-project/etas-core/pull/7) at `5406b4b`.

## Regression and Closure Evidence

- Nomo regression test: ETAS-005 `command_cancellation`, `orphan_process_cleanup`, and fixture cleanup
- Result before fix: reproduced; PID survives Future cancellation
- Result after fix: TL independently reran the affected regression and accepted CLI `eb3d22b` / core `5406b4b` / interpreter `673383b` / frontend `f24b445` on 2026-09-08. Full identities, actual counts and bounded conclusions are recorded in [ETAS-010 TL review](ETAS-010_TL_REVIEW.md). This supersedes the earlier engineering-only disposition; QA-REL validation and formal closure remain pending.
- QA verification: pending QA-REL process-isolation regression
- Workaround removed: not applicable
- Closure approval: pending

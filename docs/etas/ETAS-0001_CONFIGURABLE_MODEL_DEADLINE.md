# ETAS-0001: Runtime Model Deadline Is Not Configurable

- Status: Verified — merged upstream, ETAS-009 independently accepted, formal closure pending QA-REL and PM
- Type: LANG-GAP / CLI-PKG configuration gap
- Severity: S1
- Nomo technical owner: ENG-AGENT / TL
- ETAS-LIAISON: upstream closure recorded; event tracking complete unless the merged behavior changes
- Date found: 2026-09-04
- Affected milestone / Nomo work item: M1 / ETAS-003
- Suspected upstream repository: [`etas-project/etas`](https://github.com/etas-project/etas)
- Upstream issue: [`etas-project/etas#1`](https://github.com/etas-project/etas/issues/1)

## Summary and Impact

The original Etas runtime model profile could not select a bounded request deadline, so the healthy local Qwen 3.5 9B path failed at the fixed approximately 4.5-second transport window. The merged implementation now exposes the bounded deadline and the converted regression passes without a downstream patch.

## Ownership and Routing

- Runtime / Host Service / adapter / authority implementation owner: ENG-AGENT / TL
- ETAS-LIAISON engagement: submitted and tracking
- Handoff or attribution note: ADR-0007 routes this software bug to `etas`, linking `etas-core` for the transport implementation. The verified fix does not change that attribution.

ETAS-LIAISON owns only the standalone reproduction, duplicate search, Issue preparation/submission, and tracking. ENG-AGENT owned the temporary downstream patch and its completed removal from Nomo integration.

## Reproduction Environment

| Item | Value |
|---|---|
| `etas.toml` | [`examples/repros/ETAS-0001/etas.toml`](../../examples/repros/ETAS-0001/etas.toml); one runtime profile, one model, one retry attempt |
| `etas.lock` | No reproduction-local lockfile; the project has no package dependencies. Nomo's CLI baseline lock is `etas.lock`, SHA-256 `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b` |
| Etas CLI / version | `etas 0.1.0` |
| Relevant upstream revision | `etas` `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca`; resolved `etas-core` `a1636207a8c5c2aadbebf11543871ab058d86e00` |
| Rust version | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |
| OS / architecture | Ubuntu 26.04 LTS, Linux `aarch64`, canonical network-disabled container |
| Runtime profile | `slow-model`; loopback `omlx-openai`, fake environment-only bearer token, one attempt |

The exact revisions are necessary because the selected source has no release tag and `etas 0.1.0` alone does not uniquely identify the CLI and resolved transport implementation. On 2026-09-04 the two revisions also remained the heads of their respective upstream `main` branches.

## Minimal Reproduction and Converted Regression

- Path: [`examples/repros/ETAS-0001/`](../../examples/repros/ETAS-0001/README.md)
- Preconditions: canonical Nomo container with the recorded Etas CLI; no external network or real model is required
- Complete command:

```bash
./scripts/container-shell.sh /workspace/examples/repros/ETAS-0001/reproduce.sh
```

The original reproduction contains one `.es` agent call, one manifest profile, and a loopback-only server that returns a valid completion after six seconds. ETAS-009 converted the same harness into a regression that requires the merged deadline support to complete successfully.

Artifact SHA-256 values before and after conversion:

| Artifact | Original reproduction SHA-256 | Verified regression SHA-256 |
|---|---|---|
| `etas.toml` | `d28f514c6ce8fd39c549d124ebd7d3cd9c6d816a3d836261115a550aaf177b1f` | `3d22b89b0d148add2374a6dc58237379c709813f6bb0292b73047cc821dafc52` |
| `src/app/main.es` | `08d56e4f548a8ac4b708d8c794d8a69d369e6fda172bb7caafdc18e9b13f622d` | `08d56e4f548a8ac4b708d8c794d8a69d369e6fda172bb7caafdc18e9b13f622d` |
| `slow_model.py` | `9ff767899fef1611c98e1f3b06ecdcbefe316e1947a9eb9c2c3200804c21d33b` | `9ff767899fef1611c98e1f3b06ecdcbefe316e1947a9eb9c2c3200804c21d33b` |
| `reproduce.sh` | `7e71ae6f78fbdbe2c6bf6e90024f276f24ab9dc8e699987d96f160939b8447fd` | `cc66a84362e71d563748d8f45c8740b338e73e058a29432c29a8df2e2754e2d8` |

## Expected Result

A runtime model profile can select an explicit, validated, bounded request deadline. The effective non-secret value appears in the printed profile fingerprint, remains distinct from retry count and Agent token budgets, and preserves cancellation behavior. A six-second healthy response succeeds when the configured deadline permits it.

## Original Actual Result Before Fix

A clean container run reproduced the minimized result and returned Etas exit `3` after 4 seconds:

```text
error[analysis::UnhandledRuntimeError]: model host boundary failed: HTTP request failed
EXIT: 3
ELAPSED_SECONDS: 4
ETAS-0001 reproduced: model deadline is fixed and not configurable
```

The server remains healthy and attempts to return a valid response at six seconds. No profile field exists to extend the caller-enforced deadline.

## Specification Basis and Attribution

This software bug was a missing configuration capability rather than a violation of a previously promised runtime-profile behavior. The original [Etas runtime-profile documentation](https://github.com/etas-project/etas/blob/3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca/README.md#runtime-profiles) described the local omlx path without a configurable deadline. The locked [`RuntimeModelProfile`](https://github.com/etas-project/etas/blob/3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca/crates/etas_package/src/manifest/mod.rs#L223-L238) exposed no deadline, while [`TimeoutConfig::local()`](https://github.com/etas-project/etas-core/blob/a1636207a8c5c2aadbebf11543871ab058d86e00/crates/etas_host/src/transport/timeout.rs) fixed connect/read/write durations. The owning repository was therefore `etas` for manifest/CLI integration, with `etas-core` linked for transport ownership.

## Workaround

- Approach: historical minimal bounded downstream Etas patch exposing a model deadline in the runtime profile and fingerprint; removed by ETAS-009
- Risk / SLOC cost: retired temporary upstream divergence; no Nomo product SLOC
- Owner: ENG-AGENT; TL technical accountability
- Removal trigger / criteria: an approved upstream Etas revision exposes an equivalent bounded deadline and ETAS-001 through ETAS-003 regressions pass without the patch
- Related ADR: [ADR-0007](../decisions/ADR-0007-constrain-local-model-transport-and-etas-timeout.md)

## Upstream and Fix

- Duplicate search: on 2026-09-04, `gh issue list --repo etas-project/etas --state all --limit 100` returned an empty list; current `main` source was also inspected and still lacks the field
- Upstream Issue draft: [`examples/repros/ETAS-0001/UPSTREAM_ISSUE.md`](../../examples/repros/ETAS-0001/UPSTREAM_ISSUE.md)
- Reproduction integration commit: `653dfb73f5ecb233821b63b9f0657b5bf6263999` (code/test-only; Markdown and project documents excluded)
- Upstream issue: [`etas-project/etas#1`](https://github.com/etas-project/etas/issues/1), submitted 2026-09-04
- Submission authorization: the PO/project user reviewed the drafts and explicitly directed ETAS-LIAISON on 2026-09-04 to submit both Issues using the current `gh` account without treating GOV-006 as a blocker for these submissions
- Upstream response / status: Issue closed on 2026-09-05 after the implementation merged to both repositories
- Fix / release reference: merged `etas-core` main commit `64997ee` and merged `etas` main commit `e8a38bc`
- Specific revision used for accepted mitigation: `etas-core` `3d50970`, `etas` `1f8ee64`, combined with the ETAS-0002 sibling changes in Nomo commits `2edbefa` and `77c2a54`; merged `64997ee` / `e8a38bc` verification completed under ETAS-009

## Regression and Closure Evidence

- Nomo regression test: ETAS-003 deterministic timeout case plus the converted standalone regression
- Result before fix: reproduced, Etas exit `3` near 4.5 seconds
- Result after fix: independently verified — the original six-second response completed with Etas exit `0` under the merged eight-second profile deadline; ETAS-001..003, clean-volume bootstrap, identity, gateway, affected boundary, and real Qwen gates passed
- QA verification: pending QA-REL appointment
- Workaround removed: yes — combined patch bundle deleted and merged revisions locked by ETAS-009
- Closure approval: TL approved `Verified`; formal `Closed` status remains pending QA-REL verification and PM synchronization

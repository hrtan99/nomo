# ETAS-0007: Command Cannot Be Constructed or Injected Through the Standard Etas Source Path

- Status: Verified — TL independently accepted the ETAS-010 migrated fix on 2026-09-08; QA validation and formal closure pending
- Current evidence: [ETAS-010 independent TL review](ETAS-010_TL_REVIEW.md) and [engineering migration](ETAS-010_MERGED_HOST_FIX_MIGRATION.md); earlier observations below describe the original failing baseline.
- Type: LANG-GAP / CORE-HOST
- Severity: S1
- Nomo technical owner: ENG-AGENT / TL
- ETAS-LIAISON: submitted and tracking
- Date found: 2026-09-04
- Affected milestone / Nomo work item: M1 / ETAS-005; blocks M2 / TOOL-003
- Suspected upstream repository: `etas-project/etas-core`, linking `etas-project/etas-interpreter` and `etas-project/etas`
- Upstream issue: [`etas-project/etas-core#5`](https://github.com/etas-project/etas-core/issues/5)

## Summary and Impact

The standard command flow requires the representation-less `Command` support type, but checked Etas source cannot construct it and the normal CLI entry cannot inject a typed value. This software bug prevents Nomo from reaching the standard Command Host path from product source. It blocks P0 command execution with no accepted workaround, so it is S1.

## Ownership and Routing

- Runtime / Host Service / adapter / authority implementation owner: ENG-AGENT / TL
- ETAS-LIAISON engagement: submitted and tracking
- Handoff or attribution note: route initially to `etas-core`, which owns the support type and standard API contract, while linking `etas-interpreter` for `InterpValue::Command` and `etas` for the fixed CLI entry signature.

## Reproduction Environment

| Item | Value |
|---|---|
| `etas.toml` | `examples/repros/ETAS-0007/etas.toml`; checked wrapper plus an isolated construction probe |
| `etas.lock` | Integrated CLI lock SHA-256 `f2c001fcd3227fcedc9f6c32c83ee3c512d4fedf695f011b4f89dbfbb300d550` |
| Etas CLI / version | `etas 0.1.0`; installed CLI SHA-256 `4a3c99b35f2761e0f7d77ddd3d2c4ec1a1571e340d894c740598e6a9ee90c18c` |
| Relevant upstream revision | etas-core `a1636207a8c5c2aadbebf11543871ab058d86e00`; etas-interpreter `a5252c9c60f96327b91cb6647ef4fc4ef8404799`; Etas `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca` |
| Rust version | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |
| OS / architecture | Ubuntu 26.04 LTS, Linux `aarch64`, canonical network-disabled container |
| Runtime profile | ETAS-005 `command`; fingerprint `fnv1a64:0f11babf0032df32` |

## Minimal Reproduction

- Standalone path: [`examples/repros/ETAS-0007/`](../../examples/repros/ETAS-0007/README.md)
- Complete command: `./scripts/container-shell.sh /workspace/examples/repros/ETAS-0007/reproduce.sh`

## Expected Result

Checked Etas source can reliably create a command request or receive one through an explicit typed Host/CLI injection path, then invoke `std.host.command.run` under checked effect and runtime authority.

## Actual Result

The source record is not assignable to `std.host.command.Command` and exits `1`. Selecting the typed wrapper as the CLI entry also exits `1` because `etas run` requires `flow run_command(args: Array[string]) -> i32`. The interpreter has an internal `InterpValue::Command`, but no normal checked source/CLI path produces it.

## Specification Basis and Attribution

Nomo P0 requires controlled commands, while the locked Etas design does not define how user source obtains this opaque support value. The software bug is classified as `LANG-GAP`; no existing constructor behavior is claimed because no constructor exists. The public type contract belongs first to `etas-core`, with likely interpreter and CLI integration work.

## Workaround

- Approach: none accepted
- Risk / SLOC cost: a parallel project command adapter would duplicate authority- and lifecycle-sensitive runtime logic and requires a separate approved ADR
- Owner: ENG-AGENT / TL if proposed
- Removal trigger / criteria: approved upstream construction/injection is locked and ETAS-005 source-level plus Host regressions pass without a project adapter
- Related ADR: none

## Upstream and Fix

- Duplicate search: completed 2026-09-05; no matching Issue in `etas-core`, `etas-interpreter`, or `etas`
- Upstream Issue draft: [`examples/repros/ETAS-0007/UPSTREAM_ISSUE.md`](../../examples/repros/ETAS-0007/UPSTREAM_ISSUE.md)
- Upstream issue: [`etas-project/etas-core#5`](https://github.com/etas-project/etas-core/issues/5), submitted 2026-09-05
- Submission authorization: the project user explicitly approved publishing this Issue and its reproduction details on 2026-09-05
- Upstream response / status: Liaison rechecked on 2026-09-08: Issue remains CLOSED and referenced fix PRs remain MERGED. ETAS-010 migration and regression subsequently received independent TL acceptance; QA validation and formal Nomo closure remain pending.
- Fix / release reference: merged [`etas-core#7`](https://github.com/etas-project/etas-core/pull/7) at `5406b4b`; [`etas-interpreter#2`](https://github.com/etas-project/etas-interpreter/pull/2) at `673383b`; [`etas#2`](https://github.com/etas-project/etas/pull/2) at `eb3d22b`.

## Regression and Closure Evidence

- Nomo regression test: ETAS-005 `cli_command_constructor` and `cli_command_entry_input`
- Result before fix: reproduced; both paths exit `1`
- Result after fix: TL independently reran the affected regression and accepted CLI `eb3d22b` / core `5406b4b` / interpreter `673383b` / frontend `f24b445` on 2026-09-08. Full identities, actual counts and bounded conclusions are recorded in [ETAS-010 TL review](ETAS-010_TL_REVIEW.md). This supersedes the earlier engineering-only disposition; QA-REL validation and formal closure remain pending.
- QA verification: pending QA-REL
- Workaround removed: not applicable
- Closure approval: pending

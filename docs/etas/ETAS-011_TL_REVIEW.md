# ETAS-011 — Independent TL Review

- Date: 2026-09-08
- Reviewer: Technical Lead (TL), independently reviewing ENG-AGENT's handoff
- Disposition: merged migration technically accepted; ETAS-0004 **Verified**, not Closed
- Scope: reviewed working-tree and untracked migration artifacts; no new commit or publication
- Independent QA, ENV-003, architecture acceptance, M1 exit and PM closure remain open

## Outcome and Identity

Accept [ETAS-011 merged migration](ETAS-011_MERGED_PATH_IDENTITY_MIGRATION.md) as the current development baseline:

| Item | Accepted identity |
|---|---|
| CLI | `eb3d22b10f30fd1d5b4a376d896fec866efe964b`, tree `6ec029dff3d603eafbb42a062a5aee74734e329c` |
| Core | `9c9d3a17b007745c81e03bb49c977c9f65454b6f`, tree `f0c50e90db91f1029cb88ccfc2cedee62ee7f157` |
| Interpreter | `5de9203109c75746f53e8e6bd8083fbd932f73bc`, tree `ede5e670933b3bf61f4492d8db284532022aded3` |
| Frontend | `f24b44550c655099c9773ab22ba231cfd8ee1fcc`, unchanged |
| Integration Cargo lock SHA-256 | `3e8bfec4e09a57b52bcf4bb29f9e8c394eb91e23eadf1eb8287de9a2ff8e60d1` |
| Installed CLI SHA-256 | `0dead4ce2fd435a2c711629a7197bc0da041ed7ad2ff241f2f4f9b3ef17fbaad` |
| Nomo package lock SHA-256 | `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b`, zero dependencies |

TL compared candidate and merged Git tree identities in their separate caches: both core and interpreter trees match exactly. The normal shallow core checkout does not retain the candidate commit object; cross-checkout tree comparison establishes equivalence without fetching or modifying it. This includes the extra HTTP-prefix changes, not only the path-identity fix.

Normal offline bootstrap was independently rerun: 27 CLI unit and 112 integration passes, 4 live tests ignored, matching installed binary. TL reviewed engineering's initially empty-cache bootstrap log at `/tmp/nomo-etas011-provenance.JJIcNr/clean-bootstrap.log`: same test counts, exact new source/tree/lock and binary identities. **The empty-cache build is reused engineering evidence, not a second TL clean build.** Source/lock guards were read and all four staged/unstaged drift checks independently rerun; only their own markers were restored.

## Fix Mapping and Compatibility

The original ETAS-0004 remains a static call-chain bug; no end-to-end reproducer required. TL inspected retained `cap_std::fs::Dir` plus same-file root equality, normalized region binding, descriptor-relative read/list/stat, retained-parent atomic write/delete, component-wise directory creation, no-follow snapshot capture and retained-parent rollback. The corresponding operations no longer reconstruct an ambient absolute pathname after their checked binding.

Unix command cwd retains an opened directory through child spawn and uses `fchdir`; no parent-process cwd change occurs. Non-Unix explicitly reports unavailable. All thirteen added path-identity tests run in the full Host suite. This establishes the inspected operation binding, not a permanently pinned leaf for every future use of a WorkspacePath, all filesystem mutations, arbitrary daemon containment or durable cross-process identity.

Accept the ETAS-004 probe diagnostic update: missing path remains `InvalidRequest`; OS permission failures change from `ProviderUnavailable` to `AuthorityDenied`; the generic message becomes `workspace capability operation failed`. OS error details, outside-target integrity and absence of temporary files after atomic failure remain asserted. No weakened success/denial condition was found.

The five new CLI checkpoint cases are correctly scoped: ordinary checkpoint host state has trace/budget, not invocation workspace roots; current-profile root reconstruction rejects missing roots and a file where a directory is required, and resumes after the valid directory returns. Artifact data is unchanged. Separately, `api/codec/checkpoint.rs` decodes serialized model-request authority via `authority_context_from_json` and `workspace_root_from_json`, which calls `WorkspaceRoot::new`. Static inspection plus the full interpreter suite supports this separate codec change; the five CLI tests do **not** directly exercise that serialized model-request root path. Neither path proves Nomo's durable workspace binding.

## Independent Execution and Reused Evidence

Canonical Ubuntu 26.04 Linux/arm64, UID 10001, read-only project/root, no network for runtime tests, dropped capabilities. Logs retained in `/home/nomo/.cargo/nomo-tl-011-arch.RGAuhg/`.

| Check | Independent TL result |
|---|---|
| Normal bootstrap / drift protection | 27 unit + 112 integration passes, 4 live ignored; 4 drift cases pass |
| ETAS-001 package path | Temporary project update/lock/prepare/check/check-all/Phase 1/run/effects pass; lock unchanged |
| ETAS-002 / 003 | 21 / 9 deterministic cases pass |
| ETAS-004 / 005 | CLI surfaces and 8 File / 12 command Host cases pass |
| ETAS-006 | 15 scripted cases + 9 Host probes pass; included interpreter tests remain bounded feasibility evidence |
| ETAS-007 | 13 CLI/artifact checks + 8 interpreter regressions pass; three application-owned boundaries remain |
| ETAS-008 | 10 passing labels; raw process-cancel and short-y observations remain, not graceful Nomo UI acceptance |
| ETAS-010 on merged graph | 6 source/restart labels; Host filters 11 command, 4 Console, 17 filesystem; full interpreter 290 passes |
| ETAS-011 merged | Full Host 149 passes, 2 live ignored; File probe 8 passes; current-root CLI checkpoint 5 passes |
| Additional HTTP delta | 22 `etas_builtin` HTTP codec tests pass on a pristine merged-source archive seeded with the integration lock |
| Model software bugs / gateway | ETAS-0001 six-second response passes; ETAS-0002 typed `enable_thinking=false` wire check passes; gateway 3 unit tests pass |
| ARCH-001-S1 | 17 assertion groups pass; negative admission observations reproduced; separate [TL disposition](ARCH-001_S1_TL_REVIEW.md) refuses full architecture admission |

Suite/filter overlaps are not summed into unique coverage. Zero-match auxiliary binaries and ignored live tests are not passes. Normal bootstrap uses `--locked`; isolated auxiliary archives may prune seeded locks as documented by engineering.

TL also reviewed engineering's real Qwen log (`live-qwen.log` in the host provenance directory): success with fingerprint `fnv1a64:62788df85496e69c`, gateway image `sha256:f51663ef85cd8d4d14319e944ccd24fe3e59b68167e5819926c944d3516f8f1b`, internal-only Agent and absent upstream key. **This live run and the four fixed-mode wrapper runs are reused engineering evidence**, not newly executed by TL in this turn. Independent deterministic model/source/Host regressions cover their underlying affected behavior; no new real credential access was needed.

## Complete Delta and SLOC

The retained ETAS-010 patch hashes to `d313210b13c93162b529a40ced970ef6a5243c2de66c3c1611a44283540a1949`, matching prior TL acceptance. The pre-migration archive hashes to `2d9229589ea8ec82346d7863cc645383455fb7374817af3f9d740e355a0d870e`. TL compared its actual files (excluding macOS metadata) with current files: only the documented lock, seven identity-bearing scripts and ETAS-004 diagnostic probe differ. Existing ETAS-010 source fixtures and fixed-mode wrappers are preserved. Lock changes add fourteen capability-related package records and update the interpreter reference; unrelated existing package versions remain pinned.

Current tracked delta from `8ecdeb2`, `git diff --binary 8ecdeb2 -- patches scripts tests`, SHA-256: `83600096a72d8b1766039912db0b219631672649ba60dd5b052b81c7d3732e95`. This does not include the untracked artifacts below; they were inspected separately:

| Artifact | SHA-256 |
|---|---|
| `scripts/etas-011-merged-verify.sh` | `61503eca2b9f0d627689092aa1cb3f91b732937d77452d94b3f06e9cd22450f1` |
| `scripts/etas-011-verify.sh` (retained candidate path) | `dd8cbb854808be4641a41ca7ab51d5266ab597c6edbc4ae9601d8ea5ba10213c` |
| `tests/fixtures/etas011/checkpoint_probe.py` | `9f205d02a06015ef7c1d707ff38ae1c9c750213dde2fed8efb71edeca3f2a0c3` |
| `tests/fixtures/etas011/host_probe/src/main.rs` | `6c4690eab518a088a8a4d343c97ea96eee3219657ad0e790b2723ac4f92715f9` |
| `tests/fixtures/etas011/host_probe/Cargo.toml` | `4e3e38cf7db86583839a56b136daac64401e9b4ebad8e94d91cb5253c78ef6d3` |
| `scripts/etas-010-verify.sh` (identity migrated) | `d4a313ce47cd29763585b9ae44ad55a681c5a8ca5befb6026e841862546b73a1` |

ARCH-001 fixture identities are independently matched to their separate engineering record. Whole-workspace recount: product 5 / 6 raw, tests 2,505 / 2,816 raw, examples 572 / 670 raw, scripts 1,581 / 1,810 raw. Migration-only delta remains +60 test/+21 script SLOC; subsequent ARCH spike adds +339/+6. This TL delivery is documentation-only, zero code SLOC. The counting policy remains provisional for later TL/QA tool confirmation. No source, lock, test or script edit was required; no commit/publication occurred. Test-owned temporary state was cleaned by existing fixtures; review logs and dedicated disposable build/package evidence remain for audit, without deleting user data or shared caches.

## Disposition

ETAS-0004 moves from Fix Available to **Verified**. Remove its specific technical implementation blocker from TOOL-001/002; do not start those work items before ARCH-001, QA and M1 gates. ETAS-004 remains closed as feasibility work. ETAS-011 moves to Validation pending QA-REL and PM closure; no local software bug is marked Closed. The other eight software bug records retain Verified status.

No new upstream software bug or implementation correction was identified in this migration. The separate ARCH-001-S1 admission failure does not reopen ETAS-0004: command-inaccessible application state, lifetime ownership, persistent identity and graceful controller cancellation were not established by its path-operation fix. QA must validate the merged baseline, including File diagnostics, thirteen fix regressions, checkpoint scope, affected authority/model/terminal/session paths and ENV-003 before final closure. STATUS.md remains for PM synchronization.

# ETAS-011 — Merged Path-Identity Migration

- Owner: ENG-AGENT
- Date: 2026-09-08
- Status: TL technically accepted on 2026-09-08 — independent QA and PM closure pending
- Scope: normal dependency migration for [ETAS-0004](ETAS-0004_WORKSPACE_PATH_SYMLINK_RACE.md); no product implementation or upstream submission
- Prior evidence: [candidate assessment](ETAS-011_PATH_IDENTITY_CANDIDATE.md), [ETAS-010 TL review](ETAS-010_TL_REVIEW.md)

## Outcome and Dependency Identity

Independent [TL review](ETAS-011_TL_REVIEW.md) accepts the merged graph, fix mapping, diagnostics and checkpoint clarification. ETAS-0004 is now Verified; its technical blocker is removed, while QA/ARCH/M1 gates remain. The engineering-stage observations below retain their original evidence scope and are superseded by this review where they describe pending TL disposition.

The normal CLI/bootstrap/lock graph now includes the merged path-identity fix. Cached and initially empty-cache builds pass and produce the same binary. All affected baseline matrices, bounded post-fix tests and the separate real Qwen check pass. Engineering found no new upstream software bug in this scope. ETAS-0004 remains Fix Available until TL/QA acceptance; engineering does not remove product integration gates unilaterally.

| Component | Before: TL-reviewed ETAS-010 | After: ETAS-011 engineering |
|---|---|---|
| CLI source | `eb3d22b10f30fd1d5b4a376d896fec866efe964b` | unchanged |
| CLI tree | `6ec029dff3d603eafbb42a062a5aee74734e329c` | unchanged |
| core | `5406b4b8af37a5000448fb5140879e953ea91a91` | `9c9d3a17b007745c81e03bb49c977c9f65454b6f` |
| core tree | `7396fcb8bc1344113be39b03caadca5356abe4f4` | `f0c50e90db91f1029cb88ccfc2cedee62ee7f157` |
| interpreter | `673383b6dfa32704d1ccd1f5051e5344aec99c86` | `5de9203109c75746f53e8e6bd8083fbd932f73bc` |
| interpreter tree | historical reviewed commit | `ede5e670933b3bf61f4492d8db284532022aded3` |
| frontend | `f24b44550c655099c9773ab22ba231cfd8ee1fcc` | unchanged |
| integration Cargo lock SHA-256 | `85f6b91c18e5ac5a880f1d75e622eabf75378e459a3b84b00ac4b9ff3e0bed03` | `3e8bfec4e09a57b52bcf4bb29f9e8c394eb91e23eadf1eb8287de9a2ff8e60d1` |
| installed CLI SHA-256 | `b96945bbd663a36960b7b42109a32220aa450622674534c363c63d396cf73c81` | `0dead4ce2fd435a2c711629a7197bc0da041ed7ad2ff241f2f4f9b3ef17fbaad` |

Git comparisons of merged core against candidate `3d727dd` and merged interpreter against `8f955f4` both exited 0 with empty diffs. The accepted static mapping and thirteen upstream post-fix regression additions therefore apply unchanged to the merged source. The HTTP prefix commits included in those candidates remain included; this is not a fix-only cherry-pick.

The lock update changes the interpreter reference and adds fourteen capability-related registry packages; existing unrelated registry versions remain pinned. Capability packages include cap-std/cap-fs-ext/cap-primitives 3.4.6 and same-file 1.0.6. The CLI itself needs no new source commit. Bootstrap still verifies source commits/trees and lock hash, rejects tracked/index drift and local Cargo config, and builds with `--locked`. No behavioral upstream source patch was added.

## Engineering Delta and Provenance

Before editing, the reviewed ETAS-010 tracked delta was captured with `git diff --binary 8ecdeb2 -- patches scripts tests`. Its SHA-256 is `d313210b13c93162b529a40ced970ef6a5243c2de66c3c1611a44283540a1949`, exactly matching TL's record. The pre-migration snapshot also contains all untracked ETAS-010/011 fixtures and historical reproduction wrappers.

Local provenance directory: `/tmp/nomo-etas011-provenance.JJIcNr`. It retains `etas010-reviewed.patch` and `pre-migration-code.tar.gz`; archive SHA-256 `2d9229589ea8ec82346d7863cc645383455fb7374817af3f9d740e355a0d870e`. Historical TL/candidate reports are retained, not rewritten as acceptance of the new graph. No Git commit, reset, or remote publication was performed.

The new delta consists of:

- Normal `patches/etas-003/Cargo.lock` and bootstrap source/tree/lock identities.
- Updated source identities in verification scripts 004–008 and 010; the 010 source fixture is unchanged (SHA-256 `3d32fc1ed83036771c69dd3607288c85bc7013f5cc631596a92e296740e39bb5`).
- ETAS-004 File probe diagnostics: missing path remains `InvalidRequest`; OS permission failures now return `AuthorityDenied`; generic capability-operation messages replace old path-based messages. OS-denial details and unchanged-target/no-temp assertions remain enforced.
- New `scripts/etas-011-merged-verify.sh`: merged identity check, full Host suite on a seeded integration lock, reuse of the eight-case File probe, and normal CLI resume checks.
- New `tests/fixtures/etas011/checkpoint_probe.py`: five current-authority/workspace tests using fixture-owned directories. Existing candidate-only script and File probe are unchanged.

## Verification

Canonical Ubuntu 26.04 Linux aarch64, Rust/Cargo 1.93.1, UID 10001, read-only root/workspace, dropped capabilities and no-new-privileges. Dependency/bootstrap acquisition used the explicit networked service. Runtime matrices used network-disabled `dev`. Real Qwen used the existing internal-only Agent plus separately networked gateway, not general Agent network access.

| Matrix | Result |
|---|---|
| Normal-cache bootstrap | 27 CLI unit + 112 integration tests pass; 4 upstream live tests ignored; release build succeeds |
| Empty-cache bootstrap | Same 27 + 112 passes and 4 ignored; exact installed binary hash match |
| Bootstrap identity | All 4 staged/unstaged drift checks pass; test markers restored |
| ETAS-001 | Temporary package update/lock/prepare/check/check-all/Phase 1/run/effects pass; zero dependencies, unchanged Nomo lock |
| ETAS-002 | 21 cases pass |
| ETAS-003 | 9 deterministic cases pass; 500 ms model timeout observed at 520 ms |
| ETAS-004 | CLI surface and all 8 Host cases pass with the new diagnostics; invalid record construction remains rejected |
| ETAS-005 | CLI checks and 12 Host cases pass; 50 ms deadline observed at 51 ms; bounds and child/descendant cleanup remain enforced |
| ETAS-006 | 15 scripted cases + 9 Host probes pass; included interpreter filters execute 9 passing tests |
| ETAS-007 | 13 CLI/artifact checks + 8 interpreter tests pass; schema v18 and the three application-owned persistence/workspace boundaries remain |
| ETAS-008 | 10 passing case labels; bounded process-cancel and short-y observations retained; 100 ms input budget observed at 125 ms |
| ETAS-010 on new graph | Six source/restart case labels pass; Host filters execute 11 command, 4 Console, 17 filesystem tests; full interpreter suite 290 passes |
| ETAS-011 merged | Full Host suite 149 passes, 2 live tests ignored; thirteen upstream path-identity additions included; reused File probe 8 passes; new CLI checkpoint matrix 5 passes |
| Model software bug regressions | ETAS-0001 six-second response within eight-second deadline passes; ETAS-0002 typed thinking=false wire assertion passes |
| Fixed-mode reproduction entry points | ETAS-0003/0005/0006/0007 `--verify-fixed` all pass |
| Gateway / real Qwen | 3 unit tests pass; actual Qwen call passes with fingerprint `fnv1a64:62788df85496e69c`, Agent upstream key absent |
| Syntax / formatting / whitespace | Shell syntax, Rust formatting and `git diff --check` pass |

Counts describe their individual suites; shared tests, repeated fixed-mode wrappers and overlapping interpreter filters are not independent additional coverage. Ignored live tests are not counted as passes. The separate real Qwen check actually executed.

The consolidated nine-suite plus model/wrapper invocation exited 0. Reproduce with normal bootstrap, `scripts/etas-003-bootstrap-identity-verify.sh`, suites `002 003 004 005 006 007 008 010 011-merged`, gateway unittest discovery, both model reproduction scripts, four fixed-mode wrappers, and `scripts/etas-003-live-verify.sh`. Package gates use a temporary copy to avoid changing the workspace. Isolated auxiliary Rust workspaces seed the integration lock and may prune it; normal bootstrap uses the exact locked graph.

Container logs remain under `/home/nomo/.cargo/nomo-etas011-merged.wfZ9EL/`: `bootstrap.log`, `identity.log`, `suite-*.log`, `gateway.log`, `bug-*.log`. Host provenance retains `clean-bootstrap.log`, `live-qwen.log` and `package.log`. The dedicated initially empty `nomo-etas011-clean-jjicnr` volume was removed only after its identity and absence of container users were checked; it contained disposable build caches, not project data. Normal and candidate caches and provenance remain available.

## Checkpoint Clarification and Acceptance Limits

The new probe initially assumed ordinary checkpoint files contain serialized workspace roots. Its fixture precondition correctly failed; inspection showed ordinary `CheckpointHostState` contains only trace and budget, not invocation authority. The test was corrected to verify the actual contract, rather than injecting an unrepresentative root field.

Five passing checks establish: ordinary artifact omits invocation roots; normal resume works; missing current region root is rejected; a file at the configured directory path is rejected; restoring the valid directory permits resume again. Negative cases assert exit 2, no stdout and the exact `invalid runtime filesystem workspace root` diagnostic. The checkpoint artifact remains unchanged throughout.

This CLI test exercises current profile/region reconstruction, **not** the separate `workspace_root_from_json` codec path. Static inspection locates that codec under serialized model-request authority (`model_request_from_json` → `authority_context_from_json` → sandbox roots); the complete interpreter suite is also rerun. It is inaccurate to claim every ordinary checkpoint decodes stored workspace handles. Cross-process durable identity, authority renewal and Nomo workspace/session binding remain application responsibilities.

Original ETAS-0004 evidence remains a static call-chain software bug; no end-to-end reproducer required. Only fixed-code, fixture-owned bounded tests are executed. Descriptor-relative read/write/list/stat/delete, snapshots/rollback and Unix command cwd map to the accepted fix. Non-Unix cwd returns unavailable. This is not a claim about every possible concurrent filesystem mutation, arbitrary daemon containment, crash durability, or restored authority.

No application persistence/UI implementation or workaround was added. TL decides whether the ETAS-0004-specific technical blocker may be removed. QA appointment, independent validation, ARCH-001 and M1 exit gates remain.

## SLOC and Handoff

| Category | Before this migration | Delta | After | Before / after raw lines |
|---|---:|---:|---:|---|
| Product | 5 | 0 | 5 | 6 / 6 |
| Tests/fixtures | 2106 | +60 | 2166 | 2350 / 2422 |
| Examples/reproductions | 572 | 0 | 572 | 670 / 670 |
| Engineering scripts | 1554 | +21 | 1575 | 1780 / 1803 |

Same provisional physical-line convention as ETAS-010: `.es`, `.rs`, `.py`, `.sh`; omit blanks and comment-only `#`/`//` lines, include pre-existing untracked examples. The integration lock grows from 2086 to 2227 raw lines and from 216 to 230 package records; data-only lock/config excluded. No vendored dependency source or generated product code was added. Product remains 5 SLOC under the 10,000 limit.

- [x] ENG-AGENT reconciles candidate and merged sources and preserves reviewed provenance.
- [x] ENG-AGENT completes normal dependency migration, cached/empty-cache builds, affected regressions, model checks and SLOC handoff.
- [x] TL independently reviews the migration, checkpoint clarification and ETAS-0004 disposition on 2026-09-08; [accepted](ETAS-011_TL_REVIEW.md). ETAS-0004 Verified, not Closed; QA and parent gates retained.
- [ ] QA-REL independently validates; PM synchronizes and closes/requeues the work item.

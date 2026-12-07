# ETAS-0004: Concurrent Path Replacement Can Invalidate a Checked Workspace Path

- Status: Verified — normal merged fix independently TL-accepted under ETAS-011; QA validation and formal closure pending
- Type: CORE-HOST
- Severity: S1
- Nomo technical owner: ENG-AGENT / TL
- ETAS-LIAISON: submission and merge-reference handoff complete; follow up on new upstream responses or Nomo regression findings
- Date found: 2026-09-04
- Affected milestone / Nomo work item: M1 / ETAS-004; former technical blocker of M2 / TOOL-001 and TOOL-002, removed by ETAS-011 TL acceptance; QA/ARCH/M1 gates remain
- Suspected upstream repository: `etas-project/etas-core`
- Upstream issue: [`etas-project/etas-core#8`](https://github.com/etas-project/etas-core/issues/8)

## Summary and Impact

In the affected implementation, `WorkspaceRoot::resolve_existing` and `resolve_for_create` canonicalize and check a candidate, but the returned `WorkspacePath` stores the original relative path and `WorkspacePath::absolute` reconstructs it later. File operations then resolve that pathname again. A concurrent symlink or parent-directory replacement can therefore redirect the operation. The merged retained-capability implementation has now been independently TL-verified; this specific technical blocker is removed, not the separate QA/architecture/milestone gates.

## Ownership and Routing

- Runtime / Host Service implementation owner: ENG-AGENT / TL
- ETAS-LIAISON engagement: TL-accepted static report submitted; follow up on upstream response, implementation, or fix availability
- Handoff or attribution note: the path capability, canonicalization, sandbox, and local filesystem execution live in `etas-core`; route the report there.

## Reproduction Environment

| Item | Value |
|---|---|
| `etas.toml` | Not required for the initial Host-layer investigation |
| `etas.lock` | ETAS-003 integrated CLI lock SHA-256 `f2c001fcd3227fcedc9f6c32c83ee3c512d4fedf695f011b4f89dbfbb300d550` |
| Etas CLI / version | `etas 0.1.0`; the software bug is in the Host substrate |
| Relevant upstream revision | Original base `a1636207a8c5c2aadbebf11543871ab058d86e00`; prior reviewed main `64997eedc8436e9a9124b41e2e0de4723dafa056`; current main inspected 2026-09-08: `5406b4b8af37a5000448fb5140879e953ea91a91`, tree `7396fcb8bc1344113be39b03caadca5356abe4f4` |
| Rust version | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |
| OS / architecture | Ubuntu 26.04 LTS, Linux `aarch64`, canonical network-disabled container |
| Runtime profile | ETAS-004 `readwrite`; fingerprint `fnv1a64:bfd7c820a05a96e6` |

The specific etas-core revision is necessary because the finding concerns the concrete path-resolution and local-filesystem implementation.

## Static and Mock Validation

- Static evidence: the recorded `resolve_existing` / `resolve_for_create` → `WorkspacePath::absolute` → file-operation call chain
- Optional regression: a mock-only filesystem or injected resolver that changes an object identity between check and use while keeping all activity inside test-owned temporary state
- End-to-end reproducer: not required

The completed desk review is sufficient to classify and report the software bug. A mock-only regression may make the check/use mismatch easier to demonstrate, but ETAS-004 closure and upstream handoff do not wait for it.

This is a static call-chain software bug; no end-to-end reproducer is required.

## Expected Result

Once a workspace path is checked, the file operation remains bound to that same object or directory even if a pathname component is concurrently replaced.

## Actual Result

Static inspection shows that canonicalization is used only for the check. `WorkspacePath` retains `root` plus the pre-canonicalized `relative` path, and `absolute()` later returns `root.canonical_root.join(relative)`. `FilesystemSandbox` calls ordinary path-based metadata/read/create/rename/delete operations after this check. No directory handle, `openat2`-style beneath constraint, no-follow component walk, or equivalent binding keeps the eventual I/O attached to the same checked object.

The committed ETAS-004 matrix covers static symlink cases but does not change a checked symlink or parent during the check/use window. The software bug classification rests on the implementation call chain rather than an end-to-end reproducer.

## Specification Basis and Attribution

Nomo requires a checked workspace path to retain the same meaning through the corresponding file operation. This is an implementation software bug in the `etas-core` Host sandbox, not a language-design proposal.

## Workaround

- Approach: none accepted; do not rely on the File Host path for product integration while the path-consistency software bug is unresolved
- Risk / SLOC cost: a project-side path layer would duplicate Host behavior and is not approved
- Owner: ENG-AGENT / TL
- Removal trigger / criteria: an approved upstream fix binds check to use and passes static-symlink plus mock replacement regressions, or TL documents an implementation invariant that already guarantees object identity
- Related ADR: none

## Upstream and Fix

- Duplicate search: repeated 2026-09-08; no matching open or closed Issue in `etas-core`. PR #7 is merged at `5406b4b8af37a5000448fb5140879e953ea91a91`; direct inspection of `sandbox/workspace.rs`, `sandbox/filesystem.rs`, and `filesystem/local.rs` confirms the same check/use separation
- Upstream Issue draft: [`ETAS-0004_UPSTREAM_ISSUE.md`](ETAS-0004_UPSTREAM_ISSUE.md)
- Upstream issue: [`etas-project/etas-core#8`](https://github.com/etas-project/etas-core/issues/8), submitted 2026-09-08; remote title, body, and OPEN state verified after creation
- Submission authorization: user explicitly confirmed public disclosure of this report's static call-chain analysis and Nomo S1/P0 impact to `etas-project/etas-core` on 2026-09-08; prior automatic approval block resolved
- Upstream response / status: PM verified core Issue #8 CLOSED and both fix PRs MERGED on 2026-09-08. Core main is `9c9d3a1`; interpreter main is `5de9203`. Their PR heads match the assessed candidates. Earlier missing-reference and unmerged-state observations are superseded.
- Fix / release reference: core [PR #9](https://github.com/etas-project/etas-core/pull/9), merged `9c9d3a1`, includes implementation `11d350d` for retained directory capabilities across workspace I/O, rollback, and command cwd; interpreter [PR #3](https://github.com/etas-project/etas-interpreter/pull/3), merged `5de9203`, includes `22fb407` for root validation during checkpoint decoding. This confirms main-branch merges, not a tagged release.
- Specific revision used for candidate verification: PO-supplied core `3d727dd0c9e781c3607fb72029c3edf3c68f3331` and interpreter `8f955f41504c450e5623ea5ae28e3d736be6acd6`. Their additional HTTP commits are explicitly included, not attributed to this software bug.

## Regression and Closure Evidence

- Nomo regression test: `scripts/etas-011-verify.sh`, `tests/fixtures/etas011/host_probe/`, and the candidate's fixture-owned deterministic post-fix tests; original evidence remains static-only
- Result before fix: static call-chain finding
- Result after candidate fix: [ETAS-011 candidate assessment](ETAS-011_PATH_IDENTITY_CANDIDATE.md) passes 149 Host + 290 interpreter + 29 Nomo probe cases; 2 upstream live tests ignored. Static mapping addresses the accepted call chain. Normal ETAS-010 CLI/lock is preserved; merged dependency migration and affected CLI/source matrices remain pending. This is not Verified/Closed disposition.
- Result after merged fix, 2026-09-08: [normal ETAS-011 migration](ETAS-011_MERGED_PATH_IDENTITY_MIGRATION.md) is engineering-complete at core `9c9d3a1` / interpreter `5de9203`. Cached/empty-cache CLI builds match, affected matrices and real Qwen pass, full Host/interpreter suites pass, and File/current-root resume tests pass. The preceding candidate-only pending statement is historical. TL/QA acceptance remains required; status is still Fix Available, not Verified/Closed.
- Independent TL verification, 2026-09-08: [ETAS-011 review](ETAS-011_TL_REVIEW.md) accepts matching candidate/merged trees, normal bootstrap, reviewed empty-cache evidence, full Host/interpreter and affected source/model/terminal/session regressions. ETAS-0004 is Verified and its specific technical blocker is removed. Operation-bound capability identity is not a claim of durable cross-process root identity or command/state isolation.
- QA verification: pending QA-REL appointment and independent validation on the TL-accepted ETAS-011 baseline
- Workaround removed: not applicable
- Closure approval: upstream Issue #8 is closed; Nomo merged baseline is TL-accepted; independent QA and formal local closure remain pending under ETAS-011

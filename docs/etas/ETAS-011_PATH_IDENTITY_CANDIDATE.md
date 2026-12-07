# ETAS-011 — Path-Identity Candidate Assessment

- Owner: ENG-AGENT; independent review: TL; validation: QA-REL
- Date: 2026-09-08
- Status: Candidate assessment delivered; merged targets confirmed by PM; normal migration Ready
- Software bug: [ETAS-0004](ETAS-0004_WORKSPACE_PATH_SYMLINK_RACE.md)
- Preserved baseline: [ETAS-010 engineering handoff](ETAS-010_MERGED_HOST_FIX_MIGRATION.md)

## Reference and Merge State

PM merge update, 2026-09-08: core [PR #9](https://github.com/etas-project/etas-core/pull/9) is MERGED at `9c9d3a17b007745c81e03bb49c977c9f65454b6f`; interpreter [PR #3](https://github.com/etas-project/etas-interpreter/pull/3) is MERGED at `5de9203109c75746f53e8e6bd8083fbd932f73bc`. Core Issue #8 is CLOSED. Their recorded PR heads are the exact tested candidates below. This resolves the reference and merge gates; ENG-AGENT can start the normal migration without another Liaison confirmation. The earlier branch comparison below is historical candidate evidence, not the current merge state.

Use these merge commits as the next core/interpreter targets and resolve them with the TL-approved ETAS-010 CLI/bootstrap/lock setup. Compare the merged content with the assessed candidate, verify changed File Host error mapping and checkpoint-root reacquisition, and retain coverage for the included HTTP changes and affected model/terminal/session paths. The isolated candidate results do not yet validate this normal merged dependency graph.

The PO supplied two updated branches. A read-only GitHub comparison confirmed four new commits:

| Repository | Path-identity implementation | Tested branch tip | Main at verification |
|---|---|---|---|
| core | [`11d350d`](https://github.com/etas-project/etas-core/commit/11d350dd42864d37375df0e163a18564534291f5) | [`3d727dd`](https://github.com/etas-project/etas-core/commit/3d727dd0c9e781c3607fb72029c3edf3c68f3331) | `5406b4b8af37a5000448fb5140879e953ea91a91` |
| interpreter | [`22fb407`](https://github.com/etas-project/etas-interpreter/commit/22fb4079855653cc0fb8431c923835004fe1d0fe) | [`8f955f4`](https://github.com/etas-project/etas-interpreter/commit/8f955f41504c450e5623ea5ae28e3d736be6acd6) | `673383b6dfa32704d1ccd1f5051e5344aec99c86` |

Both comparisons report `diverged`, ahead 2 / behind 1. These new commits are not contained in the inspected main branches. Earlier merged PRs do not establish that subsequently pushed commits on the same branch are merged. The earlier ENG readiness statement that there was no published fix was incorrect and is superseded by this commit-level check.

The second commit in each repository concerns bounded HTTP prefix decoding, not ETAS-0004. The assessment tests the exact PO-supplied tips, including those changes; it does not claim a fix-only cherry-pick result. Issue submission and upstream tracking remain Liaison's responsibility. No upstream write was performed.

## Static Mapping to the Accepted Finding

The original evidence remains a static call-chain software bug; no end-to-end reproducer required. Only fixed-code tests with fixture-owned temporary state were executed.

| Affected path | Candidate implementation | Evidence / limit |
|---|---|---|
| Workspace authority | `sandbox/workspace.rs`: `WorkspaceRoot` retains a `cap_std::fs::Dir` and same-file identity; equality compares retained identity | Root pathname replacement does not redirect an already acquired authority handle; the new root identity is denied by the old policy |
| Read / list / stat | `sandbox/filesystem.rs`: descriptor-relative open, directory entries and metadata | Read uses the opened file; list uses the opened directory; stat returns already acquired metadata. The stat hook runs after metadata, not inside the OS lookup |
| Atomic write / delete | Retained parent directory, relative create/rename/unlink | Parent replacement regressions pass; delete unlinks the directory entry instead of following a replaced leaf symlink |
| Directory creation | Component-wise create/open under retained directory authority | The injected replacement is rejected and the fixture's other directory stays unchanged |
| Snapshot / rollback | Descriptor-relative traversal; no-follow capture; retained parents for restoration | Capture, root/parent replacement, and nested-directory restoration regressions pass |
| Local File Host | `WorkspaceRegionRegistry::bind` supplies the configured root capability and normalized relative path | No later `WorkspacePath::absolute()` ambient reconstruction in the changed File Host path |
| Command cwd | `command/local/cwd.rs`: hold opened directory through spawn, child `fchdir` on Unix | Bounded test reads the authorized fixture data after pathname replacement; non-Unix returns an explicit unavailable error |
| Checkpoint codec | `workspace_root_from_json` calls `WorkspaceRoot::new` | Static review confirms validated reacquisition; the complete interpreter suite passes |

Engineering conclusion: the candidate addresses the accepted ambient path re-resolution call chain for the inspected operations. This is not a proof of all concurrent filesystem behavior or a release acceptance. `WorkspacePath` remains root plus relative path, not a permanently pinned leaf inode; binding happens inside the corresponding operation. Root acquisition itself defines the acquired authority. Checkpoint JSON still stores a pathname, not a durable cross-process identity, so Nomo-owned resume/workspace validation remains an ARCH-001 requirement.

## Code Delivered

- `scripts/etas-011-verify.sh`: exact commit checks; pristine upstream archives; isolated lock resolution and build directory; offline/locked verification with bounded commands; nonzero-test guard; source and probe-manifest comparisons to prevent accidentally testing the normal core checkout.
- `tests/fixtures/etas011/host_probe/`: eight File Host candidate assertions, including exact changed error codes/messages. The ETAS-004 baseline source is unchanged.
- Existing ETAS-005/006 probe sources are reused unchanged in isolated copies. Only their dependency paths are mechanically redirected to the candidate.

Compatibility changes needing TL review during formal migration:

1. Missing paths remain `InvalidRequest`, but the message becomes `workspace capability operation failed`.
2. OS permission failures in read/atomic write now return `AuthorityDenied`, previously `ProviderUnavailable`; static symlink denial messages also change. Candidate tests assert exact new results without weakening the baseline tests.
3. Decoding a checkpoint now reacquires workspace directory capabilities and can fail when the recorded directory no longer exists. The codec change alone does not establish durable workspace identity.
4. Descriptor-bound command cwd is implemented for Unix; no non-Unix success claim is made.

## Execution Evidence

Canonical environment: Ubuntu 26.04, Linux aarch64, Rust 1.93.1, UID 10001, read-only root, dropped capabilities, no-new-privileges, read-only workspace mount. Dependency acquisition used the existing networked service; test execution used `dev` with `network_mode: none`. No live model credentials were used.

| Suite | Final result |
|---|---|
| Complete `etas_host` suite | 149 passed, 0 failed; 2 live omlx tests ignored upstream |
| Complete `etas_interpreter` suite | 290 passed, 0 failed; includes checkpoint, authority, occurrence/replay and new HTTP prefix tests |
| Existing ETAS-005 command probe on candidate | 12 passed; bounds, denial before spawn, timeout, child/descendant cancellation |
| Existing ETAS-006 authority/policy/trace probe on candidate | 9 passed |
| New ETAS-011 File Host candidate probe | 8 passed: read, write, missing path, permissions, lexical/absolute boundaries, static symlink boundaries, atomic failure, deny-all |
| Original ETAS-004 script on preserved normal CLI/core | CLI surface checks plus all 8 Host cases passed |
| Shell syntax, Rust formatting, whitespace checks | Passed |

Candidate total: 468 passing tests/probe cases, 2 upstream live tests ignored. The unchanged baseline's 8 Host cases and CLI checks are additional, not counted as candidate coverage. Thirteen Host tests were added by the path-identity commit: 7 filesystem, 4 snapshot, 1 command cwd and 1 root identity test; all passed. These are bounded post-fix tests, not an original-code end-to-end reproducer.

Final consolidated verification exited 0. During script development an earlier invocation was affected by editing the running shell script and exited 127 after the two upstream suites passed; it is not counted as a completed verification. The final frozen script was rerun successfully with all three probes and source/manifest guards.

Re-run the retained assessment in the canonical dev service:

```sh
docker compose run --rm --no-deps --tty=false --volume "$PWD:/workspace:ro" dev \
  bash scripts/etas-011-verify.sh verify /home/nomo/.cargo/nomo-etas011.4IdH9n
```

For a fresh assessment, inside the networked dependency service create a directory with `mktemp -d "$CARGO_HOME/nomo-etas011.XXXXXX"`; clone core branch `fix/command-supervision` and interpreter branch `fix/host-boundary-occurrence` into `core` and `interpreter`; detach them at the full tested tip commits above. Run `bash scripts/etas-011-verify.sh prepare CANDIDATE_DIRECTORY`, then `verify CANDIDATE_DIRECTORY` in the network-disabled dev service. `prepare` refuses an existing assessment directory. Preserve and compare the generated lock hashes before treating a fresh dependency resolution as equivalent evidence.

Assessment locks are isolated, not Nomo's normal dependency locks. The core lock is upstream's committed lock; interpreter/probe locks start from ETAS-010's integration lock and add the capability dependencies. Important additions: cap-std/cap-fs-ext/cap-primitives 3.4.6 and same-file 1.0.6. The core upstream suite and the Nomo-derived interpreter/probe graph use their respective lockfiles, not one claimed unified release graph.

| Assessment lock | SHA-256 |
|---|---|
| core | `339c19cb2e864793de51ece254f0d631ce277d30e9f23e94132be71e86144207` |
| interpreter | `4dd525674d308837b492791589c4b10774a014e1c78667e8b3de36022d65f308` |
| probe005 | `ad9b7acf0b2b1bdf5b786c88111682f1749a6cd85bb3488ac3ee0674dcdc2d6a` |
| probe006 | `268602844685f7c7395df4be28c3f50add60c4b174f6e88b7b94eb2dc51acee5` |
| probe011 | `eb30744be278bef8d4efa0bcdfeb845a7d3a3e89c8496a1f22e60cc79af45132` |

Full logs and generated locks remain in the isolated container cache directory `nomo-etas011.4IdH9n/assessment/`: `verification.log`, `core-test.log`, `interpreter-test.log`, `probe005-test.log`, `probe006-test.log`, `probe011-test.log`, and `baseline-file.log`. They contain fixture data, not credentials. These are disposable local assessment artifacts, not vendored product dependencies.

## Preserved Baseline and SLOC

Normal core remains clean at `5406b4b8af37a5000448fb5140879e953ea91a91`. The following hashes match the ETAS-010 handoff:

- Installed CLI: `b96945bbd663a36960b7b42109a32220aa450622674534c363c63d396cf73c81`.
- `patches/etas-003/Cargo.lock`: `85f6b91c18e5ac5a880f1d75e622eabf75378e459a3b84b00ac4b9ff3e0bed03`.
- Nomo `etas.lock`: `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b`.

No ETAS-010 tracked delta or untracked fixture was changed by this assignment. No commit or upstream publication was made.

| Category | Before SLOC | Delta | After SLOC | Before / after raw lines |
|---|---:|---:|---:|---|
| Product | 5 | 0 | 5 | 6 / 6 |
| Tests/fixtures | 2023 | +83 | 2106 | 2256 / 2350 |
| Examples/reproductions | 572 | 0 | 572 | 670 / 670 |
| Engineering scripts | 1484 | +70 | 1554 | 1699 / 1780 |

Same provisional counting convention as ETAS-010: `.es`, `.rs`, `.py`, `.sh` physical lines, excluding blanks and comment-only `#`/`//` lines, including existing untracked examples. The fixture manifest is 11 excluded data/config lines. No product workaround or runtime code was added; the product limit remains satisfied at 5 SLOC.

## Remaining Gates

- [x] ENG-AGENT maps the supplied candidate to the accepted static finding.
- [x] ENG-AGENT delivers bounded candidate regression, affected Host probes, compatibility notes and SLOC while preserving ETAS-010.
- [x] PM verified both merged targets and core Issue #8 closure on 2026-09-08, moved ETAS-0004 to Fix Available, and released ETAS-011 normal migration to Ready.
- [x] ENG-AGENT adopts the merged targets through normal CLI/bootstrap/lock setup and reruns affected matrices. Completed 2026-09-08 in [merged migration evidence](ETAS-011_MERGED_PATH_IDENTITY_MIGRATION.md), including cached/empty-cache builds and real Qwen. Historical candidate counts above remain candidate-only evidence.
- [x] TL independently accepts the normal merged result on 2026-09-08 in [ETAS-011 TL review](ETAS-011_TL_REVIEW.md); ETAS-0004-specific technical blocker removed. Candidate evidence alone was not used as acceptance; QA/ARCH/M1 remain open.
- [ ] QA-REL independently validates after appointment; PM closes or requeues the task and software bug.

Do not mark all of ETAS-011 done or a software bug Closed based on this candidate assessment. The separately reviewed normal merged migration now establishes ETAS-0004 Verified status; TOOL-001/002 remain gated by QA/ARCH/M1. Ordinary checkpoint host state stores trace/budget, not invocation workspace roots; current CLI region reconstruction and serialized model-request authority decoding are distinct paths.

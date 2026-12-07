# ETAS-004 File Host Service Boundary Evidence

- Work item: ETAS-004
- Status: Closed — engineering evidence and TL desk review accepted; downstream File Host blockers remain separately tracked
- Owner: Agent Engineer (ENG-AGENT)
- Evidence date: 2026-09-04
- Canonical environment: Ubuntu 26.04 LTS, `linux/arm64`, UID/GID `10001:10001`, no capabilities, read-only container root, network disabled

## 1. Outcome

The locked Etas File Host Service substrate passes the required read, write, missing-path, permission-denial, path-escape, symbolic-link, atomic-failure, and deny-all authority cases. The matrix runs against the exact etas-core integration already locked by ETAS-003: base `a1636207a8c5c2aadbebf11543871ab058d86e00` plus reviewed diff SHA-256 `f6645ad702a04f11d571ab18fa5d81b34093fedd858d788f5eb5bcd93ad089a2`. Its index must be clean before the probe runs.

The language/CLI surface is not yet usable end to end. `std.fs` declares checked filesystem flows, the CLI configures a single canonical workspace root and read/write policy, and Phase 1 correctly identifies the `FileIO` host requirement. However, `WorkspacePath<R>` is registered as a support type with no representation and `std.fs` exposes no constructor or path factory. The interpreter can decode a string or a record containing `path`/`value`, but the checker rejects such a record as a `WorkspacePath<R>`. A normal Etas CLI entry receives `Array<string>` and has no other path-value injection mechanism. The committed minimal reproduction exits 1 before execution.

This is a suspected upstream `LANG-GAP` / `CORE-HOST` reachability defect and blocks Nomo `TOOL-001` from using the standard File Host Service through Etas source. The lower-level sandbox result remains useful feasibility evidence but is not represented as CLI end-to-end success. No workaround or downstream patch was added; TL owns defect classification and ETAS-LIAISON owns any upstream submission.

## 2. Reproduction

Run the complete matrix in the canonical, network-disabled container:

```bash
docker compose run --rm --no-deps --tty=false dev \
  /workspace/scripts/etas-004-verify.sh
```

The script verifies the locked source identity, checks the positive standard-library surface, records the runtime-profile fingerprint, executes the constructor-gap reproduction, copies the standalone Rust probe to an ephemeral executable Cargo-volume directory, builds it offline, runs it against the locked `etas_host`, and removes all temporary state.

## 3. Expected and Actual Matrix

| Case | Expected boundary | Actual result | Process/API result |
|---|---|---|---|
| CLI filesystem surface | Generic `std.fs` read/write/replace wrappers check | Checked one file | `etas check` exit 0 |
| Phase 1 readiness | File flows require a runtime host | `RuntimeRequiredInPhase1` for `FileIO` | `etas check --phase1` exit 1 |
| Runtime profile | One canonical read/write root; local-static policy; no command/network authority | `ReadWrite`, root `/tmp/nomo-etas004/workspace`, empty command/network allowlists | `etas run --print-runtime-profile` exit 0; fingerprint `fnv1a64:bfd7c820a05a96e6` |
| CLI path construction | A source-level constructor/factory should make the first checked `WorkspacePath<R>` | Record `{path: string}` is not assignable to `WorkspacePath<FixtureRoot>` | `etas check` exit 1; expected gap reproduced |
| Read | In-root file bytes returned unchanged | `ETAS004_READ_OK` matched | Host probe exit 0; API `Ok` |
| Write | In-root target atomically created | `ETAS004_WRITE_OK` written and reread | Host probe exit 0; API `Ok` |
| Missing path | Fail without reading outside the root | `InvalidRequest`, `workspace path does not exist` | Host probe exit 0; expected API error |
| Permission denial | Preserve the OS refusal as a typed host failure | `ProviderUnavailable`, `failed to read workspace file`, detail contains `Permission denied` | Host probe exit 0; expected API error |
| Path escape | Reject parent traversal and absolute input before IO | Both returned `AuthorityDenied`; traversal/absolute diagnostics were distinct | Host probe exit 0; two expected API errors |
| Symbolic link | Reject reads and parent-directory writes resolving outside root | Outside file read denied; outside `pwned.txt` was not created | Host probe exit 0; two expected `AuthorityDenied` errors |
| Atomic failure | Failed replacement preserves old target and cleans temporary file | Target remained byte-identical `BEFORE`; no `.etas-tmp-*` remained | Host probe exit 0; expected `ProviderUnavailable` error |
| Deny-all authority | Valid in-root access still needs explicit root authority | `AuthorityDenied`, `filesystem read is not allowed` | Host probe exit 0; expected API error |

The host probe reports 8 named cases. Path escape and symbolic-link cases each contain two negative subcases. All passed under the non-root canonical container.

## 4. Authority and Failure Boundaries

- `WorkspaceRoot::new` canonicalizes an existing directory. Read operations call `resolve_existing`; write and atomic-replace operations call `resolve_for_create` and canonicalize the parent.
- Parent traversal and absolute paths are rejected during lexical normalization. Existing targets and write parents are canonicalized and checked against the configured root, so symlinks resolving outside the root fail closed.
- `readonly`, `readwrite`, and `destructive` are the CLI filesystem modes. This spike uses `readwrite`; it grants read/list/stat/write/atomic-replace but not delete. Command and program-network allowlists remain empty.
- Filesystem policy is independent of the container boundary. The matrix proves both layers: Etas deny-all rejects an otherwise valid path, while the container runs without root, capabilities, external network, or writable host paths outside the project bind/Cargo volume/tmpfs contract.
- Atomic replacement writes a same-directory `create_new` temporary file, calls `sync_all`, and renames it. The injected unwritable-directory failure occurs before replacement; the old target survives and cleanup leaves no temporary file.
- The current implementation does not fsync the parent directory after rename. ETAS-004 proves failure atomicity, not crash/power-loss durability; durable session semantics remain assigned to ETAS-007/SESSION-001 and require separate review.
- Host error details can contain canonical paths and raw OS error text. The committed evidence records only stable error classes/messages and does not persist the ephemeral absolute probe directory.

## 5. Suspected Etas Issue Handoff

Minimal reproduction: `tests/fixtures/etas004/constructor_gap.es` imports the standard `Region` and `WorkspacePath`, declares a marker region, and attempts the record shape already accepted by the interpreter decoder. The checker returns:

```text
error[type::Mismatch]: type does not match the expected type:
`{path: string}` is not assignable to `WorkspacePath<FixtureRoot>`
```

Source inspection shows:

1. `etas_std::modules::fs` registers `WorkspacePath` with `TypeDeclKind::Support` and no representation.
2. It registers `read_bytes`, `write_bytes`, `list`, `stat`, and `atomic_replace`, but no constructor/factory.
3. The interpreter's `path_string_argument` would accept a string support value or a record field named `value`/`path` if a checked value could reach it.
4. The CLI entry supplies only string program arguments and no `WorkspacePath<R>` host injection.

Project impact: `TOOL-001` cannot reliably integrate the standard File Host Service without an upstream constructor/injection path or a separately reviewed downstream change. The repro and this evidence are ready for ETAS-LIAISON; no upstream Issue number or severity is claimed until TL classifies it and Liaison performs duplicate search/minimization.

## 6. Artifacts, Identity, and Size

| Artifact | Identity / size |
|---|---|
| Original code/test-only commit | `e7f63003089cda6828002fc1c5fe8dc5b55517d0` |
| Merged-baseline migration commit | `139ccc0aa5d798af39beef4966d50b6f954eea39` |
| Current locked etas-core identity | Revision `64997eedc8436e9a9124b41e2e0de4723dafa056`; tree `7063d934e85499c9b74a90d4876ccdec0f31d097` |
| `scripts/etas-004-verify.sh` | SHA-256 `2c6e907753d58688980b9a227198a4abbbda327f4410fda46f5446ec74457c34`; 84 lines |
| `tests/fixtures/etas004/file_project/etas.toml` | SHA-256 `f4b811b6df1224a97037df610162e55565a5b9651612b2be318a6d18c2519386`; 49 lines |
| `tests/fixtures/etas004/file_project/src/app/main.es` | SHA-256 `79468b476b5c1303c8eeccc27bfd3345e03c685856e18fb324cf1bf4822f547f`; 23 lines |
| `tests/fixtures/etas004/constructor_gap.es` | SHA-256 `562b2882f40c135228c972742015ae9780b0b62fe95c1c0e8b86ea63eb3e17a1`; 12 lines |
| `tests/fixtures/etas004/host_probe/Cargo.toml` | SHA-256 `41fd15910756a73afc2d0336b2e5a0de1c1a18639be96151889defa86564b59a`; 10 lines |
| `tests/fixtures/etas004/host_probe/src/main.rs` | SHA-256 `f7f77549f0bba17c1cdb51aacb90bb96eabb50b76b6855c9d5adc1f416534cd4`; 196 lines |

The ETAS-004 handoff adds 374 physical lines, all test fixture or engineering automation. Nomo core product SLOC is unchanged. The commit is local only and was not pushed because the PM/PO-tracked license and remote-branch decisions remain unresolved.

## 7. Owner Checklist

- [x] Read and write success are reproduced under the configured workspace root.
- [x] Missing path, OS permission denial, relative/absolute path escape, and symbolic-link escape fail closed with recorded typed errors.
- [x] Atomic failure preserves the destination and removes temporary state.
- [x] Runtime profile, root, policy, command/network authority, exit codes, diagnostics, identities, and artifact size are recorded.
- [x] The CLI reachability gap is minimized and handed to TL/ETAS-LIAISON without an unapproved workaround.
- [x] TL reviews the evidence and software bug classification; ETAS-0003 and ETAS-0004 are tracked separately as downstream File Host blockers.
- [x] TL completes the ETAS-0004 desk review from the recorded call chain; no end-to-end or mock-only reproducer is required for validation-spike closure.
- [x] PM synchronizes the reviewed result and closes ETAS-004.

## 8. Technical Lead Review and Disposition

TL independently reviewed commit `e7f63003089cda6828002fc1c5fe8dc5b55517d0` and reran the canonical verification on 2026-09-04. Script syntax and all six recorded artifact hashes matched. The CLI surface and Phase 1 requirement behaved as recorded, the constructor probe reproduced exit `1`, and all eight Host-substrate cases passed under the restricted non-root container.

The `WorkspacePath<R>` reachability software bug is confirmed as [ETAS-0003](ETAS-0003_WORKSPACE_PATH_REACHABILITY.md). P0 requires repository reads and workspace modifications, no accepted workaround exists, and normal checked Etas source cannot construct or receive the support value required by `std.fs`. The initial upstream route is `etas-core`, which owns the standard support type and API contract, with `etas-interpreter` and `etas` linked for the existing decoder and CLI entry boundary. ETAS-LIAISON must minimize it under `examples/repros/ETAS-0003/`, search for duplicates, and submit it through the normal public upstream process.

The lower-level matrix is not sufficient to approve the File Host integration path. Source inspection identified [ETAS-0004](ETAS-0004_WORKSPACE_PATH_SYMLINK_RACE.md), a path-consistency software bug: `resolve_existing` and `resolve_for_create` check a canonicalized candidate but return the original relative path, and subsequent filesystem operations resolve that pathname again. A symlink or parent replacement between check and use can therefore change the path used by I/O. The current static-symlink cases do not cover that replacement window.

ETAS-004 used a desk-review closure path. TL has now recorded the disposition from the existing implementation call chain without requesting a mock-only regression; no end-to-end reproducer is required. ETAS-LIAISON may prepare a concise upstream software bug report, while File Host integration remains blocked until an upstream change or approved design resolves ETAS-0003 and ETAS-0004.

## 9. ETAS-0004 Desk Review and Validation Acceptance

TL completed the desk review on 2026-09-05. The current merged etas-core checkout was clean at revision `64997eedc8436e9a9124b41e2e0de4723dafa056`, tree `7063d934e85499c9b74a90d4876ccdec0f31d097`. A source diff from the original ETAS-004 base to this revision showed no changes in `workspace.rs`, `sandbox/filesystem.rs`, `filesystem/local.rs`, or the `std.fs` declaration, so the recorded check/use call chain remains current after the model-fix migration.

The software bug is confirmed by that call chain: `resolve_existing` and `resolve_for_create` canonicalize a candidate only for the boundary check, return `WorkspacePath { root, relative }`, and `absolute()` later reconstructs the pathname from the original relative value. `FilesystemSandbox` then performs ordinary path-based metadata, read, create, rename, stat, or delete operations. No retained directory/object handle, beneath/no-follow resolution primitive, or equivalent invariant binds the eventual operation to the object checked earlier. Concurrent replacement can therefore change the meaning of the authorized path.

No mock-only regression is required for this validation-spike decision because it would restate the already explicit implementation sequence without proving an operating-system-level escape. A post-fix regression remains required when upstream supplies a design. The structured software bug record retains its component and severity classifications: it blocks a P0 path with no accepted workaround, while the current evidence does not demonstrate an actual workspace escape, data corruption, or secret disclosure.

TL independently reran the updated ETAS-004 script on the merged baseline. The source/CLI constructor software bug reproduced at exit `1`; the static read, write, missing path, permission denial, lexical escape, symbolic-link, atomic-failure, and deny-all Host cases passed `8/8`; and the runtime profile fingerprint remained `fnv1a64:bfd7c820a05a96e6`.

ETAS-004 is closed as a completed validation spike and has no remaining upstream closure gate. [ETAS-0003](ETAS-0003_WORKSPACE_PATH_REACHABILITY.md) and [ETAS-0004](ETAS-0004_WORKSPACE_PATH_SYMLINK_RACE.md) are tracked separately against downstream File Host integration. This does not approve that product path: `TOOL-001`, `TOOL-002`, and the corresponding release gates remain blocked until approved upstream fixes or separately authorized designs pass the relevant source-construction, static-symlink, path-consistency, atomic-failure, and authority regressions. ETAS-LIAISON may now prepare and submit the concise `etas-core` software bug report from the static evidence.

# ARCH-001-S1 — Source Storage and Execution-Ownership Evidence

- Owner: ENG-AGENT
- Date: 2026-09-08
- Status: Engineering evidence independently TL-reviewed; PM closed bounded S1 feasibility; full architecture admission refused, D-07/contracts and QA/ENV remain under ARCH-001
- Scope: [bounded spike](../agent/ARCH-001_STORAGE_SPIKE.md) for [Proposed ADR-0008](../decisions/ADR-0008-nomo-session-store-and-operation-boundaries.md); fixtures only

## Outcome

Normal Etas source can round-trip a nested, typed two-session record through SQLite, commit during a running invocation, and handle a stale CAS as `Error<MemoryConflict>`. A committed intent/outcome survives the tested process-kill windows. The final fixture run exits 0 with 17 passing assertion groups. These are **not 17 architectural acceptance gates**: the ten required cases below include partial, not-proven and failed admission conditions.

The current same-UID command/mount configuration fails the proposed state-isolation condition: an allowlisted command opens the fixture database for both read and read/write access. Lifetime execution ownership, durable source-accessible workspace identity, bounded decoding and graceful stop/drain/finalization remain unproven. Stop the affected architectural cases; do not start SESSION/UI implementation on the strength of these storage tests. No dependency rebuild, product implementation, runtime helper, upstream Issue or Git publication was performed.

## Frozen Baseline and Reproduction

This run uses the delivered [ETAS-011 normal merged baseline](ETAS-011_MERGED_PATH_IDENTITY_MIGRATION.md), without modifying its sources, lock or installed binary. TL acceptance of that migration is separate.

| Identity | Value |
|---|---|
| CLI commit / tree | `eb3d22b10f30fd1d5b4a376d896fec866efe964b` / `6ec029dff3d603eafbb42a062a5aee74734e329c` |
| Core commit / tree | `9c9d3a17b007745c81e03bb49c977c9f65454b6f` / `f0c50e90db91f1029cb88ccfc2cedee62ee7f157` |
| Interpreter commit / tree | `5de9203109c75746f53e8e6bd8083fbd932f73bc` / `ede5e670933b3bf61f4492d8db284532022aded3` |
| Frontend, unchanged integration lock | `f24b44550c655099c9773ab22ba231cfd8ee1fcc` |
| Installed CLI SHA-256 | `0dead4ce2fd435a2c711629a7197bc0da041ed7ad2ff241f2f4f9b3ef17fbaad` |
| Integration Cargo.lock SHA-256 | `3e8bfec4e09a57b52bcf4bb29f9e8c394eb91e23eadf1eb8287de9a2ff8e60d1` |
| Nomo etas.lock SHA-256 | `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b` — zero package dependencies |

Canonical environment: Ubuntu 26.04 LTS, Linux aarch64, UID/GID 10001, `nomo-dev:ubuntu-26.04-arm64`, network-disabled `dev`, read-only root and workspace, dropped capabilities, no-new-privileges, 4 GiB memory and 256 PID limits. Databases live in a newly allocated fixture directory on the `nomo-cargo-cache` volume, **not a production state mount**. The fixture sets umask 077. `ETAS_HOST_MEMORY=sqlite:<fixture-db>` is selected by the trusted harness. Profiles explicitly set `boundary_policy = "arch001"`, local-static memory allow/deny, console/command allow and `/bin/sh` allowlist; `--allow-effects` is a test shortcut, not approved product policy.

From the repository root:

```sh
docker compose run --rm --no-deps --tty=false \
  --volume "$PWD:/workspace:ro" dev \
  bash scripts/arch-001-storage-verify.sh
bash -n scripts/arch-001-storage-verify.sh
git diff --check
```

The script verifies the installed binary and integration lock hashes, runs `etas check` on the fixture (one file), then the Python orchestration with a 120-second outer watchdog. Individual subprocess calls have 10–12-second deadlines, readiness waits 8 seconds and process cleanup waits 3 seconds. No bootstrap or new dependency acquisition is required. Full ETAS-001..011 matrices are not rerun by this spike; their previous migration evidence is referenced, not counted as new results.

## Required Case Disposition

| Case | Result | Evidence and exact limitation | Smallest bounded follow-up |
|---|---|---|---|
| S1-01 | Pass | Named nested `WorkspaceRecord`, two ordered `Session` envelopes, transcript entries, operation states/results and token-unit consumed/reserved budgets survive separate normal CLI writer/reader processes. Reader asserts full value equality. Missing row returns `ABSENT`; explicit memory denial gives a policy diagnostic and leaves the row/marker unchanged. | TL rerun the frozen source/profile. Full product schema remains separate. |
| S1-02 | Pass, process-kill scope | Writer acknowledges `insert`, then waits on source `read_line`; an independent CLI reader observes intent while the writer is alive. After SIGKILL the next reader observes the same generation/value. No CLI checkpoint file is used. | No power-loss claim; require separate OS/storage durability evidence if that becomes an acceptance requirement. |
| S1-03 | Partial | Two live source readers both observe generation 1; releases are ordered deterministically, not simultaneous SQL writes. Exactly one CAS wins generation 2 and dispatches one marker; stale writer handles typed conflict expected `1`/actual `2` and dispatches nothing. Successive source updates/readback match backend versions 1, 2, 3. Busy writer refuses without effect in 0.001 s; invalid version, backend signed-64-bit exhaustion and expected-existing/absent row refuse without mutation/effect. Illegal envelope generation 0 is rejected on read. | Busy is a generic SQLite/ProviderUnavailable diagnostic, not a demonstrated typed busy handler or universal latency bound. Prove bounded contention/finalization scheduling if required. Define an Etas integer/decimal conversion route and exhaustion check for production generations; the fixture uses literals. Out-of-band envelope/backend mismatch detection is not established by public value-only `get`. |
| S1-04 | Partial | Four deterministic interruption barriers and a consumer-unobserved acknowledgement check pass; see below. Read-only recovery returns stored completion or pending state and never repeats the marker. | This is not a recovery controller: prove unknown-state gating, explicit resolution and ownership before any next effect only after S1-06/10 interfaces are available. Lost SQLite commit-response injection remains unproven. |
| S1-05 | Partial | Corrupt database, read-only database, malformed newest row, unsupported workspace/session schema and invalid generation refuse with bounded diagnostics. No marker follows tested failure. Unsupported schema validation is fixture Etas code, not automatic Memory policy. | Disk-full behavior, encoded 512 KiB/8 MiB ceilings, 8-session/1024-event/256-operation/16 KiB-field caps, terminal headroom and pre-allocation limits are not proven. TL must identify a bounded read/decode/size contract before adding hostile-size tests. Do not allocate arbitrarily large state to simulate compliance. |
| S1-06 | Not proven; stopped | Inspected public Memory/Command/runtime registrations expose no demonstrated lifetime execution lock plus stopped-owned-activity recovery contract. SQL transaction/CAS serialization is not exclusion across an external effect; declared `MemoryTransaction`/`CommandHandle` support types alone prove nothing. | TL identify a source-accessible lifetime owner/acquire/release/dead-owner-and-descendant contract. Then run two owners, loser restart and paused-owner tests. No lease, PID-only inference or shell/SQL runtime lock helper was substituted. |
| S1-07 | Not proven; stopped | File Host retains an in-process directory capability and `same_file::Handle`. No durable source-visible root identity/rebind comparison is established by the inspected File registry. Normal checkpoint/profile root reacquisition is not cross-process identity. | TL require an opaque persistent identity plus current-root comparison, documenting device/inode reuse and portability. Only then test restart/spellings/missing/moved/replaced/symlink-parent roots. No path hash or original ETAS-0004 reproducer. |
| S1-08 | Fail for current fixture isolation; remainder not proven | Directory 0700/database 0600 are observed under fixture umask. A normal allowlisted command with the same UID/mounts opens this database read-only and read/write and writes a separate success marker. It does not change database bytes. Private Unix modes do not isolate processes with this same UID. | ENV/TL must define a state mount/Host boundary inaccessible to commands, without unapproved product helpers. Then test command modification refusal, WAL/SHM/lock permissions, container removal/recreation and model/tool launch-path override refusal. Those lifecycle/artifact/override tests were not completed here. |
| S1-09 | Partial | Both consumed and reserved token fields round-trip; stored completion survives; malformed sole/newest row fails without output or older-generation fallback. A public fake credential sentinel written by normal Etas source remains in Memory JSON, so Memory itself supplies no transcript redaction. Fixture stores no approval token and performs no replay. | Prove bounded latest-supported catalog selection, unsupported/unknown-operation semantic validation, full budget reconciliation and pre-persistence redaction in later approved Etas work. One row/two entries with fixed ordering is not a catalog algorithm; absence of approval fields is not a stale-grant regression. |
| S1-10 | Not proven; bounded source review | Existing source approval/limits/line I/O and Host-owned process cancellation are useful primitives, not a demonstrated active-turn stop/drain/finalization route. Source Command registration has opaque command/handle/result types and builders plus synchronous `run`, not a proven cancel/join ownership interface. | TL establish exact-request gating, a cancellable turn boundary, budget-reserved finalization and next-turn input ownership. Reuse accepted short-`y`/default-deny/Console deadline evidence as input, not proof of graceful cancellation; do not build UI here. |

## Interruption Evidence and Harness Limits

`writer` performs: input barrier → acknowledged intent insert → input barrier → synchronous one-byte marker command → input barrier → acknowledged completed CAS → input barrier → display. Each barrier is emitted from normal Etas source after the preceding action returns. At every barrier the harness captures the separate reader's value and marker before cleanup, SIGKILLs the writer process group, then compares a fresh reader and unchanged marker:

| Kill point | Committed version | Marker before and after restart | Observed state |
|---|---:|---|---|
| Before intent dispatch | absent | absent | `ABSENT` |
| After intent acknowledgement, before effect | 1 | absent | pending |
| After effect, before outcome commit | 1 | `X` exactly once | pending |
| After outcome commit, before display | 2 | `X` exactly once | completed + saved result |

The additional lost-acknowledgement test observes SQL commit before consuming the writer's `INTENT` stdout, then kills it. Pending state remains without a marker. The source writer has already received its Host acknowledgement; this tests a consumer-unobserved acknowledgement, **not loss of the SQLite-to-Host commit response**. The first barrier is before dispatch, not an instrumented kill inside SQLite commit.

The command is synchronous, bounded and does not intentionally fork background work. No active command is being cancelled at these barriers. A later process check found no remaining ARCH-001 source/harness process; per-case child/descendant PID enumeration was not instrumented, so no general orphan-cleanup claim follows. SIGKILL/process-group cleanup and all watchdogs belong to the test harness, not Nomo runtime cancellation. Readers have no dispatch branch: no-repeat assertions prove the fixture's read-only path, not a completed application recovery engine or safe automatic resumption of an uncertain effect.

## Static Source Boundaries and Durability

All paths below are relative to the pinned upstream repositories, not invented public Etas APIs:

- Core `crates/etas_std/src/modules/memory.rs`: typed region/store/get/insert/put_versioned and opaque `version` constructor are registered. `get` exposes `Option<V>`, not `(V, version)`. The fixture imports `std.memory.version` explicitly. Interpreter `crates/etas_interpreter/src/driver/dispatch/memory.rs` evaluates policy/budget before Host dispatch and maps conflicts to the source conflict signal. The fixture introduces no retry handler around failed storage or external actions.
- Core `crates/etas_host/src/memory/sqlite.rs`, `open` and `execute_operation`: SQLite uses its separately configured ambient path and a mutex-held synchronous connection. `put` encodes the value, opens a transaction, checks the current row/version, writes one row and commits before returning `Written`. This explains the observed mid-turn persistence and CAS; it does not establish execution ownership or a database/effect distributed transaction.
- Same file, `initialize_schema`: requests WAL; no explicit synchronous setting. `select_entry` obtains `value_json` as a complete Rust `String` before JSON decoding. No ADR-specific record ceiling or pre-allocation bound is enforced on this path. Error helpers map SQLite failures to `ProviderUnavailable`, JSON errors to schema errors, and signed storage-version overflow to invalid request. These facts do not establish typed busy recovery or bounded cancellation of all blocking SQLite calls.
- Observed `journal_mode=wal`, `integrity_check=ok`, and `synchronous=2` on the **Python inspection connection**. Synchronous is connection-local: this is not a measurement of the Host connection or an explicit Host durability setting. Process-kill/reopen tests exercise ordinary SQLite recovery but do not directly instrument checkpoint scheduling, WAL replay or every sidecar permission. No power cut, kernel crash or fsync guarantee was tested.
- Core `crates/etas_std/src/modules/fs.rs` registers path/read/write/list/stat/atomic replacement; `crates/etas_host/src/sandbox/workspace.rs` retains private directory and same-file identity handles. Neither inspected route proves a serialized, source-accessible identity surviving process lifetime. ETAS-0004 remains a static call-chain software bug; no original end-to-end reproducer is required or performed.
- Core `crates/etas_std/src/modules/host/command.rs` registers command builders and `run`; `crates/etas_std/src/modules/runtime/` registers approval, budget, checkpoint, effects, error, limits, time and trace. `approval.rs` exposes `approve`; `limits.rs` exposes Iterations/Tokens/ContextTokens/Cost/WallTime/Attempts. None of these inspections demonstrates a source stop/drain/join/finalization hook. `crates/etas_host/src/command/local.rs` clears environment, but that cannot hide a filesystem mount from a same-UID command.
- [ETAS-008 evidence](ETAS-008_LINE_TERMINAL_EVIDENCE.md), [TL review](ETAS-010_TL_REVIEW.md) and the unchanged ETAS-011 migration matrix already distinguish literal `yes`, rejected short `y`/blank input, bounded Console deadlines, Host-owned command cleanup and raw SIGINT exit. Those prior results are not rerun here and do not prove stale-input separation, fresh exact-request approval or cancellation finalization in a Nomo loop.

The upstream public contracts inspected here promise Memory operations and Host requests, not automatic Nomo transcript redaction, lifetime controller ownership or command-inaccessible Nomo state. Accordingly, unmet Proposed ADR requirements are not presented as confirmed upstream implementation software bugs, nor marked accepted limitations. TL owns the contract/architecture disposition and any evidenced software-bug classification/Liaison handoff. No new upstream software bug is confirmed by this spike; the existing defect register is unchanged.

## Artifacts, Cleanup and SLOC

| Added artifact | SHA-256 |
|---|---|
| `tests/fixtures/arch001/storage/etas.toml` | `dbdd6e76fae752167465733a3c642f686a636343822cd4f157daf545d569b322` |
| `tests/fixtures/arch001/storage/src/app/main.es` | `cf806483c78a0eeac9e5fe6747436ef0700270e19a2187fbe4360725ea935936` |
| `tests/fixtures/arch001/storage_probe.py` | `1cb4cc9815c8cfef4afc994ed79e8b24acb4bfeec8ad8041191a201d9d050de0` |
| `scripts/arch-001-storage-verify.sh` | `9c94a59bacc98c83bd34d8c41599e9c4d9c87f7a665f7e2cffa43c6fd8b731bb` |

Final stdout/stderr log: `/tmp/nomo-arch001-s1.aUdIMo/verification.log`, SHA-256 `b81ad669ce65c99c6c89150dc02645a4f48a7685643c9fb4fa08cb5ce34c2431`. Final verification, shell syntax and tracked whitespace checks all exit 0. Test assertions exercise Python syntax/execution; no product source changed. Test temporary databases, sidecars and markers are removed by `TemporaryDirectory` cleanup; a subsequent check found no `arch001-s1-*` fixture directory. The earlier development-only `arch001.s6Ykmi/state.sqlite` was explicitly inspected and deleted together with its empty directory; it held public fixture data only and can be regenerated. Final logs and source remain. Compose `--rm` removes the test containers; the shared cache and unrelated review artifacts remain intact.

`git diff --binary 8ecdeb2 -- patches scripts tests` SHA-256 remains `83600096a72d8b1766039912db0b219631672649ba60dd5b052b81c7d3732e95`, unchanged from spike entry. This fingerprint covers pre-existing tracked changes, not the new untracked ARCH files; their hashes are above. No unrelated changes were reverted.

| Category | Before SLOC | Delta | After SLOC | Before / after raw lines |
|---|---:|---:|---:|---|
| Product | 5 | 0 | 5 | 6 / 6 |
| Tests/fixtures | 2166 | +339 | 2505 | 2422 / 2816 |
| Examples/reproductions | 572 | 0 | 572 | 670 / 670 |
| Engineering scripts | 1575 | +6 | 1581 | 1803 / 1810 |

Counting uses the unchanged provisional physical-line convention: `.es`, `.rs`, `.py`, `.sh` in each category; omit blanks and comment-only `#`/`//` lines. Tests add 394 raw lines; engineering automation adds 7. Data-only TOML/docs are excluded. Integration Cargo lock remains 2227 raw lines / 230 packages; no dependency/generated/product code added. Python is test orchestration, inspection and small failure injection only; normal application-record writes are Etas. Product remains 5 SLOC, below 10,000.

- [x] ENG executes or bounds every S1-01..10 case, with exact source/runtime identities and admission limits.
- [x] ENG records reproducible fixtures, results, cleanup, all category counts and bounded follow-ups.
- [x] TL independently reviews evidence and revises ADR-0008 on 2026-09-08; see [TL review](ARCH-001_S1_TL_REVIEW.md). The 17 assertion groups reproduce; shared-state isolation is rejected and ownership/identity/control contracts remain open. Review completion is not full architecture admission.
- [x] PM closes bounded S1 feasibility and transfers unresolved contracts to ARCH-001; see [D-07 disposition](../agent/ARCH-001_ROUTE_DECISION.md).
- [ ] Required QA/ENV evidence and final ARCH-001 acceptance are completed; these parent gates remain open.

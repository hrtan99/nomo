# Etas Upstream Capability and Operational Baseline

- Status: TOOLCHAIN-LATEST-002 paired frontend/interpreter follow-up independently TL-accepted2026-10-24; TOOLCHAIN-LATEST-001 and earlier compiler caches retained. Existing prepared-publication/ordinary-demo capability records keep their original scope; physical source migration and full QA/P0 acceptance remain separate.
- Owner: Agent Engineer (ENG-AGENT)
- Upstream defect liaison (part-time): ETAS-LIAISON
- Approver: Tech Lead (TL)
- Initial verification: 2026-09-02
- ETAS-001 operational verification: 2026-09-03
- Last Updated: 2026-10-24
- Review triggers: M1 operational-environment confirmation, a manifest/lockfile or Etas CLI/version change, or a change in capability claims

## 1. Current Factual Baseline

As of the 2026-09-03 reference review, the official Etas project describes Etas as an effect-typed programming language for agent systems. The project also states explicitly that Etas is a highly experimental, early-stage research prototype: its syntax, semantics, package formats, CLI, and implementation interfaces carry no stability guarantees, and it is not suitable for production or high-assurance systems.

The current user execution path is the **Phase 1 checked-HIR interpreter**: `etas run` executes checked HIR directly. The AIR-backed production runtime and FIR optimization are not part of the current user execution path; protocol-state analysis, the full concurrency surface, and Phase 2 AIR/FIR also must not be treated as implemented dependencies of the Nomo MVP.

These statements describe the "public upstream status," not the "Nomo-verified status." Nomo may mark a capability as `Verified for Nomo` only after completing a reproducible spike using the project's manifest/lockfile and the recorded current Etas CLI/version.

## 2. Official Repository Boundaries

| Repository | Official Responsibility | Nomo Use / Defect Routing |
|---|---|---|
| [etas](https://github.com/etas-project/etas) | CLI, driver, package management, integration fixtures, examples, and language design | Build/check/run entry point; CLI, package, specification, and integration issues |
| [etas-core](https://github.com/etas-project/etas-core) | Shared types, standard metadata, Host contracts, cache, and package metadata | Host contract and shared-type issues for files, commands, models, approvals, and related services |
| [etas-frontend](https://github.com/etas-project/etas-frontend) | Syntax, HIR, name resolution, type/effect checking, and frontend sessions | Parser, diagnostics, resolution, type, effect, and HIR issues |
| [etas-interpreter](https://github.com/etas-project/etas-interpreter) | Checked-HIR planning and Phase 1 execution | Execution, handler, state, trace/replay, and checkpoint behavior issues |
| [etas-edk](https://github.com/etas-project/etas-edk) | Official Etas Development Kit packages and contracts | Agent integration packages and package-level blockers |
| [etas-ide](https://github.com/etas-project/etas-ide) | LSP, language intelligence, and VS Code extension | Development-experience support; not on the critical path for the Nomo MVP |

Phase 1 upstream dependency direction:

```text
etas-core → etas-frontend → etas-interpreter → etas
```

This dependency direction is reference material for defect attribution and upstream discussion. Nomo does not maintain a separate revision matrix for these repositories; normal dependency resolution is defined by the project manifest and lockfile. A downstream workaround must not permanently conceal an upstream contract mismatch.

## 3. Upstream Capabilities Relevant to Nomo

The official main repository currently lists the following implemented capabilities and boundaries:

- `.es` source files, `etas.toml` projects, and checking/running both single-file and manifest-based projects.
- Agent, tool, flow, handler, and effect/action inference.
- Host Service boundaries for console, files, commands, TCP/TLS/streams, memory, sessions, tools, models, approvals, secrets, browsers, and related services.
- Trace, profiling, replay, checkpoint, and resume.
- Package manifests, lockfiles, path/GitHub dependencies, and `.etaspkg`.

The upstream design currently exposes string-based standard I/O, including line input and stdout/stderr writes. Its suggested default policy denies raw terminal mode because terminal control is outside the Etas MVP. Nomo's P0 terminal interface therefore uses a line-oriented contract and does not treat raw mode, cursor control, full-screen rendering, or rich terminal events as available. Upstream also lists checkpoint creation and `etas resume` as implemented Phase 1 paths, but Nomo must verify how interpreter state composes with its application-owned transcript, tool outcomes, budgets, workspace binding, and authority history before claiming reliable session resume.

Critical semantic rule: effects/actions in source code describe program behavior; they **do not constitute runtime authorization**. Host-backed execution also requires the runtime profile to provide the corresponding adapter and authority. Nomo must verify that missing capabilities fail closed.

## 4. Nomo Operational Environment Record

### Current Scoped Normal Refresh — TOOLCHAIN-LATEST-002 (2026-10-24)

[Independent actual acceptance](../agent/SOURCE_LAYOUT_001_DOMAIN_MODULES.md#tl-final-toolchain-latest-002-acceptance--2026-10-24) updates frontend to `f908b216a6ef37f445ccda800bb7041e76323db6` and interpreter to `29db25d5e0992ffcefe30757a291cc44142c2d4f`; CLI/core remain the001 pins below. The same bootstrap resolves18 local Etas/215 unchanged external packages and the same generated lock `378b4d7d…`. Actual Linux/arm64 release/all-features binary is `b07ca3d79e7efd3ead3e6e162e3bfcfad97e7f9827da441aff79808d98e9a81f`, still version0.1.0, selected through normal Compose/PATH in separate volume `nomo-cargo-cache-latest-002-20261024`. Both001 and legacy binaries/caches are preserved.

Unchanged38 product files pass actual full-root/phase1/six effects, original175 runtime processes,132 Model/File cases and59 pure/state groups at ordinary4GiB. Full-check cgroup peak102.98MiB; entire static-stage107.375MiB and runtime139.58MiB are separate measures, not process RSS or a controlled A/B claim. Only graph config/cache name change; no product/schema/profile authority, bootstrap, VM/image or live-provider change. PM's separate commit/base and SOURCE-LAYOUT-001 implementation remain pending; this does not relabel001 historical evidence or reopen old milestone/QA/cancellation claims.

### Previous Scoped Normal Adoption — TOOLCHAIN-LATEST-001 (2026-10-24)

[Independent actual TL acceptance](../agent/ETAS_LATEST_AND_HARNESS_TOOL_001A.md#tl-final-toolchain-latest-001-acceptance--2026-10-24) verifies the once-observed official merged-main graph frozen in `config/etas-latest-main.json`: CLI `767ea6a`, core `56c5090`, frontend `7215bac`, interpreter `cf92ba4`. New bootstrap `scripts/etas-latest-cli-bootstrap.py` retains exact source trees/origins,18 local Etas package manifests,233-package Cargo metadata and separately generated lock SHA-256 `378b4d7dbc7609106b59166f70d3bad1f5efb19b7126f2e8d57ce692c8876569`. Release/all-features CLI remains `etas 0.1.0` but actual binary is SHA-256 `a4712f187d791ba7355763bba47f4e499709c23647a31d89201b8b690294e456`, built offline/locked with Rust/Cargo1.93.1 on Linux/arm64. Version alone does not distinguish the binaries.

Normal Compose and model-integration select dedicated `nomo-cargo-cache-latest-20261024`, target `/home/nomo/.cargo/etas-latest/target` and `NOMO_NORMAL_GRAPH=latest`; identity verification checks the installed executable selected by PATH and fails closed without old fallback. Older caches/bootstrap/locks and the isolated pre-merge memory experiment are preserved. Nomo's manifest/lock, accepted38 product files and2,322 product SLOC are unchanged. PM's separate accepted toolchain commit/base handoff is not inferred from TL acceptance.

Actual ordinary4GiB validation passes full38 `check --all`, phase1 with54 expected Host-support warnings/no errors, six exact effects sets, original175 model/offline/pure processes,132 Model/File cases and59 pure/state groups. [Measured full-check cgroup peak](../agent/COMPILER_MEMORY_20261024.md#actual-merged-main-follow-up--2026-10-24) is104.62MiB versus retained historical6.746918GiB (98.49% lower); this is not controlled same-session A/B or process RSS. No VM/image change, live-provider request, product compatibility workaround or new upstream software bug is established. Historical storage/Host campaigns, old session-restoration conditions and full QA/P0 claims are not rerun or expanded by this scoped adoption.

### Historical Scoped Normal Adoption — ETAS-ADOPT-0013 (2026-10-04)

[Independent TL acceptance](../agent/NEXT_TASKS_LOCAL_SESSION_TRYOUT.md#tl-independent-etas-adopt-0013-acceptance--2026-10-04) admits exact core `198c362a937139b50c4484ae2cf7a4819a9df714`, frontend `7b1974b95c64e7833779ee1eda5ec73c4374b4fe`, interpreter `d8e7ecaf8f5a234dea48ef887a20d829ccdc401e` and CLI `8c156adb04812307bf34bfba9d4faa277957b3d2`. Normal bootstrap uses the four distributed `patches/etas-0013` locks, checks trees/origins/configuration/toolchain, then builds offline into the separate `nomo-cargo-cache-etas0013` volume. Release CLI is `etas 0.1.0`, SHA-256 `53ed298713a810c9445f1858d33c39543e5a93c68ed5aa3f374d9acf2176950e`, Rust/Cargo 1.93.1 on Linux/arm64. Project `etas.toml`/`etas.lock` remain unchanged in this A slice; source-built CLI provenance identifies the change.

Full affected foundation/conversation/model-deterministic/tool/state and storage/entry regressions independently passed on that installed graph. [ADR-0012](../decisions/ADR-0012-session-publication-versioned-cas.md) now uses prepared final publication with complete receipt and exact committed-version/full-row readback. ETAS-0013 is technically Verified, not Closed. Live providers, all historical Host/QA matrices and ordinary demo integration are not newly accepted by this bounded migration. Default stub behavior/profile remain unchanged.

The original cache is not deleted/replaced. `config/etas-legacy-compose.yaml` explicitly selects it for historical work; do not interpret old affected-graph observers as fixed-graph success tests. TL's optional additional legacy-runtime identity checks did not execute because permission review timed out; only the preservation configuration/call chain was reviewed afresh. The dated baseline and capability records below retain their historical meaning rather than claiming that every old matrix was rerun on this new graph.

### Scoped Ordinary Demo Integration — SESSION-CLI-001B (2026-10-04)

[Independent TL acceptance](../agent/NEXT_TASKS_LOCAL_SESSION_TRYOUT.md#tl-independent-session-cli-001b-acceptance--2026-10-04) verifies ordinary repository Docker init/save/separate-show on the same normal graph. No dependency or installed-binary change is introduced. The opt-in create/open-existing profiles explicitly admit Console, Memory and Session; the default Console-only stub is unchanged. All product modules now reside under canonical `src`, totaling 1,336 SLOC. Explicit runtime-cache masking preserves the host's optional `.etas` index while source/toolchain parents remain read-only.

TL independently passed 51 ordinary commands and affected canonical/initialization regressions; ENG's full frozen 182-source matrix matches those inputs. The dedicated directory must be exclusively fresh and single-writer; binding is synthetic, not proof of ownership. Show makes no product mutation/Resolve/dispatch but does not prohibit backend schema/WAL opening activity. General resume, existing database adoption, real model/tool execution and full QA/P0 acceptance are not added by this scoped evidence. B's PM feature commit/closure remains separate.

### Retained Historical ETAS-011 Baseline (2026-09-08)

The former normal bootstrap used core `9c9d3a17b007745c81e03bb49c977c9f65454b6f` and interpreter `5de9203109c75746f53e8e6bd8083fbd932f73bc`; CLI `eb3d22b` and frontend `f24b445` were unchanged. Integration lock SHA-256 is `3e8bfec4e09a57b52bcf4bb29f9e8c394eb91e23eadf1eb8287de9a2ff8e60d1`; historical installed CLI SHA-256 is `0dead4ce2fd435a2c711629a7197bc0da041ed7ad2ff241f2f4f9b3ef17fbaad`. [Independent TL review](ETAS-011_TL_REVIEW.md) accepted that normal build, complete Host/interpreter and affected regressions, and reviewed engineering's matching empty-cache/real-Qwen evidence with explicit reuse scope. ETAS-0004 is Verified; its technical blocker is removed, not QA/ARCH/M1 gates. [Engineering evidence](ETAS-011_MERGED_PATH_IDENTITY_MIGRATION.md) preserves original counts and provenance.

### ETAS-010 TL-Accepted Migration (2026-09-08)

The prior TL-reviewed working bootstrap/lock migrated to CLI `eb3d22b`, core `5406b4b`, interpreter `673383b`, and resolved frontend `f24b445`. Cached and clean-volume builds produced CLI SHA-256 `b96945bbd663a36960b7b42109a32220aa450622674534c363c63d396cf73c81`. The six File/Command/Console software bug regressions, affected ETAS-001..008 checks, and the isolated live Qwen test passed. See [ETAS-010 migration evidence](ETAS-010_MERGED_HOST_FIX_MIGRATION.md) for full identities, commands, checkpoint v18 changes, counts, SLOC and residual boundaries.

TL independently accepted this prior migration and the reconciled ETAS-007/008 matrices on 2026-09-08; QA/PM closure remain pending. See [ETAS-010 review](ETAS-010_TL_REVIEW.md). ETAS-009 is historical evidence. ETAS-011 subsequently received separate TL acceptance on the merged targets as recorded above; independent QA remains open.

Nomo uses the normal Etas project workflow. `etas.toml` and `etas.lock` are the source of truth for dependency resolution, and the current Etas CLI/version used by development and CI is recorded with verification evidence. The project does not maintain a table of SHAs for every Etas repository.

| Item | Source of Truth | Project Rule | Verification Status |
|---|---|---|---|
| Etas dependencies, including EDK packages | `etas.toml` and `etas.lock` | Commit intended manifest/lockfile changes and reject unexplained lockfile drift | TL-approved for ETAS-001: zero dependencies and zero locked packages |
| Etas CLI | Output of the current CLI/version command used by development and CI | Record the CLI/version with build and test evidence | TOOLCHAIN-LATEST-002: `etas 0.1.0`, release binary `b07ca3d7…`; actual current source/lock/toolchain and normal-selection evidence above |
| Rust toolchain | Project environment/toolchain record (the current upstream minimum is Rust 1.85+) | Record when required to build or diagnose the project | TL-approved for ETAS-001: Rust/Cargo 1.93.1 |
| Nomo primary OS/architecture | Project environment record | Confirm through PO/TL environment decisions and test evidence | Canonical local path verified: Ubuntu 26.04 LTS `linux/arm64` under Docker; native-Linux ENV-003 pending |
| Runtime profile | Project configuration plus a secret-free fingerprint | Keep adapters, authority, limits, and provider selection reviewable | Existing default/opt-in profiles unchanged by A migration; affected deterministic tests pass on the adopted graph; B's ordinary storage profiles and full QA remain separate |

Detailed commands, hashes, results, scope boundaries, and limitations are recorded in [ETAS-001 CLI and Project Baseline Evidence](ETAS-001_BASELINE.md).

A specific upstream repository revision is recorded when it is genuinely required to reproduce the CLI build baseline or to attribute and verify a defect. ETAS-001 records a build-scoped source/dependency snapshot because the locally built CLI reports only `0.1.0`, the selected source has no release tag or committed Cargo workspace lockfile, and the CLI therefore cannot otherwise be reproduced unambiguously. Defect-specific revisions still belong in their defect reproduction records; Nomo does not maintain an unrelated standing project-wide SHA matrix.

## 5. M1 Verification Matrix

PM closed ETAS-009 on 2026-09-08 after independent TL acceptance. ETAS-010 covers migration and regression for ETAS-0003/0005..0009. Its upstream targets are now merged: core `5406b4b`, interpreter `673383b`, CLI `eb3d22b`; the six linked Issues are closed upstream. TL independently validated and accepted that migrated baseline on 2026-09-08; six software bugs are Verified, not Closed. ETAS-0004 remains independently tracked. ETAS-006..008 TL reviews are accepted and the ARCH-001 draft is delivered; storage/ownership evidence, ENV-003 and QA validation still gate final acceptance.

The coordinated candidates have now received [ETAS-012's read-only Nomo assessment](../agent/ETAS-012_LIFECYCLE_STORAGE_READINESS.md), not runtime acceptance. ENG's compatibility/P12 plan and TL's semantic/ownership/SLOC disposition are complete; PM closed planning and transferred execution conditions to [D-09 / ETAS-013](../agent/ETAS-013_VALIDATION_DECISION.md). The [recovered September 14 inventory](../agent/NEXT_TASKS_2026-09-14.md#liaison--upstream-check-002-recovered-handoff-2026-09-14) records core #14, frontend #1, interpreter #5 and CLI #4 merged on September 11. Three final heads changed and upstream artifacts moved from assessed v30 to v32; ETAS-015 has reconciled the material source/P12/setup delta and independently matched final-head/merge trees; PM closed the read-only task. See the [completed delta](../agent/NEXT_TASKS_2026-09-15.md#tl--etas-015-final-head--v32-delta-2026-09-15). D-09 is approved and the [first isolated execution package](ETAS-013_ISOLATED_VALIDATION.md) now supplies exact resolved sources, locks, cold/cached builds and per-layer results. Independent review and remaining coverage are pending; Landlock positives are blocked in the current deployment. This is dated handoff evidence, not a new current-main fetch or runtime compatibility result. The accepted graph is unchanged. Candidate Session reuse, scoped versions, 1 MiB default value limits, embedding-only stop/join, committed SPEC mismatch and actual Docker limits remain explicit validation inputs. Isolated execution is now recorded under D-09; no normal migration or upstream submission occurred.

| Capability | Minimum Verification | Owner | Status |
|---|---|---|---|
| Project check/run | Complete check, Phase 1 readiness, and run for a manifest-based project | ENG-AGENT / TL | ETAS-001 deterministic baseline accepted; ETAS-002 21-case matrix independently rerun, approved, and integrated in commit `1085b80` |
| Model/secret | Successful invocation, missing/incorrect secret, timeout, and redaction | ENG-AGENT / TL | Model and real Qwen regressions independently pass on TL-accepted ETAS-010; ETAS-0001/0002 remain Verified; QA closure pending |
| Files | Read, write, missing path, permission failure, path escape, symbolic link, and atomic failure | ENG-AGENT / TL | ETAS-004 remains closed; ETAS-0003/0004 fixes TL-verified under ETAS-010/011; specific technical blockers removed, QA/ARCH/M1 gates remain; no original-bug end-to-end reproducer required |
| Commands | Success, non-zero exit, timeout, large output, cancellation, denial, and process cleanup | ENG-AGENT / TL / QA-REL | ETAS-0005/0006/0007 fixes independently TL-verified under ETAS-010; source/Host cases pass; QA, outer containment and per-operation authority remain required |
| Authority/approval | Granted authority, missing authority, user rejection, and fail-closed behavior | ENG-AGENT / TL / QA-REL | ETAS-006 independently rerun and TL accepted on 2026-09-08 for the tested grants, denial, rejection, stale-grant, checkpoint revalidation, and unknown-policy paths; QA validation pending |
| Trace | Redacted trace, error localization, session correlation, and separation of trace from persisted application state | ENG-AGENT / TL / QA-REL | ETAS-006 request-metadata and CLI trace redaction independently rerun and TL accepted; arbitrary application/session persistence redaction is not established; QA validation pending |
| Checkpoint/session | Create and resume a checkpoint, then determine which Nomo transcript, tool-outcome, budget, workspace, lifecycle, and authority facts require an application-owned session envelope | ENG-AGENT / TL / QA-REL | ETAS-010 supplements the original ETAS-007 handoff: schema v18, 13 CLI/artifact checks, 8 interpreter regressions, v15 rejection, expired deadline, and a corrected post-checkpoint marker. TL reconciliation accepted 2026-09-08; three application-owned boundaries and QA validation remain |
| Line terminal I/O | Line input, stdout/stderr, EOF/interruption, synchronous default-deny approval, cancellation, and deterministic TTY/non-TTY behavior without raw terminal mode | ENG-AGENT / TL / QA-REL | ETAS-010 supplements ETAS-008 with 10 passing terminal cases and passing ETAS-0008/0009 fix regressions; bounded process cancellation and short-y behavior remain observations. TL reconciliation accepted 2026-09-08; QA validation, Nomo y/N and graceful turn cancellation remain required |
| Packages | Reproducible lock/update/prepare without unexplained dependency drift | ENG-AGENT / TL | ETAS-001 zero-dependency baseline accepted; dependency-bearing package scenarios remain for later validation |

The currently published upstream user command entry points include:

```bash
etas check .
etas check --all .
etas check --phase1 .
etas run .
etas effects .
etas resume <checkpoint-id> --checkpoint-dir <path>
```

ETAS-001 confirms `pkg update`, `pkg lock`, `pkg prepare`, `check`, `check --all`, `check --phase1`, `run`, and `effects` for Nomo's deterministic zero-Host-Service baseline with the recorded manifest/lockfile and CLI identity. ETAS-002 validates the broader project/single-file path, exit, diagnostics, and Console allow/deny profile boundary. TL independently reran its 21-case matrix and classified `RuntimeRequiredInPhase1` for Console as expected locked-CLI behavior: host-agnostic Phase 1 readiness is distinct from profile-backed execution. `ARCH-001` and `QA-001` must preserve that distinction in architecture and merge gates, while `ETAS-006` validates the broader authority boundary.

ETAS-003 evidence confirms omlx 0.6.4 and the explicit `Qwen3.5-9B-MLX-4bit` OpenAI-compatible API, including authentication, SSE, unavailable-model behavior, typed thinking suppression, deterministic Etas error mapping, adapter-transport isolation, redaction, and reproducible build identity. ENG-AGENT integrated the combined feature branches and constrained gateway in `2edbefa`, corrected the bootstrap identity gate in `77c2a54`, rebuilt from clean caches, and reran the affected gates. TL independently approved the corrected result. ETAS-003 is closed. Upstream then closed both model Issues after merging the fixes into `etas` `e8a38bc` and `etas-core` `64997ee`. ETAS-009 locks those merged revisions and removes the combined patches and equivalent omlx force settings. TL independently confirmed the cached and empty-volume builds, exact identities, ETAS-001..003, both standalone regressions, affected File/Command matrices, and the real Qwen path. ETAS-009 is accepted and ETAS-0001/0002 are `Verified`; QA-REL and PM gates remain before formal software bug closure. See [ETAS-003 Local omlx and Qwen 3.5 9B Evidence](ETAS-003_OMLX_QWEN_EVIDENCE.md) and [ETAS-009 Merged Model-Fix Migration Evidence](ETAS-009_MERGED_MODEL_FIX_MIGRATION.md).

ETAS-004 historically validated the File Host substrate and identified [ETAS-0003](ETAS-0003_WORKSPACE_PATH_REACHABILITY.md), the source constructor software bug, and [ETAS-0004](ETAS-0004_WORKSPACE_PATH_SYMLINK_RACE.md), the static concurrent path replacement software bug. PM closed the feasibility work without requiring an original-bug end-to-end reproducer. ETAS-010 subsequently verified the constructor fix, and [ETAS-011 TL review](ETAS-011_TL_REVIEW.md) verified the merged path-identity fix. Both software bugs are now Verified; their specific technical blockers are removed. Independent QA, architecture and milestone conditions still gate File Host product integration. Original evidence remains in [ETAS-004](ETAS-004_FILE_HOST_EVIDENCE.md).

ETAS-005 evidence confirms that the lower-level Command Host correctly enforces the checked grant and exact program allowlist, clears inherited environment state including a public gateway-credential sentinel, passes explicit argv/environment/stdin, preserves stdout/stderr, and returns non-zero process status as data. TL accepted the validation and classified three S1 blockers: [ETAS-0005](ETAS-0005_COMMAND_RESOURCE_BOUNDS.md) for ignored deadlines and unbounded output, [ETAS-0006](ETAS-0006_COMMAND_CANCELLATION_PROCESS_OWNERSHIP.md) for missing process ownership and cleanup on cancellation, and [ETAS-0007](ETAS-0007_COMMAND_REACHABILITY.md) for the unreachable source/CLI `Command` support value. ETAS-010 subsequently verified all three fixes on the migrated baseline. TOOL-003 still requires architecture, per-operation authority, QA validation and milestone entry; process-group tests are not a universal command containment claim. See [ETAS-005 Command Host Service Boundary Evidence](ETAS-005_COMMAND_HOST_EVIDENCE.md).

ETAS-006 validates current scoped grants, missing authority, rejection and non-TTY approval behavior, stale approval isolation, checkpoint approval revalidation, unknown-policy fail-closed behavior, and sensitive request/CLI trace redaction. TL independently reviewed `7bb8781` / `0b4b697` and reran all 15 scripted checks plus 9 Host probes on the ETAS-009 merged runtime identity on 2026-09-08; the included interpreter invocations executed 9 passing tests. The engineering result is accepted for QA validation. Grants may persist within an invocation, but resume must use current authority and fresh approval; lexical prefix matching and action-only local-static grants do not establish filesystem containment or precise per-operation command authorization. Application-session redaction remains a separate gate. ETAS-0004 is explicitly outside this work item. Independent QA-REL validation and PM closure remain open. See [ETAS-006 Authority, Approval, and Trace Evidence](ETAS-006_AUTHORITY_APPROVAL_TRACE_EVIDENCE.md).

ETAS-007's migrated schema v18 matrix was independently TL-accepted on 2026-09-08 and confirms that Etas can serialize a checked-HIR continuation, resume it in a separate process, preserve tested fuel/completed-boundary state and enforce an expired absolute deadline, reject corrupt or incompatible artifacts, revalidate approval, and reject stale memory replay. The CLI persists checkpoints atomically only after `etas run` returns, does not persist new checkpoints produced by `etas resume`, and does not bind an artifact to Nomo's current workspace or application lifecycle. Nomo therefore owns the stable session ID, bounded transcript, workspace identity, committed/interrupted lifecycle, and durable tool-outcome correlation; an Etas checkpoint is nested continuation state rather than the session envelope. Full session token/cost restoration remains unproven. No new Etas software bug was found; QA validation and PM closure remain pending. See [ETAS-007 Checkpoint and Durable-Session Evidence](ETAS-007_CHECKPOINT_SESSION_EVIDENCE.md).

ETAS-008's migrated terminal matrix was independently TL-accepted on 2026-09-08: 10 case labels pass, including exact repeated pipe/PTY I/O and a pending-read deadline without release input. ETAS-0008/0009 are Verified on the accepted baseline. Literal yes approves; short y and blank input deny. Nomo must still implement its approved y/N approval and graceful active-turn cancellation; SIGINT only terminates the CLI. UI-001 remains gated by QA validation, ARCH-001 and M1 exit. Rich terminal features remain outside P0. See [ETAS-008 evidence](ETAS-008_LINE_TERMINAL_EVIDENCE.md) and [combined TL review](ETAS-010_TL_REVIEW.md).

## 6. Dependency and CLI Change Policy

1. Intended dependency changes flow through `etas.toml` and `etas.lock`; CLI changes record the previous and current Etas CLI/version, purpose, and affected capabilities.
2. A dependency or CLI change runs the full affected Nomo gate suite. Unexplained lockfile drift is rejected.
3. A dependency/CLI change PR must not include unrelated product features. A compatibility workaround requires an ADR, an upstream link when applicable, and explicit removal criteria.
4. If verification fails, restore the last green manifest/lockfile and CLI environment, record the upstream defect or scope risk, and do not accept partial dependency drift.
5. ENG-AGENT and TL own Runtime, Host Service, adapter, and authority implementation and verification. The part-time ETAS-LIAISON does not own those implementation areas.
6. When triage identifies a probable upstream issue, ETAS-LIAISON owns only the minimal standalone reproduction, upstream duplicate search, Issue submission, and subsequent upstream tracking.
7. Record a specific upstream revision only when necessary to reproduce a source-built CLI baseline, a defect, or a fix. Release evidence otherwise uses the manifest/lockfile, current Etas CLI/version, relevant toolchain and OS/architecture, and the runtime profile fingerprint.

## 7. Official References

- [etas-project GitHub organization](https://github.com/etas-project)
- [Etas main repository and Current Status](https://github.com/etas-project/etas)
- [Language Overview](https://github.com/etas-project/etas/blob/main/docs/design/01-overview.md)
- [Agents, Tools, Prompts, and Memory](https://github.com/etas-project/etas/blob/main/docs/design/03-agents-tools-prompts-memory.md)
- [Flows, Human Gates, and Protocols](https://github.com/etas-project/etas/blob/main/docs/design/04-flows-human-gates-and-protocols.md)
- [Effect System](https://github.com/etas-project/etas/blob/main/docs/design/06-effect-system-and-inference.md)
- [Concurrency Design](https://github.com/etas-project/etas/blob/main/docs/design/16-concurrency.md)
- [ETAS paper](https://arxiv.org/abs/2607.17780)

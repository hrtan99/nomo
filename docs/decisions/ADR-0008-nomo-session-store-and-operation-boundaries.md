# ADR-0008: Nomo-Owned Sessions and Serial Operation Boundaries

- Status: Proposed — ETAS-012 assessment PM-closed; D-09 approved; ETAS-013 partial isolated execution delivered; independent review, remaining coverage and application/deployment evidence pending; ETAS-015 source/plan review closed

Sequencing update (PO-approved D-10, 2026-09-10): [FOUNDATION-001](../agent/M2_FOUNDATION_IMPLEMENTATION.md) may implement configuration, a serial in-memory stub loop, fake-tool dispatch and basic line I/O on the accepted ETAS-011 graph now. Earlier blanket implementation holds in this ADR do not apply to that bounded slice. This is not acceptance of this ADR's storage, cancellation or integration contracts; D-09 and final ARCH/QA/ENV conditions remain separate.
- Date: 2026-09-08
- Owner: Technical Lead (TL)
- Approver: TL after review and required independent QA evidence; PM owns work-item closure
- Related goals / work items: approved P0 in MVP_SCOPE; ARCH-001, ETAS-006/007/008/010/011/012, ENV-003, QA-001, UI-001, SESSION-001..003, AGENT-001..003, TOOL-001..003
- Related software bugs: ETAS-0004 and the accepted ETAS-010 fix regressions
- Related decisions: ADR-0004/0005/0006/0007
- Supersedes / superseded by: none; proposes the implementation architecture for the approved scope

## Bounded Runtime Subagent Clarification — 2026-10-23

PO's [corrected Harness requirement](../agent/HARNESS_SUBAGENT_REQUIREMENT.md) supersedes this draft's blanket multiple-agent exclusion only for bounded Nomo main-agent/child-agent runtime interaction. [HARNESS-001A](../agent/HARNESS_001A_SERIAL_DELEGATION.md) is the concrete source/test coding slice: one synchronous ETAS child, selected bounded context, explicit shared parent/child reservation and spending, checked result/error and parent consumption. The first worker uses accepted deterministic stub/pure fake echo; it gains no real Host/storage/model authority. It does not wire the normal entry or persistence and remains isolated from both CLI-001A and the pending old feature.

Serial remains deliberate: the parent does not overlap external work with its child, children cannot spawn children or peers, and complete ETAS concurrency is not a dependency. The one-active-turn/at-most-one-external-operation invariant is preserved, not waived. The first child makes no external operation at all. Later real-provider/tool/cancellation/durable-child or parallel integration needs its own concrete authority, shared limits and evidence. No storage protocol, embedding controller, image/graph/VM/live change, broad M1/QA gate or final ADR/ARCH acceptance is selected by this amendment. All handwritten Harness code counts within the existing 10,000-SLOC ceiling; development-agent calls or a design document are not proof of runtime implementation.

First-slice evidence update, 2026-10-23: [HARNESS-001A is independently accepted](../agent/HARNESS_001A_SERIAL_DELEGATION.md#tl-independent-harness-001a-acceptance--2026-10-23) after actual 196-case ETAS main-child-main/contract tests at ordinary 4 GiB, empty product Host-action reports, frozen-input review and measured +133 product SLOC. This replaces planning-only status for that serial offline component, not this ADR's Proposed status or broader persistence/real-model/concurrency/cancellation/entry acceptance. PM's separate feature commit/closure and all unrelated old feature conditions remain distinct.

## ETAS-012 Technical Reconciliation — 2026-09-10

[The joint readiness report](../agent/ETAS-012_LIFECYCLE_STORAGE_READINESS.md) delivers ENG's compatibility/regression map and TL's independent candidate review. Core `b3dcf177`, frontend `74727038`, interpreter `769e597d` and CLI `59d25131` remain unmerged at the review snapshot. The validation plan is ready for an explicit decision; the accepted Nomo graph remains ETAS-011. Nothing was built, executed or migrated under this assessment.

This revision supersedes the earlier bundled runtime-extension estimate, numeric-version adapter and whole-workspace-row preference for candidate planning. The observed candidate source API is `get_entry`/`page`, prepared Memory intents with `commit`/`reconcile`, and Session history/context publication. Reuse Session/Conversation for generic messages and context; keep Nomo catalog, operation/recovery, approval, budget and binding policy application-owned. Evaluate a small Memory metadata record linked to Session history rather than duplicate the transcript engine. This is not yet an approved cross-store commit protocol: Session append/resolve receipts are internally handled, `reconcile_context` only reconciles context publication, and separate Memory/Session operations are not an atomic transaction. Prove crash ordering, references and committed visibility before implementing the schema.

Backend-issued versions replace the S1 generation-equals-row-version shortcut. Prepared operation references and receipts describe storage mutation, not external effect completion. Unknown results must enter an explicit Nomo refusal/reconciliation branch; the generic Runtime may return Unknown to ordinary source. External run cancellation instead bypasses the ordinary source continuation. Expired or missing receipts do not authorize automatic replay.

The candidate CLI uses default storage limits: 1 MiB per value and 4 MiB result, with additional depth/node/allocation limits. It does not expose the Rust configurable-storage-limits surface through an inspected CLI setting. The old 8 MiB single-row design cannot be assumed compatible. Do not silently lower P0 requirements or invent a limit override; validate bounded Session paging plus smaller metadata and reconcile application capacity before selecting an implementation.

`RunControl.stop/join` is an embedding Rust interface, not a source-level conversational finalizer. CLI cancellation stops the invocation and reports completion/uncertainty; it does not save Nomo's application state and resume its next prompt. Stdin broker lifetime is not approval-input business identity. These are unresolved Etas-only integration conditions, not authority to add a Rust controller. Runtime cleanup is not application persistence.

Landlock plus seccomp is an implemented candidate adapter with upstream ABI-7 runner evidence, not validated Nomo Docker isolation. Its strict V5 rights, actual syscalls, executable objects/runtime-library access and configuration provenance must pass under unchanged controls. Container/WASI labels are not implemented alternatives in the inspected selector. Root `Arc` binding equality proves only a current authorization binding; no persistent source identity or universal workspace owner is supplied. Nomo/launcher retains exclusivity, takeover and recovery, with platform-dependent stop/identity guarantees. Preserve fail-closed behavior; no profile widening or trusted-unconfined fallback.

The committed SPEC synchronization dependency remains explicit: candidate CLI design text retains `SessionConfig.compaction`/`SummarizeWhen`, while candidate frontend rejects it and core architecture refers to uncommitted SPEC updates. Obtain the authoritative committed contract; do not infer source semantic approval from an upstream test count. This known documentation mismatch does not reopen the nine verified runtime software bugs.

Current responsibility-based whole-application planning is 6,100–8,900 Etas SLOC, with 0–700 additional possible Nomo-owned runtime/launcher lines explicitly unresolved and unapproved (inclusive illustrative range 6,100–9,600). Section 8 and report TL-5 replace the earlier bundled estimate. All required helpers count by function, and non-Etas runtime logic needs the existing PO-approved ADR. The upper inclusive scenario reaches feature freeze; no claim of comfortable fit is made.

Next request: separately authorize a bounded synthetic validation package in an isolated cache after compatible merges, with public-source, embedding, CLI and unchanged-platform tests kept distinct. Pre-merge execution needs explicit candidate authority; normal-cache migration and SESSION/UI implementation are not included. Report TL-6 gives the sequence and optional narrowly scoped Liaison questions; no outgoing question has been sent. ADR remains Proposed and ARCH/QA/ENV acceptance remains open.

## PM Upstream Handoff — 2026-09-10

D-08 publication is complete and upstream candidates have received ENG/TL's read-only ETAS-012 review. PM closes that assessment and transfers its execution/merge conditions to [D-09 / ETAS-013](../agent/ETAS-013_VALIDATION_DECISION.md). PM update (2026-09-15): the recovered September 14 inventory records the four PRs merged on September 11. Three final heads and checkpoint v32 differ from the assessed snapshot; [ETAS-015](../agent/NEXT_TASKS_2026-09-15.md#tl--etas-015-final-head--v32-delta-2026-09-15) has now delivered and PM-closed their material source/P12/setup delta, including merge-tree equivalence and frontend artifact v3. Its conditional setup/P12 delta is the controlling update to the historical v30 assessment. No actual resolved graph or runtime acceptance follows; PO subsequently approved D-09 on 2026-09-15; ETAS-013 has now delivered its first isolated setup/tests; TL review and remaining bounded coverage follow, not repeated planning. The accepted Nomo graph and the technical proposal below are unchanged. Bounded synthetic validation in a separate disposable cache is now authorized under D-09; normal migration and product implementation are not.

TL retains ownership of technical reconciliation below. Apply the corrected responsibility split, re-estimate actual Nomo-owned work and distinguish existing Nomo-accepted APIs from newly merged, not-yet-validated upstream implementations. D-08's narrow publication approval does not select a general license or waive implementation, platform, SLOC, QA/ENV or final architecture gates. References below to awaiting the original publication describe historical assessment-stage conditions, not an active approval request.

## Subsequent Responsibility Clarification — 2026-09-08

[TL's revision guidance for Liaison](../agent/ARCH-001_UPSTREAM_PROPOSAL_TL_REVISION.md) supersedes the blanket upstream-ownership implication in the S2 design below. The five contracts remain end-to-end acceptance requirements, not five Etas-owned features. Runtime/Host should provide generic versioned/bounded storage, cancellation/completion and authority/adapter primitives; Nomo retains session, approval, exclusivity and recovery policy, while OS/OCI deployment and filesystem providers supply platform guarantees. A shared `ExecutionDomain`/`TurnScope` is an optional candidate, not a mandated new language abstraction. Any new cleanup/control semantics need their own justification rather than importing conversational-turn policy into the language.

Liaison should ask about existing mechanisms and recommended responsibility boundaries before proposing minimal extensions. The previous cost split applies only to the earlier bundled design and must be revised after concrete ownership is agreed; no Nomo runtime work is exempted to fit the SLOC cap. Product requirements and existing language/platform/size gates are unchanged. This local documentation revision does not alter S2 closure, approve the outgoing draft or authorize implementation; ADR-0008 remains Proposed and D-08 still governs external publication.

## S2 Assessment Reconciliation — 2026-09-08

The [joint ARCH-001-S2 report](../agent/ARCH-001_HOST_CLI_ASSESSMENT.md) delivers ENG's E0–E7 source/config map and TL's independently reconciled T0–T5 proposal under approved D-07. Existing interfaces provide credible extension seams, not a configuration-only solution or demonstrated deployable architecture. No runtime experiment, code/dependency change or external submission was performed.

The minimum proposed design shares a trusted execution domain across isolated commands, exclusive ownership/fencing and persistent root binding; adds bounded/version-returning Memory operations; and exposes a checked turn-cancellation/stop/drain/finalization boundary with input epochs. These are illustrative contracts, not available APIs. Trusted configuration must impose a ceiling that project configuration cannot widen. Controller/supervisor death must not leave an effect-capable worker that a successor can overlap; `Drop`, process-group signals and saved owner metadata alone do not prove this. Root binding needs a supported cross-restart identity provider, not path equality or device/inode alone. SQLite commit uncertainty must stop subsequent effects; cancellation is not proof of rollback.

Suggested responsibility is upstream core Host/protocol plus CLI launch/config/input integration, interpreter propagation/safe points and the minimum std/frontend surface; Nomo retains Etas session validation, exact-request approval, budget accounting and conservative recovery. Agree a compatible isolation backend (C1) and root-identity provider (C3) first, then ownership (C2), bounded storage (C4), cancellation (C5) and their composition. Neither a nested runtime nor host Docker control is assumed to work within the unchanged Linux/arm64 Docker boundary. If no compatible backend/provider exists, stop and return that bounded conclusion to PO. The report's future test matrix is required evidence, not tests run or admission granted today.

The reconciled planning range is 3,750–7,600 upstream runtime SLOC and 450–900 Nomo Etas integration SLOC. The latter is glue within the existing 8,900 module allocation plus 1,100 contingency, not the full application and not an additional allowance. Nomo-authored runtime helpers count by function even in upstream forks; any non-Etas implementation needs explicit PO language/accounting disposition. Counting all proposed runtime work on top of the current allocation yields 12,650–16,500, exceeding the cap and requiring replanning. No dependency or platform privilege is selected, and all actual code SLOC deltas are zero.

The exact next request is **separate external capability-design coordination authority only**, as bounded by report T5: PM/PO approves outgoing generic content/channel and applicable GOV-006 disclosure/license conditions before ETAS-LIAISON contacts upstream about the five contracts and platform feasibility. Do not transmit the local report or private data. This is not a confirmed software-bug submission, upstream commitment, implementation/prototype/test authority or scope change. D-07 assessment approval needs no repeat confirmation. PM has closed S2 and assigned [local draft preparation / D-08](../agent/ARCH-001_UPSTREAM_HANDOFF.md). ADR-0008 remains Proposed; final ARCH/QA/ENV gates remain open.

## S1 Review Revision — 2026-09-08

[ARCH-001-S1 independent TL review](../etas/ARCH-001_S1_TL_REVIEW.md) reproduces 17 passing assertion groups for bounded source storage/crash cases, **not full architecture admission**. Typed round-trip, mid-invocation persistence and stale-CAS handling are now observed. Same-UID commands can open the fixture state database read/write; 0700/0600 permissions and environment clearing do not isolate it. Lifetime ownership, durable source-visible root identity, bounded decoding and graceful cancellation/finalization remain unproven.

Retain SQLite as the selected storage candidate, but **reject the shared-UID/shared-state-mount layout**. Separate the trusted Etas controller/Memory Host from a constrained command worker: commands receive neither the state mount/sidecars nor controller descriptors, credentials or process-inspection access. Ownership/fencing, persistent root comparison, pre-allocation storage limits and stop/drain/finalization require demonstrated source-accessible Host/runtime contracts. This is a required boundary, not an implemented worker or permission to add a non-Etas supervisor.

The [review's contract and owner table](../etas/ARCH-001_S1_TL_REVIEW.md) supplied the S2 inputs. PO approved [D-07](../agent/ARCH-001_ROUTE_DECISION.md) for a bounded local upstream-maintained Host/CLI capability-extension design assessment preserving Etas product logic; that assessment is now delivered above. D-07 does not authorize implementation, runtime experiments or external coordination. A Nomo-owned non-Etas runtime adapter requires a PO-approved ADR and inclusive SLOC; reduced scope requires PO approval. No new upstream software bug was established, so there is no Liaison software-bug submission handoff. SESSION/UI implementation and final acceptance remain gated. Repeating storage assertions or replacing SQLite with file rename does not resolve these contracts.

The source-inspection observations below are historical draft-stage evidence where superseded by this review. Other product behavior remains planned unless explicitly tested. Budget and approved P0 requirements are unchanged.

## Context

[Engineering inputs](../agent/ARCH-001_SESSION_INPUTS.md) distinguish application state from interpreter state. [Independent TL review](../etas/ETAS-010_TL_REVIEW.md) accepts ETAS-006/007/008/010 feasibility, not a completed Nomo session or terminal implementation:

- Etas v18 checkpoints track boundary occurrences, but the CLI publishes artifacts after `run` returns and does not publish successor checkpoints after `resume`. Checkpoints can contain sensitive execution data. They are not the per-operation application commit mechanism.
- Expired deadlines, fuel continuity and token snapshot isolation do not establish complete cumulative application budgets. Trace redaction does not establish transcript/checkpoint redaction.
- Grants can last within an invocation; action-only grants do not bind argv. Historical approval must not authorize a new operation.
- Line I/O works; the upstream approval prompt accepts literal `yes`, not short `y`. Raw SIGINT exit does not implement graceful Nomo turn cancellation.
- [ETAS-011](../etas/ETAS-011_MERGED_PATH_IDENTITY_MIGRATION.md) fixes descriptor-relative File Host/command cwd handling. Ordinary CLI checkpoint host state contains trace/budget, not invocation roots; resume reconstructs current profile regions. The separate serialized model-request authority codec reacquires `WorkspaceRoot` from a path. Neither route proves the previous process's workspace identity; see the merged migration's checkpoint clarification.

The approved P0 requires local resume, bounded provider-independent history, no automatic replay of completed/uncertain effects, a line terminal, and at most 10,000 product SLOC. Drafting is ready; implementation entry and final acceptance remain gated.

## Decision Drivers

- Make session progress durable before dispatch and before the next operation, including during a long-running conversation.
- Never equate a database transaction with an atomic transaction over an external command or file effect.
- Use source-accessible Etas capabilities; do not add an unapproved Rust/Python runtime supervisor or SQL adapter.
- Preserve current authority, workspace binding, budgets, deterministic event ordering and conservative recovery.
- Keep P0 serial and bounded; use a storage spike instead of assuming untested primitives work.

## Options

### A. Raw Etas checkpoint as the session authority

Not selected. It would require additional persistence integration and redaction of interpreter internals, still without an application-owned outcome record or cross-process workspace identity. It couples Nomo compatibility to runtime checkpoint schemas and does not resolve the post-effect/pre-commit window.

### B. One atomically replaced session file through File Host

Not selected for this draft. Public File Host reachability and replacement semantics are useful, but an atomic rename alone proves neither durability nor exclusive writer ownership. A separate index/lock protocol adds code and failure states; ETAS-011 does not provide those guarantees by itself. Reconsider only with a bounded, proven source-accessible storage contract.

### C. Typed Etas Memory store backed by SQLite, with one bounded workspace record

Historical S1 draft candidate, no longer the default ETAS-012 candidate plan. A single versioned record held the proposed workspace catalog and envelopes to avoid multi-record coordination. The candidate's default limits and newly inspected Session API require the reuse assessment in option D. SQLite remains an Etas Host dependency, not permission for Nomo SQL/runtime product logic.

Source inspection establishes a concrete route, not the complete durability contract:

| Evidence | Observed capability | Limit |
|---|---|---|
| Core `9c9d3a1`, `crates/etas_std/src/modules/memory.rs` | `std.memory.region`, typed `Store`, `get`, `insert`, `put_versioned`, `std.memory.version`; `Memory.read/write` actions | Nested envelope round-trip and source-level conflict handling still need a Nomo fixture |
| Same core, `crates/etas_host/src/memory/sqlite.rs` | SQLite transaction around conflict check and one-row write; new version starts at 1, increments on write; WAL requested | No explicit synchronous setting in schema initialization; effective settings, full/read-only/corrupt database behavior and interruption recovery are unverified |
| CLI `eb3d22b`, `crates/etas_cli/tests/cli.rs`, `run_with_sqlite_memory_host_persists_across_processes` | Source writer and separate reader use `ETAS_HOST_MEMORY=sqlite:<path>` | Existing CLI coverage is ordinary persistence, not mid-turn/crash/exclusion evidence; its `--allow-effects` is a fixture shortcut, not product policy |
| Interpreter `5de9203`, `crates/etas_interpreter/src/driver/dispatch/memory.rs` | Policy checked at the Memory boundary; conflicts become a conflict signal and versions are recorded internally | Public `get` returns the value, not a public `(value, version)` pair; do not invent a version-reading API |

These inspections occurred while ENG was migrating the normal cache. The previously accepted runtime remains identified by ETAS-010; observed merged source does not itself approve ETAS-011. No new runtime test is claimed by this documentation delivery.

### D. Reuse Session/Conversation with bounded Nomo metadata

Preferred direction for the separately authorized validation package, not final selection or implementation authority. Reuse generic history/context storage and evaluate a compact typed Memory catalog/ledger. Validate source-accessible append evidence, bounded payloads, commit ordering and conservative recovery before replacing the historical single-record protocol. Sharing a database path does not make two Host calls atomic. If a safe composition cannot be expressed, return the concrete boundary decision to TL/PO without a hidden runtime helper.

## Decision

All behavior below is **planned**, unless explicitly identified above as observed. The ETAS-012 reconciliation and option D supersede the earlier single-record/numeric-version candidate assumptions; the historical protocol below retains the required intent/outcome and refusal invariants, not an implementation-ready schema. This ADR remains Proposed until its verification gates pass.

### 1. System and module boundaries

```text
User / stdin
    -> CLI + ordered line renderer
    -> serial Nomo controller -> session store + budget ledger
                             -> exact-request approval gate
                             -> fixed typed tool/model dispatcher
                                  -> Etas runtime policy / Host boundary
                                       -> workspace File
                                       -> isolated Command worker (required; not implemented)
                                       -> constrained model transport
Session store -> Etas Memory -> trusted local SQLite state
```

There is one active turn and at most one external operation per workspace. Model output, workspace text and restored session text are data, never executable Etas, policy or authority. Only fixed dispatcher branches can reach Host operations. Session state and approval handles are not exposed as model tools. Tools return typed bounded outcomes to the controller; they do not independently update the session, print unordered completion, or start another operation.

The Linux-first container and model gateway boundaries remain those of ADR-0005/0007. The default path stays offline; model integration uses only the approved constrained transport. The October 23 amendment admits bounded synchronous main-agent/subagent runtime interaction while preserving serial external-operation ownership and shared budgets. Arbitrary network, plugins, unbounded/parallel agent orchestration, raw/full-screen terminal mode and uncontrolled background commands remain outside this first slice; the former blanket exclusion is not a ban on its explicitly admitted serial child.

### 2. Storage location, atomic unit and limits

- Use a dedicated typed region, `nomo_sessions_v1`, with a `Workspaces` store. Its value is one `WorkspaceRecord`; key selection comes from the trusted workspace binding, never from model output. The record contains schema, record generation, next session ordinal, bounded session envelopes, and ownership metadata. Catalog order and session changes commit in the same row.
- The SQLite database lives in a persistent, user-owned Nomo state directory outside the tool-visible workspace. Container removal must not remove it. Require restrictive directory/file permissions (0700/0600 on Linux) and equivalent protection for WAL/SHM/lock artifacts. The trusted launch configuration chooses the path; a model/tool cannot override `ETAS_HOST_MEMORY` or inspect the state mount.
- Ordinary command environment clearing is insufficient if a command can read a mounted state database. Storage visibility and ownership must be proved with the command boundary under ARCH-001-S1/ENV-003. Do not assume File Host root confinement protects SQLite: the SQLite client opens its separately configured ambient path.
- Draft fixed ceilings: 8 retained sessions per workspace, 512 KiB serialized envelope per session, 8 MiB serialized workspace record including encoding overhead, 1,024 retained events and 256 operation records per session, 16 KiB per persisted textual field. These are ceilings, not target allocations. Validate before write and before allocating unbounded decoded input; reject oversized/corrupt state. Actual encoded sizes, not character counts, govern limits.
- Never silently evict a session, completed-effect identity or uncertain operation to make room. At a cap, stop before the next effect and give a clear capacity diagnostic. A future approved cleanup/reset may free space; this draft does not add automatic deletion or migration. Preserve enough headroom for the reserved operation's terminal/error record before dispatch; use bounded terminal summaries, not unbounded output.
- Initial record creation uses conflict-detecting `insert`; updates use `put_versioned`, never unconditional `put`, `upsert`, `clear` or delete/recreate. Under the current value-only public `get`, the S1 fixture candidate uses `record_generation == SQLite row version`: insert generation 1; each CAS expects the old decimal generation and stores old + 1. This is deliberately SQLite-specific; version exhaustion or any violated invariant fails closed, and no other writer or deletion/reinsertion is allowed. S2 now prefers an actual version-returning read/write acknowledgement contract, separating backend versions from application generations. That API is proposed, not available; the fixture invariant is not approval to implement production storage before the remaining contracts pass.
- A CAS conflict/busy/storage error never becomes an unconditional retry. Re-read and validate for diagnosis; no new external effect may follow an unacknowledged commit. All Memory requests use bounded waits/retries, with no automatic application replay. Reserve a small bounded finalization allowance separate from exhausted model/command allowance; inability to persist still leaves durable intent for conservative recovery.
- A single record is the application commit unit; it is not a distributed transaction. P0 claims process-interruption recovery only after testing. WAL alone is not a power-loss/fsync guarantee. Record effective durability settings and power-loss limitations explicitly; do not weaken an approved acceptance criterion by changing terminology.

### 3. Session envelope and validation

| Field group | Required content and invariant |
|---|---|
| Identity/version | `schema_version=1`, opaque stable session ID, monotonically allocated creation ordinal, session generation; never derive identity solely from a timestamp or model response |
| Workspace binding | Canonical root locator plus trusted stable filesystem/root identity and identity format; compare to a freshly acquired current root before loading for use or issuing workspace actions |
| Transcript | Strictly increasing event sequence, role/kind, turn/operation references, redacted bounded content and truncation flags; provider-independent records only |
| Operation ledger | Non-reused operation ID, turn ID, action class, canonical request identity, dispatch generation, state, bounded terminal result, associated event range and reservation; no outstanding operation omitted |
| Budget ledger | Initial/current effective limits, cumulative consumed and reserved steps/model attempts/tokens/cost/command time, unit and estimation flags, elapsed-time accounting/deadline policy |
| Lifecycle | `ready`, `running`, `interrupted`, `completed`, `cancelled` or `failed`, with bounded reason; committed generation and any unresolved operation reference |
| Authority history | Redacted decision event and policy fingerprint only; no usable approval token, secret, grant or restored callback |

The workspace record also carries owner/fencing metadata, but a saved owner ID is not evidence that the owner died. State validation checks types/ranges, uniqueness, reference integrity, sequence/generation ordering, nonnegative monotonic budgets, operation/event consistency and all limits. SQLite transactional integrity does not imply semantic validity or protection from a same-user database editor.

A root path string, lexical prefix, repository remote/commit or a marker editable by a workspace command is insufficient identity. The adapter must obtain trusted root identity (including the limits of device/inode reuse and filesystem portability) and compare it under the current retained-root boundary. If the required cross-process identity is not source-accessible, this is an unresolved architecture gate, not permission to substitute path equality. Moved, replaced, missing or mismatched roots refuse resume; P0 has no rebind/migration feature. ETAS-011's checkpoint path reacquisition does not satisfy this requirement.

### 4. Commit and dispatch protocol

1. Acquire exclusive workspace execution ownership and validate the current record, workspace, policy and budgets. A second process must fail closed while the first could still issue effects; SQLite writer serialization/CAS alone is not a lifetime execution lock.
2. Construct a typed operation and canonical identity from action, validated root-relative target or program/argv/cwd/explicit environment, input digest, current workspace, turn and policy generation. Redact persisted material; keep secret-bearing execution values and single-use authorization only in memory. Check limits and obtain current approval if required. Approval rejection is a bounded committed event with no dispatch.
3. Atomically commit **intent**: allocate operation ID, reserve maximum allowed budget and result space, append ordered intent event, set the operation to `pending` and lifecycle to `running`. Wait for acknowledged storage success. Consume the exact-request single-use approval immediately before the sole matching dispatch. Any changed argument, authority, owner or workspace invalidates it.
4. Execute once through current Etas policy and the selected Host. No hidden tool/model retries. Runtime grants are an upper bound; the Nomo gate supplies per-operation request binding missing from action-only grants. Model output cannot bypass this gate. Do not set blanket `--allow-effects` for product execution.
5. Atomically commit **outcome**: matching terminal result, transcript/event sequence, settled cumulative budget, cleared reservation where justified, lifecycle and session generation. Only after acknowledged success render it as committed and permit the next model/tool operation. A read/model result is also committed before it can drive a write/command.

`pending` means **may have executed**, even if the crash actually preceded dispatch. On uncertain dispatch, crash, cancellation without complete ownership cleanup, or lost commit acknowledgement, retain/recover it as `interrupted/unknown`; never infer success, failure or safe retry from missing output. A nonzero command exit can still have written files. Treat an ambiguous Host error as unknown, not as proof of no effect. If re-read proves that the exact terminal generation committed, use it; otherwise stop.

Once all owned activity is proved stopped, recovery may record a user's explicit choice to abandon/acknowledge the uncertain result or request a new attempt. A new attempt gets a new operation ID, budget check and approval and clearly warns that the prior attempt may have taken effect. It is not automatic replay. Completed operations supply saved outcomes and are never re-executed during restoration.

### 5. Restart and latest selection

Start a fresh Nomo/Etas invocation and reconstruct the controller from the last valid committed application record. **No raw Etas checkpoint is persisted or resumed by P0 Nomo.** Resume means continuation from saved application history, not restoring a model stream, stack frame or CLI checkpoint. A failed/incomplete model call is not resumed invisibly; any new call consumes a new explicit attempt/reservation.

Resume by ID requires a matching current workspace and supported envelope schema. `latest` selects the highest creation ordinal among supported sessions for that validated workspace, with explicit reporting of known unsupported envelopes. Validate the whole bounded workspace record first: malformed/unreadable state is an error, not evidence that an older session should be selected. A structurally valid unsupported envelope can be skipped only using validated outer catalog metadata; if safe bounded decoding of it is unavailable, refuse rather than guess. An incompatible workspace-record schema refuses outright. Never silently restore an older generation or backup after corruption; unknown operations in a selected session require resolution.

Acquire new authority from current policy. Never restore pending approval, runtime grants or secret credentials. Session limits cannot be widened by resume: effective cumulative caps are the minimum of saved and current policy caps. Retain unknown reservations conservatively; where actual usage is unavailable, charge the reserved bound and stop when it is exhausted. If a safe reservation cannot be calculated, refuse dispatch. Context truncation must not delete operation identity or reset budget consumption. Reconstruct model requests from the redacted provider-independent transcript, not opaque provider IDs or hidden state.

### 6. Authority, data and terminal contract

| Boundary | Authority and data rule | Refusal/failure rule |
|---|---|---|
| Session Memory | Controller-only region read/write, trusted state path; never available through a model tool | Commit/validation failure stops dispatch; no fallback to in-memory-only operation |
| Console | Line input/output, one controller-owned input route, ordered session/operation labels | Nomo approval accepts explicit `y`/`yes` case-insensitively after trimming; blank/`n`/`no`/EOF/other input denies; upstream prompt is not reused as the Nomo contract |
| File read/search | Narrow read/list authority for current retained workspace root; bounded results | Denied/out-of-root paths stop before effect; resumed root is revalidated |
| File modification | Narrow write authority plus exact current user approval; no grant from historical approval | Intent first; uncertain mutation blocks continuation; no automatic rollback/replay |
| Command | Allowlisted program and arguments, retained cwd, explicit sanitized environment/stdin, bounded output/time, contained children | Reject uncontrolled background/process escape; default deny beyond current capability; nonzero exit is not proof of no mutation |
| Model | Named provider/model, bounded attempt and response, deterministic stub or approved constrained transport | No automatic retry, no state/credential access from generated requests; timeout/partial reply becomes bounded failure/unknown usage |

Command argv, cwd and input are checked by the Nomo request gate, not inferred to be bound by an Etas action grant. A trusted fixed dispatcher may run within one invocation with minimum upper-bound grants, but every new operation still requires a fresh matching Nomo decision. Missing/denied runtime authority cannot be overridden by Nomo approval. Read-only actions may use current preauthorization; writes/commands requiring consent default deny in non-TTY mode, with no hidden prompt wait.

Use typed allowlisted persistence fields, credential/key redaction, size limits and diagnostic sanitization **before** both storage and display/trace output. Do not persist full environment, authorization headers, raw provider payloads, unfiltered command output, execution locals or raw checkpoints. Source excerpts/user/model text remain untrusted and need the same redaction path; trace redaction is not a substitute, and heuristic redaction must not be represented as proof that arbitrary secrets are recognized. Test seeded secret values at every boundary. Persist request identities using a suitable canonical digest, not an unredacted copy or a small non-cryptographic fingerprint claimed to be tamper protection.

Interactive mode prints stable session/resume hints and ordered role/tool/error lines and supports help/exit. Ctrl-C cancels the active turn, stops/drains its owned activity, records known versus unknown outcomes, and returns to the prompt only after the stop/commit boundary is safe. Otherwise fail closed with a resume hint. Do not render an uncommitted result as completed. SIGKILL or raw Etas CLI exit is not a passing graceful-cancellation test. EOF with no operation ends cleanly; non-TTY is deterministic one-shot with no cursor escapes and no interactive approval wait. A resumed turn never consumes stale approval input from a prior cancelled turn. Source-accessible cancellation/ownership hooks still require bounded evidence before implementation approval.

### 7. Failure model and test seams

- Compile/type/interpret failure: no next dispatch; preserve the last valid record and classify any already-dispatched operation conservatively.
- Model/Host deadline, output overflow, quota or cancellation: return bounded typed outcome only when known, retain uncertain usage/effects, stop children before allowing another turn.
- Database full/read-only/busy/corrupt, incompatible schema or redaction/encoding failure: no subsequent effect; preserve last acknowledged state and report bounded diagnostics.
- Missing/replaced workspace or changed policy: refuse use of restored authority/data for new actions; no automatic rebinding or widening.
- Test pure reducers/validators separately from Memory, Console, Model, File and Command adapters. Deterministic stubs/fakes exercise failures; real Etas/SQLite, pipe/PTY and container tests validate the seams. Fake atomicity, a watchdog kill, or Rust Host-only tests cannot substitute for source-level application reachability.

### 8. Module budget

ETAS-012 responsibility-based planning replaces the earlier module breakdown and bundled extension estimate. These are not measured implementation sizes or approved implementation envelopes. The detailed low/high ranges and assumptions are in report TL-5; no quality-counting policy changes are made here.

| Planned module | Responsibility | Product SLOC ceiling |
|---|---|---:|
| CLI/line UI | Arguments, rendering, help/exit, approval-input association | 900 |
| Session metadata/recovery | Catalog, operation ledger and composition with generic Session history | 1,500 |
| Ownership/binding policy | Application exclusivity, workspace validation and takeover decisions | 900 |
| Agent controller | Serial reducer, turn lifecycle and dispatch ordering | 950 |
| Budget | Reservation, settlement and cumulative continuity | 500 |
| Model/context | Provider-independent mapping, stub seam and caller context/redaction policy | 750 |
| Read tools | Read/list/search and bounded outcome mapping | 800 |
| Write tools | Validated edits and outcome classification | 800 |
| Command/authority | Exact request approval and generic Host integration | 900 |
| Shared config/codec/trace | Validation, canonical identity and bounded diagnostics | 900 |
| **Allocated** | | **8,900** |
| **Unallocated contingency** | TL-controlled; not permission to cross warning/freeze gates | **1,100** |
| **Total** | | **10,000** |

Application estimate: 6,100–8,900 Etas lines. A possible 0–700-line runtime/launcher bridge is separately visible, counted and unapproved, not omitted as deployment scripting. If needed, it would draw from existing contingency and produce an illustrative inclusive maximum of 9,600, triggering the 9,000 freeze. Non-Etas runtime work first needs PO's explicit ADR; a larger backend/identity requirement invalidates this estimate and demands replanning. The language, source-entry and platform feasibility conditions remain open, so these ranges do not prove that P0 fits.

Shared code is counted once by responsibility; all handwritten product runtime helpers count regardless of directory or language. Gateway or launcher behavior becoming required product logic must be classified by function, not excluded as a script. Product behavior remains Etas; a non-Etas runtime addition needs a PO-approved ADR. Existing engineering/test/reproduction reports remain separate from this prospective allocation. This delivery adds documentation only: product/test/example/script SLOC delta is zero. The existing 8,000 review and 9,000 freeze triggers remain effective; aim below 9,000. TL/QA must pin and confirm the counting implementation before product implementation, without redefining the PO-owned counting policy.

## Consequences

### Benefits

One authority for application progress, one bounded atomic storage unit, no raw checkpoint compatibility/secrecy dependency, explicit conservative treatment of external effects, and increased session budget without increasing the total cap.

### Costs and Risks

Whole-workspace record writes trade throughput for a small serial P0 design. SQLite-specific generation/CAS assumptions, bounded decoding, durable root identity, state isolation, lifetime ownership and cancellation are unproven integration conditions. Hard caps can stop long sessions. Redacted history may lose information needed for an exact continuation. Recovery cannot provide exactly-once arbitrary commands and must involve the user for uncertain outcomes.

### Follow-up Actions and Owners

- ENG-AGENT: FOUNDATION-001/002 and MODEL-001 code/deterministic review are complete. ETAS-013 is Ready under approved D-09 and the ETAS-015 source/plan review. Verify the actual isolated setup before tests; preserve normal bootstrap/lock/cache and original databases. This does not implement this ADR's storage protocol.
- TL: ETAS-012 semantic/API/platform review, ENG map reconciliation and responsibility-based estimates are delivered in the joint report. Review any eventual merge deltas and authorized validation results before normal migration or product architecture admission; no final acceptance is inferred.
- QA-REL after appointment: validate ENV-003, required feasibility boundaries, and QA-001's deterministic session/terminal/failure matrix, preserving independent evidence.
- PM: ETAS-012/015 reviews are closed and D-09 is recorded approved. Track the released ETAS-013 isolated setup/execution and independent acceptance; preserve GOV-006, QA/ENV and M1/final approval gates. Do not equate planning closure or upstream CI with Nomo runtime acceptance.

## Verification and Reversal Criteria

Final acceptance requires the source-level ARCH-001-S1 results, TL acceptance of ETAS-011's normal merged graph (including File errors, cwd and checkpoint reacquisition), ENV-003, required ETAS-002..008/010/011 independent validation, and a reconciled QA-001 matrix. Minimum cases: save before long-lived process exit; restart after each intent/effect/outcome boundary; lost commit acknowledgement; two live writers; stopped versus live owner; corrupt/oversized/incompatible state; same-path root replacement; no old-generation fallback; no restored grant; monotonic consumed/reserved budgets; seeded-secret exclusion; line `y/N`, EOF, non-TTY and graceful cancellation without orphan activity.

If typed CAS, exclusive ownership, identity, bounded decoding or state isolation cannot be reached safely from Etas without unapproved non-Etas runtime logic, do not silently implement option B or weaken invariants. ENG records evidence; TL revises this Proposed ADR and gives a concrete liaison/PO handoff as applicable. If SLOC cannot fit, reduce internal complexity within scope or obtain a PO decision. Only after the open evidence gates are satisfied may the ADR become Accepted and ARCH-001 proceed to PM closure.

## PM Execution Handoff — ETAS-013 Partial Delivery

The [engineering handoff](../etas/ETAS-013_ISOLATED_VALIDATION.md) records isolated graph/build and first per-layer execution evidence. TL owns independent assessment of the constructor/cache observations, remaining SQLITE_FULL coverage and platform-blocked positives; PM does not accept architecture or change the technical proposal from owner results. Actual source storage/lifecycle results do not prove Nomo cross-store recovery, post-cancel persistence, ownership or native-Linux deployment. The accepted product graph is unchanged; no new implementation or migration authority follows.

# Architecture Documents

- Status: In progress; D-10 permits foundation coding alongside M1; ETAS-012 assessment PM-closed; D-09/ETAS-013 isolated validation pending; ADR/contract/QA/ENV acceptance remains open

[D-10 / FOUNDATION-001](../agent/M2_FOUNDATION_IMPLEMENTATION.md) starts configuration, a stub serial loop, fake-tool dispatch and basic line I/O on the accepted graph. This does not require final ADR-0008 approval and does not approve its durable storage or cancellation contracts. Earlier implementation holds apply only outside this bounded exception.

FOUNDATION-001 is now closed. The next assigned [FOUNDATION-002 slice](../agent/FOUNDATION-002_IN_MEMORY_CONVERSATION.md) adds bounded in-memory history and cumulative invocation accounting on the same Console/stub graph; no durable schema or candidate integration is approved by that continuation.
- Owner: Technical Lead (TL)
- Approver: Technical Lead
- Last updated: 2026-10-24

The technical team maintains this directory. The Project Manager ensures traceability among architecture deliverables, ADRs, milestones, and the project-document index but does not write or approve technical implementation.

## Current Deliverables

- [SOURCE-LAYOUT-001 — responsibility directories](SOFTWARE_DESIGN_PRINCIPLES.md#source-layout-001-responsibility-directories-and-module-direction): actual 38-file migration into eight domains, acyclic dependency direction and Etas namespace/authority rules. Source, active consumers and selected runtime/storage evidence are independently TL-accepted on 2026-10-26 and separately PM-committed in `f39f37e`; the next feature uses that base. Preserve the accepted compiler and shared dirty session work.
- [HARNESS-TOOL-001A — read-only child boundaries](SOFTWARE_DESIGN_PRINCIPLES.md#harness-tool-001a-accepted-read-only-child-boundaries): pure handoff/accounting contracts, effectful loop composition and outer CLI entry independently accepted and PM-committed in `6c65bb6` on 2026-10-26. Actual File-to-child-to-main consumption and bounded shared accounting pass; accepted product is2,565 SLOC /41 modules. The separately assigned002A Console slice owns subsequent multi-turn work.
- [HARNESS-TOOL-002A — bounded invocation and prior context](SOFTWARE_DESIGN_PRINCIPLES.md#harness-tool-002a-accepted-bounded-invocation-and-prior-context): independently accepted two-turn Console, structured cumulative accounting and validated prior data without old-tool replay. Actual pipe/PTY/Model/File proof passes; product is2,904 SLOC /44 modules. PM's separate feature commit remains.
- [HARNESS-001A — bounded serial runtime child](../agent/HARNESS_001A_SERIAL_DELEGATION.md#tl-independent-harness-001a-acceptance--2026-10-23): the first Nomo ETAS main-child-main component is implemented and independently accepted with 196 actual cases and +133 product SLOC. One synchronous offline stub/fake-echo child receives selected context and returns a checked result to parent consumption/shared settlement. This is product runtime evidence, not developer-agent delegation; concurrency, real-model selection, persistence/entry integration, broader Harness completion and PM commit remain separate. CLI-001A and prior feature closure remain independent.
- [Software Design Principles — SOLID](SOFTWARE_DESIGN_PRINCIPLES.md): mandatory SRP, OCP, LSP, ISP and DIP requirements for all new/changed product code, with explicit dependency-inversion rules, current storage-module boundaries and an engineer/TL review checklist. Applies through existing coding/review work, without a new start gate.
- [Linux Development and Acceptance Environment](ENVIRONMENT.md): proposed Ubuntu 26.04 LTS arm64 baseline, Docker boundary contract, local artifacts, and remaining native-Linux/QA gates.
- [ADR-0008 — Nomo-Owned Sessions and Serial Operation Boundaries](../decisions/ADR-0008-nomo-session-store-and-operation-boundaries.md): Proposed ARCH-001 draft covering system/modules, SQLite-backed typed session storage, application schema and commit protocol, workspace/authority/terminal failure boundaries, and 8,900 allocated + 1,100 contingency SLOC. It is not final approval or implementation authorization.
- [ARCH-001-S1 independent TL review](../etas/ARCH-001_S1_TL_REVIEW.md): bounded storage evidence accepted, full architecture admission refused; S1 feasibility is closed with unresolved contracts retained. [D-07](../agent/ARCH-001_ROUTE_DECISION.md) now authorizes the local ARCH-001-S2 Host/CLI extension assessment, not implementation or external submission. Original specification and evidence retain their limits.
- [ARCH-001-S2 joint Host/CLI assessment](../agent/ARCH-001_HOST_CLI_ASSESSMENT.md): historical assessment; subsequent TL responsibility correction and ETAS-012 supersede its bundled ownership, whole-workspace-row preference and estimates. S2 remains closed; ADR-0008 remains Proposed.
- [ETAS-012 joint readiness report](../agent/ETAS-012_LIFECYCLE_STORAGE_READINESS.md): assessment complete and PM-closed. Session reuse plus small Memory metadata is the validation direction; limits, source cancellation, composition, identity/ownership, SPEC and Docker conditions remain open. [D-09](../agent/ETAS-013_VALIDATION_DECISION.md) requests bounded post-merge validation only; no execution or normal migration is approved.

## Required M1 Deliverables

- System context: boundaries among the user, Nomo, the workspace, the model service, and the Etas runtime.
- Container/module view: responsibilities and dependency direction for the CLI and line terminal UX, durable session store, agent loop, model/context, workspace tools, command/approval, and config/trace areas.
- Effect/action and authority matrix: source-level capability declarations, runtime adapters, grants, and refusal behavior.
- Data and sensitive-information flow: task, prompt, source excerpts, secrets, command output, traces, persisted session records, and checkpoints.
- Failure model: model failures, Host Service failures, compile/interpret failures, corrupt or incompatible session state, workspace mismatch, interrupted or uncertain side effects, cancellation, orphan-process prevention, timeout, and budget exhaustion.
- Core SLOC module budget totaling no more than 10,000.
- Testability design: model stubs, Host fakes, fixtures, and end-to-end boundaries.

## Required Decision Topics

The technical team must resolve the following topics with architecture documentation and use ADRs where the decision is material or difficult to reverse:

- Durable-session representation, storage location, schema versioning, integrity validation, retention, and atomic checkpoint boundary.
- Workspace identity and binding rules for resume, including canonicalization and conservative handling of a moved, missing, or mismatched workspace.
- Side-effect ledger and recovery states for file writes and commands, including how completed, failed, cancelled, and outcome-unknown operations avoid automatic duplicate execution.
- Budget continuity across process restarts and the exact boundary at which step, model, command, and resource usage is committed.
- Approval semantics after resume, including invalidation of pending decisions and the prohibition on reusing historical approval for a new operation.
- Secret-redaction boundaries for persisted prompts, tool arguments/results, command output, diagnostics, and traces.
- Line-oriented TTY interaction contract: input loop, event rendering, synchronous default-deny approval, session/resume affordances, help/exit behavior, and `Ctrl-C` semantics.
- Non-TTY contract: deterministic one-shot input/output, absence of cursor-control sequences, and conservative handling when an operation would otherwise require interactive approval.
- Event-ordering and process-ownership model, including causal display/persistence order and cancellation without orphan child processes.

## Authoring Principles

- Make architectural decisions from evidence in the active project dependency setup; do not infer unimplemented behavior from Etas design documents.
- The MVP must not depend on AIR/FIR, the complete concurrency surface or protocol-state analysis. PO's October 23 corrected requirement includes bounded main-agent/subagent runtime interaction; [HARNESS-001A](../agent/HARNESS_001A_SERIAL_DELEGATION.md) now verifies the first synchronous offline component without requiring concurrency, not broader runtime integration. The older blanket multi-agent exclusion is superseded only for this pattern; unbounded swarms, arbitrary peer orchestration, parallel external operations and background/cross-session autonomy remain outside this slice. External coding-agent delegation is not product evidence.
- P0 terminal behavior is line-oriented and must retain a non-interactive mode; full-screen/raw-mode terminal control and rich TUI behavior are deferred.
- Diagrams and prose must distinguish `planned`, `claimed by upstream`, and `verified for Nomo`.
- Material, difficult-to-reverse, or cross-module choices require an [ADR](../decisions/README.md).
- Every workaround must link to an Etas defect, removal criteria, and its SLOC cost.

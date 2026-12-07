# ADR-0004: Include Reliable Local Session Resume and a Line-Oriented Terminal UI in P0

- Status: Accepted
- Date: 2026-09-03
- Owner: Project Manager (PM)
- Approver: Project Sponsor / Product Owner, through the explicit instruction dated 2026-09-03
- Related goals: G-01, G-02, G-03, G-04, G-07, G-08
- Related work items: ETAS-007, ETAS-008, UI-001, SESSION-001, SESSION-002, SESSION-003
- Related risks: R-05, R-11, R-12
- Supersedes / superseded by: none; replaces the corresponding exclusions and open question in the 2026-09-02 Proposed MVP baseline

## Context

The initial Proposed MVP baseline guaranteed only a process-local CLI session, left persistent session/checkpoint support undecided until M1, and excluded every form of TUI. That boundary omitted two usability properties expected of a minimal local Coding Agent: continuing a conversation after process restart and carrying out multiple turns through one understandable terminal interaction.

Etas currently claims Phase 1 support for sessions, checkpoints, and `etas resume`, but an interpreter checkpoint is not automatically a complete Nomo application session. Nomo must also reconcile its ordered transcript, completed tool outcomes, budgets, workspace identity, lifecycle state, and authority history. Etas standard I/O provides line-based input and string output, while its design explicitly places raw terminal mode outside the Etas MVP. Therefore, a line-oriented interaction is a bounded P0 addition, whereas a full-screen TUI would introduce disproportionate implementation and upstream capability risk.

## Decision Drivers

- Preserve the continuity expected from a useful Coding Agent after a local process exits.
- Prevent restart from duplicating side effects, restoring stale authority, or resetting budgets.
- Provide a usable multi-turn terminal experience without depending on unverified raw-terminal support.
- Keep the total handwritten core Etas product implementation within 10,000 SLOC.
- Make terminal and persistence behavior deterministic enough for automated acceptance testing.

## Options

### Option A: Retain one-shot CLI and process-local sessions

This has the smallest implementation surface but leaves ordinary local conversations non-resumable and makes the first release materially less useful as a Coding Agent.

### Option B: Add reliable local resume and a line-oriented interactive terminal UI

This adds bounded application-owned persistence and terminal interaction while retaining deterministic non-TTY behavior and avoiding raw-mode or full-screen dependencies.

### Option C: Add a full-screen rich TUI and advanced session management

This provides a broader interface but requires substantially more terminal control, state, testing, and likely Host Service or runtime work. It conflicts with the project's risk and SLOC constraints.

## Decision

Select Option B.

- P0 includes application-owned, durable local sessions with stable identifiers, resume by identifier, and selection of the latest compatible session for the current workspace.
- Persisted state is bounded, redacted, Provider-independent, schema-versioned, and bound to the intended workspace. It includes enough ordered conversation, completed tool outcome, lifecycle, and budget state to continue correctly.
- Persistence occurs atomically only at defined committed points. A completed side effect is never executed automatically a second time after resume. An operation interrupted with an uncertain outcome is marked accordingly and requires an explicit user decision before any retry.
- Corrupt, unsupported-schema, or workspace-mismatched state fails closed. Historical and pending approvals do not authorize a new operation after resume.
- P0 includes a minimal line-oriented interactive terminal UI with ordered user/Agent/tool/approval/error events, synchronous default-deny approval, session and resume guidance, minimal help/exit commands, and controlled cancellation.
- Non-TTY input and output retain deterministic one-shot behavior and do not wait on an interactive approval prompt.
- Raw terminal mode, alternate-screen or full-screen rendering, panels, mouse handling, complex key handling, embedded editing, rich Markdown/diff rendering, animation, and background refresh remain outside P0.
- Advanced persistence, including shared or branched sessions, cloud synchronization, long-term searchable memory, automatic replay of interrupted mutations, and migration across incompatible schemas, remains outside P0.
- The 10,000-SLOC hard limit does not change. The initial module allocation is rebalanced in `QUALITY_GATES.md`, and the TL must replace it with an evidence-based architecture budget during M1.

## Consequences

### Benefits

- The first release supports a practical multi-turn local workflow across process restarts.
- Resume behavior has explicit correctness rules for side effects, budgets, workspaces, approvals, corruption, and secrets.
- The terminal experience improves without binding the project to a terminal framework or unsupported raw-mode behavior.
- Persistence and terminal constraints create direct, testable pressure on the Etas language, interpreter, and Host Service boundaries.

### Costs and Risks

- M1 must distinguish Etas interpreter checkpoints from Nomo-owned session state and validate whether the two can be reconciled correctly.
- The project must define a small session schema, atomic persistence boundary, effect-completion record, and compatibility policy.
- Terminal cancellation, event ordering, TTY/non-TTY behavior, and child-process cleanup add acceptance and regression work.
- Adding both capabilities reduces the SLOC reserve available for later convenience features.

### Follow-up Actions and Owners

- TL and ENG-AGENT define the session, side-effect, budget, authority, terminal, event-ordering, and process-ownership architecture during M1.
- ENG-AGENT performs ETAS-007 and ETAS-008 before implementing UI-001 or SESSION-001 through SESSION-003.
- QA-REL defines deterministic terminal-mode and session-resume failure matrices and independently verifies A-07 and A-08.
- PM keeps Goals, MVP Scope, Roadmap, Backlog, Risks, Status, and Quality Gates synchronized with this decision.

## Verification and Reversal Criteria

The decision is verified when A-07 and A-08 pass, all durable-session and line-terminal release gates pass, and the product remains within the approved SLOC thresholds. Reconsider the implementation boundary if M1 shows that reliable resume or line interaction requires raw terminal control, an unbounded non-Etas runtime workaround, automatic replay of uncertain side effects, or a forecast beyond 10,000 core SLOC. Any reduction or expansion of the approved P0 behavior requires a new scope decision.

## Upstream References

- [Etas current status and checkpoint/resume commands](https://github.com/etas-project/etas)
- [Etas standard I/O and raw-terminal boundary](https://github.com/etas-project/etas/blob/main/docs/design/03-agents-tools-prompts-memory.md#24-standard-io)

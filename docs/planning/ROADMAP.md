# Roadmap and Milestones

- Status: Approved baseline v0.1
- Owner: Project Manager (PM)
- Approver: Project Sponsor / Product Owner (PO)
- Approval Date: 2026-09-03
- Technical Sign-off: Technical Lead active; QA/Release Lead required before M1 exit
- Last Updated: 2026-11-02
- Review Triggers: Staffing changes, milestone exit failure, a critical upstream blocker, or a scope change

## 1. Execution Model

Work runs as a continuous queue through milestones M0 to M5. The team pulls work only from the current milestone and activates the next milestone after the current exit criteria are satisfied or an explicit PO decision changes the sequence. Capacity affects queue throughput and work-in-progress limits, not a calendar commitment.

PO-approved D-10 (2026-09-10) activates FOUNDATION-001 alongside M1: configuration, a stub-driven serial loop, fake-tool dispatch and basic line I/O on the accepted ETAS-011 graph. Coding and TL review start without waiting for full M1/ARCH/QA closure or upstream candidate merges. See [the bounded implementation task](../agent/M2_FOUNDATION_IMPLEMENTATION.md). Full M2 persistence/resume acceptance and all milestone exit criteria remain unchanged; D-09 validation authority remains separate.

FOUNDATION-001/002 are closed; the text-model deterministic stage, bounded scripted read/search, session state/storage, normal fixed-graph adoption and ordinary Docker init/save/show are also accepted. These are delivered increments, not remaining implementation assignments. See the current queue below; full milestone exit criteria remain unchanged.

The operating model assumes one TL, one ENG-AGENT, and one QA-REL. Roles may be combined subject to the independent-review rules. TL and ENG-AGENT must be active before engineering feasibility work starts. QA-REL may be appointed during M1 but must be active before ENV-003, independent validation, or M1 exit. ETAS-LIAISON is an as-needed function assigned only when a probable upstream Issue needs preparation or tracking.

The PO appoints role holders. The PM records those appointments and assigns approved work items through the continuous queue; task assignment does not constitute appointment to a role seat.

## 2. Milestone Sequence

Bounded main/child Harness execution, checkpoint continuation, coherent session commands and the pure single-file edit proposal are independently accepted. Completed implementation/review/integration tasks are removed from the active queue. [Feature commits](../agent/FEATURE_COMMITS_2026-09-21.md) retain dated delivery evidence. These increments do not establish full milestone, live or QA acceptance.

[STATUS](STATUS.md) and [INITIAL_BACKLOG](INITIAL_BACKLOG.md) own the current coding priority, exact release decisions, role assignments and start/result observations. The next actual-file-write slice requires its recorded scoped PO release; do not infer it from completion of the pure component or reinstate all old ARCH/M1/QA work as a blanket coding gate. Use the latest verified compiler at each slice start, freeze it for that slice and retain ordinary resource limits. Primary synchronization and preserved legacy recovery follow [the local policy](../agent/PRIMARY_CHECKOUT_SYNC_2026-10-26.md).

### Earlier October 23 Assignment History — Superseded by the Queue Above

PO clarification, 2026-10-23: [bounded runtime subagent interaction in Nomo's ETAS Harness](../agent/HARNESS_SUBAGENT_REQUIREMENT.md) is the product requirement. The earlier development-subagent mandate in the dispatch/queue description below was PM's misunderstanding and is withdrawn. TL reconciles architecture and records a small runtime implementation increment while existing CLI code proceeds. This narrowly supersedes the old blanket multiple-agent exclusion, not the size limit or exclusions of unbounded/distributed/background execution; neither parser delivery nor development-agent delegation accepts this runtime feature.

October 23 dispatch update: both authorized Engineer/TL notices succeeded; new owner turns are active and ENG acknowledges isolated CLI coding/subagent start. Implementation, actual tests and acceptance are not inferred from activation; [dispatch evidence](../agent/CLI_001A_COMMAND_REQUESTS.md#start-authorization-and-actual-dispatch--2026-10-23) is separate from delivery.

Current queue (2026-10-23): fresh snapshots find no new ENG/TL delivery since October 8. PO requests faster coding and authorizes notices/multi-agent engineering. [CLI-001A](../agent/CLI_001A_COMMAND_REQUESTS.md) is Ready now: pure bounded CLI requests/line commands and actual Etas-focused tests, isolated on accepted `8faef8c` without changing the shared pending root. ENG delegates useful disjoint subtasks; TL supports concrete decisions and independently reviews. This component's source work/own reviewed commit need not wait for the old demo/restoration closure; actual test execution retains approved environment requirements. [Prior feature closure](../agent/NEXT_TASKS_SESSION_MODEL_VERIFICATION.md) stays separate: tag bug, original demo, verified VM 8-GiB restoration and complete final evidence/acceptance. Two named temporary audit paths are now unavailable; TL identifies an existing copy or minimum replacement proof without automatically reopening completed suites. Accepted product is 1,811 SLOC; shared pending product remains 2,358, not finally accepted/committed. No full M1/M2 exit, actual general resume, new runtime/image/VM scope or public action follows from this coding assignment.

### Milestone Baseline

PO decision 2026-11-02: the current inclusive Core maximum is 15,000 SLOC. Earlier milestone-specific 3,500/8,000/9,000 targets and the former 10,000 limit are historical planning figures, not current development gates. The current first-release queue prioritizes parallel Qwen integration, session persistence and editing.

| Order | Milestone | Primary Deliverables | Exit Criteria |
|---:|---|---|---|
| 1 | M0 Project Baseline | Goals, Scope, RACI, Roadmap, risks, quality gates, the Etas feedback process, and the canonical development platform | PO approves scope and the Linux/Docker baseline; TL and ENG-AGENT are active; every deferred decision has an Owner and a gate before the work that depends on it |
| 2 | M1 Etas Feasibility | Reproducible canonical Linux container environment, native-Linux smoke evidence, project manifest and lockfile, recorded current Etas CLI version, capability matrix, minimal spikes for application-owned session persistence and line-oriented terminal I/O, initial upstream Issue reproductions where needed, and architecture ADRs | Container isolation checks and the native-Linux smoke path pass; model/file/command/approval/trace paths have evidence in the managed project environment; checkpoint and application-state responsibilities are proven or bounded; the P0 line interface does not depend on raw terminal mode; blockers have an upstream Issue or an approved workaround with a removal condition |
| 3 | M2 Walking Skeleton | The shortest line-oriented CLI → durable session → model → read-only tool → persisted result → resumable final-response loop; model stub and foundational tests | A read-only session can be created, persisted, terminated, resumed by stable identifier or selected as the latest compatible session for the current workspace, and continued with correct ordering and budgets; the fixed model-stub path passes in interactive and non-interactive line modes; workspace boundaries are enforced; core SLOC ≤ 3,500 |
| 4 | M3 MVP Capabilities | File modification, command-based verification, approval, error recovery, context control, and reliable persistence around mutating actions | A-01 through A-08 pass; completed effects are never replayed after resume, interrupted effects are surfaced for an explicit user decision, and critical failures are diagnosable; core SLOC ≤ 8,000 |
| 5 | M4 Stabilization / RC | 10 benchmark tasks; PTY/non-TTY, session-corruption, resume-integrity, permission, and dependency/CLI compatibility regression; defect summary; and release candidate | Benchmark ≥ 8/10 with remaining failures accepted; resume cannot restore stale authority, cross workspace boundaries, exceed budgets, leak secrets, or replay completed effects; corrupted or incompatible sessions fail conservatively; no S0/S1; target SLOC ≤ 9,000, with the hard limit remaining 10,000 |
| 6 | M5 0.1 Release and Retrospective | Reproducible release, usage/limitations guidance, SLOC report, Etas improvement list, and retrospective | PO acceptance; every finding is closed, submitted upstream, or explicitly accepted; the next release scope is approved separately |

## 3. Milestone Details

### M0: Project Baseline

Establish only the goals, responsibilities, queue, quality controls, and feedback mechanism; do not implement product code. Later milestones remain inactive until M0 exits.

### M1: Etas Feasibility

This is a mandatory risk-reduction milestone. Using the current Etas CLI together with the project's normal manifest/lockfile dependency resolution, the technical team must validate each of the following:

- The canonical Linux container can be created and destroyed reproducibly and the same environment definition passes a clean native-Linux smoke path;
- The container runs non-root without privileged mode, broad host mounts, container-engine socket access, unintended host integration, or secret persistence, and applies the approved network, resource, signal, and writable-storage boundaries;
- Project paths for `etas check`, `etas check --phase1`, and `etas run`;
- Model invocation and secret injection;
- Workspace file reads, writes, and path boundaries;
- Command execution, timeouts, output limits, and exit codes;
- Authority, human approval, denial, and fail-closed behavior;
- Trace redaction and error diagnostics;
- The boundary between Etas checkpoint primitives and Nomo-owned durable session state, including transcript ordering, completed tool outcomes, budget state, workspace binding, schema compatibility, and committed persistence points;
- Stable session identification, current-workspace latest-compatible-session selection, process-restart resume, corrupted-state rejection, and prevention of completed-effect replay;
- Line-oriented terminal input/output, synchronous approval prompts, cancellation, and behavior when stdin/stdout are or are not attached to a terminal, without requiring raw terminal mode or full-screen control.

ENG-AGENT owns the runtime, Host Service, and authority spikes under TL direction. ETAS-LIAISON engages only when a suspected upstream issue needs reproduction, preparation, submission, and tracking. A repository revision is recorded only when required for that reproduction.

Any capability that “the specification claims is available” but that has not been verified in the managed project environment remains pending verification.

### M2: Walking Skeleton

Prioritize the read-only vertical loop and avoid prematurely implementing broad functionality. The skeleton includes the minimal line-oriented interactive terminal interface and an application-owned durable session envelope. It must create and persist a session, exit at a committed boundary, resume it by stable identifier or select the latest compatible session for the current workspace, and continue without losing transcript order or resetting budgets. Use a model stub for deterministic testing; use a real model only for integration acceptance. Full-screen layout, cursor addressing, mouse input, rich rendering, and an embedded editor remain deferred.

### M3: MVP

Add minimal modification and verification capabilities. Persist only at defined committed boundaries around effects. A completed write or command must have a durable completion record before later model progress is resumable; an effect interrupted with an unknown outcome is marked `interrupted` and requires an explicit user decision rather than automatic replay. Restored approvals are audit history only and never authorize a new action. Review affected effects/actions and report inclusive Core against the current 15,000 limit.

### M4: Stabilization

Freeze features and focus on regression, permissions, errors, compatibility, and documentation. Exercise line input/output through PTY and non-TTY paths, abrupt process termination at persistence boundaries, corrupted and incompatible session data, workspace mismatch, secret redaction, budget continuity, stale approval handling, and effect-replay prevention. Apart from S0/S1 fixes, do not accept a new P0 capability without PO approval.

### M5: Release and Retrospective

Release evidence must include the project manifest and lockfile, current Etas CLI version, build/test results, SLOC, known limitations, and an Etas feedback summary. The retrospective does not automatically authorize development of the next release.

## 4. Critical Dependencies

1. M0 exit requires approved scope, active TL and ENG-AGENT ownership, and an approved target platform/canonical container backend. QA-REL appointment is required before ENV-003 and M1 exit, the preferred model path is required before ETAS-003, and the license is required before further remote collaboration or release—not before local Etas feasibility work.
2. Full M2 integration/acceptance depends on M1 environment and Host Service evidence. D-10 permits the bounded foundation slice on the existing TL-accepted setup while those acceptance conditions remain open.
3. Durable session/resume integration depends on an approved ownership/schema decision and its required evidence. Basic line I/O and the in-memory stub loop may start under D-10 without waiting for storage approval; raw terminal support remains unnecessary.
4. M3 depends on ADR approval of the operating boundaries for workspace modification, command authority, persistence, and interrupted-effect recovery.
5. M4 depends on QA completing the benchmark-task definition, model-stub strategy, terminal-mode matrix, and resume-failure test plan before M2 exits.
6. An upstream blocking defect pauses the affected queue path and triggers a scope or workaround decision rather than being skipped through a substitute implementation written by the PM.

## 5. Progress Reporting Method

The PM updates `STATUS.md` whenever a work item changes the current milestone exit state, queue order, risk, decision, SLOC trend, or defect trend. Subjective completion percentages without acceptance evidence are not used.

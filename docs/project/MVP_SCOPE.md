# MVP Scope and Acceptance

- Status: Approved
- Owner: Project Manager (PM)
- Approver: Project Sponsor / Product Owner (PO)
- Approval Date: 2026-09-03
- Technical Sign-off: Technical Lead active; QA/Release Lead required before M1 exit
- Last Updated: 2026-10-29 — direct PO upstream bug-reporting policy incorporated; approved functional scope remains unchanged.
- Review Triggers: M1 feasibility conclusions, scope change requests, or the period before MVP acceptance

## 1. Target Users and Scenarios

The target user is a developer willing to use the experimental Etas toolchain in a local terminal. The user designates a workspace and submits a coding task in natural language; Nomo gathers context, modifies files, runs verification, and reports results within explicit permission boundaries.

## 2. P0 Functional Scope

| Capability | Minimum Requirement | Acceptance Focus |
|---|---|---|
| Line-oriented interactive terminal UI | Support multiple turns, present user/Agent/tool/approval/error events in order, provide synchronous `y/N` approval, show the session ID and resume hint, and cancel the active turn with `Ctrl-C` | Interaction remains understandable without full-screen terminal control; cancellation cleans up child processes; non-TTY input uses deterministic one-shot behavior |
| Local session persistence | Assign a stable session ID; support resume by ID and resume of the latest compatible session for the current workspace; persist bounded, redacted, Provider-independent conversation, completed-tool-result, budget, workspace-identity, and status data | Checkpoint atomically only at committed boundaries; never duplicate a completed side effect; require a user decision after an interrupted mutation; fail closed on corrupt, incompatible-schema, or mismatched-workspace state; prior approvals convey no authority after resume |
| Model invocation | Support one configured preferred Provider/protocol path | Secrets do not enter the repository, logs, or trace; failures are diagnosable |
| Agent loop | Allow the model to continue reasoning from tool results, subject to step/resource budgets | Stop predictably and explain the reason when a budget is reached |
| ETAS Harness subagents | Nomo's main agent delegates bounded tasks/context to runtime subagents and consumes returned messages/results | Actual ETAS main-to-child-to-main interaction with bounded resources and focused tests; development-agent delegation is not product evidence. Concrete first-slice bounds are owned by TL |
| Workspace context | Obtain the current directory, list/read files, and search text | Normalize paths and deny access outside the workspace by default |
| File modification | Generate and apply minimal, reviewable changes | Reject out-of-bounds paths; failures leave no partial writes or provide clear recovery information |
| Command execution | Run builds, tests, and read-only diagnostic commands in a controlled environment | Enforce timeouts, output limits, and exit codes; require approval for high-risk actions |
| Authority/approval | Have the runtime profile grant capabilities explicitly; after approval is denied, continue through an alternative path or terminate cleanly | An effect/action declaration is not authorization; missing capabilities fail closed |
| Errors and trace | Provide actionable information for model, tool, compiler, and interpreter failures | Redact trace data; correlate it with a session and defect reproduction |
| Configuration | Support minimal workspace, model, budget, and permission configuration | Do not commit local secrets or override configuration; use conservative defaults |

## 3. Explicit Exclusions from the First Release

- Unbounded multi-agent swarms or arbitrary peer-to-peer orchestration, parallel tool scheduling, background tasks, and cross-session autonomy. PO's October 23 clarification includes the bounded main-agent/subagent ETAS Harness pattern described above; it does not require complete concurrency support or remove unrelated exclusions.
- Full-screen or rich TUI behavior, including panels, mouse support, complex key handling, embedded editors, rich Markdown layout, syntax highlighting, diff browsers, animation, or background refresh.
- Advanced persistence such as branching or shared sessions, cloud synchronization, searchable long-term memory, automatic replay of interrupted mutations, or migration across incompatible state schemas.
- IDE/Web UI, browser automation, voice, or remote desktop.
- A plugin marketplace, MCP compatibility layer, or arbitrary third-party tool loading.
- A cloud control plane, remote workspaces, team collaboration, or an account system.
- Feature parity across multiple Providers, complex memory, vector search, or an automatic code-indexing service.
- External side effects such as Git commits, pushes, and PR creation as default P0 capabilities; these may be added in a later release through separate approval.
- Dependencies on Etas's complete concurrency support, protocol-state analysis, AIR, or FIR.

## 4. Core Acceptance Scenarios

### A-01 Repository Understanding

With read-only permissions, the Agent can locate a specified symbol or configuration, read the necessary files, and explain its conclusion with references to specific paths; it must not modify the workspace.

### A-02 Targeted Modification

When workspace writes are allowed, the Agent can identify the correct file for the task, produce a minimal change, and explain the modification; path traversal and symlink escapes must be rejected or handled correctly.

### A-03 Post-Change Verification

The Agent can run a specified test or check command and read its exit code and bounded output. On failure, it can make one correction based on the result or provide an actionable blocking report.

### A-04 Approval Denial

When a command, network access, or write outside the workspace requires elevated permission, the Agent requests approval. If the user denies it, the action must not execute, and the Agent can choose a lower-privilege alternative or terminate cleanly.

### A-05 Resource and Error Boundaries

If the model is unavailable, a tool returns an error, a command times out, output is excessive, or the Agent reaches its step budget, the session terminates in a controlled manner with a clear error and without leaking secrets.

### A-06 Etas Defect Feedback Loop

When an acceptance path fails because of Etas, the team can extract a minimal `.es` reproduction using the current Etas CLI and normal project dependency state, record a relevant revision only if the reproduction requires it, route the issue to the correct upstream repository, preserve the original legal pattern and affected acceptance blocker, report the bug upstream without a local compiler fix or design-changing avoidance, and convert it into regression validation after an official fix.

### A-07 Reliable Session Resume

After at least one completed model-to-tool interaction, the user can exit and resume the session by its stable ID or select the latest compatible session for the current workspace. The restored, bounded, redacted, Provider-independent state preserves event order, completed tool results, workspace identity, and budget consumption without repeating a completed side effect or allowing a restart to reset limits. A checkpoint interrupted during a mutating action requires an explicit user decision before any retry. Corrupt state, an unsupported schema, or a workspace mismatch fails closed, and approval history is shown only as history rather than reused as authority.

### A-08 Minimal Interactive Terminal UI

In a TTY, the user can complete multiple turns, observe user, Agent, tool, approval, and error events in order, answer a synchronous `y/N` approval request, see the session ID and resume hint, and use `Ctrl-C` to cancel the active turn without leaving uncontrolled child processes. With non-TTY input, the same executable completes a deterministic one-shot interaction without requiring terminal-control features.

## 5. Non-Functional Requirements

- **Least privilege**: By default, grant only the Host Services and authority required for the current scenario.
- **Reproducibility**: Manage ETAS and EDK/package dependencies through the normal project manifest and lockfile, and record the current Etas CLI version; tests must not depend on an uncontrolled moving dependency state.
- **Observability**: Key agent/tool/approval states are traceable, but logs and trace data must be redacted.
- **Session correctness**: Persist only bounded, redacted, Provider-independent state through atomic committed-boundary checkpoints; resumption must preserve consumed budgets and must not replay completed or ambiguous side effects automatically.
- **Maintainability**: Record core module boundaries and failure semantics in ADRs; no workaround whose removal condition has been met may remain silently in place.
- **Scale**: Follow the SLOC hard limit, budget, and reporting rules in the quality gates.
- **Accurate status**: A capability not verified against the current manifest/lockfile and Etas CLI environment may be described only as “Planned” or “Pending Verification.”

## 6. M1 Entry and Dependent Decision Gates

The PO must close the following product decision before M1 starts:

- The primary product and acceptance platform, including the canonical container backend if the platform is Linux-first through a macOS container host.

The remaining decisions are tied to the work that depends on them:

- The current P0 model integration target is the user's mainland China MiniMax M Plan account. Verify the applicable official endpoint, protocol and model before real-model integration; request the API key when authentication is needed. The earlier local `omlx` and Qwen decision in [ADR-0006](../decisions/ADR-0006-use-local-omlx-qwen35-9b-for-model-testing.md) remains historical context.
- Because the initial code commit has already been published, select the project license before any further remote repository collaboration, distribution, or release.
- Appoint QA-REL before ENV-003, independent acceptance work, or M1 exit. QA staffing does not block ETAS-001 or the start of M1 engineering work.

M1 must then validate or specify the following technical details:

- A local deterministic model substitute for the selected Provider/protocol path.
- Whether the Etas file-modification Host Service can reliably express patch application and atomic writes.
- The command-execution sandbox, approval granularity, timeout, and output limits.
- The session-state schema, storage location, retention limits, checkpoint boundaries, and compatibility policy that satisfy the approved P0 persistence requirements.
- The exact terminal event format and minimal command set that satisfy the approved line-oriented P0 interaction requirements.
- The fixtures, difficulty, and definition of consistent success for the 10 representative benchmark tasks.

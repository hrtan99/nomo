# Quality, SLOC, and Release Gates

- Status: Proposed
- Owner: QA / Release Lead (QA-REL)
- Approver: Tech Lead (TL)
- Scope/SLOC counting policy approval: Product Owner (PO)
- Last updated: 2026-11-02
- Review triggers: M1 operational-environment confirmation, reaching an SLOC threshold, a release candidate, or a change in the counting tool

## 1. Hard SLOC Constraint

### 1.1 Included

`Core Product SLOC` includes all source code that is handwritten by the project team, runs as part of Nomo, and implements product behavior:

- Etas `.es` product code under `src/`.
- Handwritten logic placed in another directory or written in another language must also be included if it is required for the product to run; moving files must not be used to evade counting.
- Conditionally compiled implementations and duplicate implementations of the same logic are counted according to their actual line counts.

Use physical SLOC: exclude blank lines and comment-only lines, while retaining lines that contain executable or declarative code. The counting script and its version must be pinned and confirmed by TL/QA through an ADR when implementation begins.

### 1.2 Excluded from the Hard Limit but Reported Separately

- Tests and fixtures under `tests/`.
- Examples and minimal Etas reproductions under `examples/` that do not participate in product execution.
- Documentation, data-only configuration, lockfiles, and licenses.
- Verifiably generated code, build artifacts, and vendored third-party dependencies.
- Engineering automation under `scripts/` that serves only build/CI/counting purposes. If a script carries product runtime behavior, move it into the included category.

Every report must also list raw physical line count, test SLOC, example/reproduction SLOC, engineering-script SLOC, and generated/dependency scale, preventing excluded categories from being used to conceal complexity.

### 1.3 Threshold Actions

| Core Product SLOC | Action |
|---:|---|
| `≤ 15,000` | Continue normal development and report inclusive Core and the increment for each product feature. Review architecture and correctness as needed. |
| `> 15,000` | Hard failure; the change must not be merged or released and cannot be exempted by changing the counting policy. |

The PO raised the maximum from 10,000 to 15,000 on 2026-11-02. The previous 8,000/9,000 threshold actions and feature freeze are superseded; counting rules are unchanged.

### 1.4 M1 Work-Allocation Budget

The following was the original 10,000-SLOC allocation and is historical, not an additional cap or a prerequisite to current P0 work:

| Area | Recommended Limit |
|---|---:|
| CLI and line terminal UX | 1,100 |
| Durable session | 600 |
| Agent orchestration and budgets | 1,900 |
| Model, prompt, and context | 1,300 |
| Workspace read/search | 1,200 |
| File modification | 1,000 |
| Commands, authority, and approval | 1,200 |
| Configuration, diagnostics, and trace | 900 |
| Integration reserve | 800 |
| **Total** | **10,000** |

## 2. Continuous Integration Gates

Minimum gates for a product PR:

1. `etas.toml`/`etas.lock` and the current Etas CLI/version match the operational environment recorded in `UPSTREAM_BASELINE.md`, with no unexpected dependency drift.
2. `etas check --all .` passes.
3. `etas check --phase1 .` passes, and the required Host Services and effects/actions are explainable.
4. Unit, integration, and affected end-to-end/regression tests pass.
5. Core Product SLOC and all excluded-category reports satisfy the thresholds.
6. Workspace-escape, approval-rejection, command-timeout, output-limit, secret/trace, durable-session, and terminal-mode checks pass where affected.
7. Documentation, ADRs, risks, the compatibility matrix, and Etas defect records are synchronized.

Until M1 is complete, the commands above are target gates. ENG-AGENT and TL must confirm the actual commands, parameters, and project layout using the project manifest/lockfile and current Etas CLI/version before marking them `Verified`.

PO-approved D-10 permits FOUNDATION-001 development and independent TL review before M1 exit. Apply checks and regressions to the behavior actually changed; unavailable persistence/resume, real-tool and active-turn cancellation paths must be explicit, not reported as passing. This bounded delivery may close after engineering evidence, TL review and PM synchronization without waiting for QA appointment. Independent QA and the complete session/terminal and milestone/release acceptance gates remain required for their respective outcomes. See [D-10 scope](../agent/M2_FOUNDATION_IMPLEMENTATION.md).

## 3. Test Layers

MODEL-001 is the next bounded implementation/review slice. Apply independent TL review, deterministic protocol/default-stub regressions and explicit context/output/accounting checks. The earlier fake-tool capacity proof does not establish bounds for model responses. Live smoke may use only the already approved model route after scoped TL admission; missing live prerequisites remain visible and cannot be recorded as a pass or full integration closure. This local development path does not waive independent QA or M1/M2/release acceptance.

FOUNDATION-002 continues the same bounded foundation review/closure path: engineering tests, independent TL code review and PM synchronization, without waiting for full M1/QA exit. It must cover the changed in-memory history and cumulative-budget behavior and retain affected FOUNDATION-001 regressions. This does not waive the durable-session, terminal, independent-QA or milestone/release acceptance gates.

| Layer | Purpose | Determinism Requirement |
|---|---|---|
| Unit | Pure functions, session state transitions, paths, event ordering, and budget boundaries | Fully deterministic; no access to a real model or network |
| Component | Model, file, command, approval, session-store, and terminal-adapter contracts | Use fakes/stubs; cover errors, rejection, timeout, corruption, interrupted effects, and large output |
| Integration | Coordination between the Phase 1 runtime profile and Host Services | Recorded manifest/lockfile, current Etas CLI/version, and local fixtures |
| End-to-end | User paths from CLI to final result | Model stub as the merge gate; real model for controlled verification |
| Etas regression | Upstream defect fixes and the project's actual scenarios | Preserve the minimal-reproduction identifier and the applicable upstream fix/release reference |
| Benchmark | Ten representative Coding Agent tasks | Pinned fixtures, scoring rules, budgets, and allowed retry count |

A real LLM must not be the sole PR merge signal. Protocol and state-machine logic must be verifiable with fixed transcripts/model stubs.

## 4. Durable Session Gates

- A completed model or tool boundary can be persisted and resumed by stable session ID, including ordered conversation/tool records, workspace binding, and the remaining cumulative budget.
- Resume refuses corrupt, truncated, unsupported-version, or workspace-mismatched state conservatively and reports an actionable diagnostic without executing a tool or mutating the workspace.
- Restarting or resuming cannot replenish a cumulative session budget or exceed any step, token, command, or resource limit.
- A completed side effect is recorded before a subsequent action can begin and is never automatically executed a second time after resume. An operation interrupted in an uncertain side-effect state is surfaced for explicit user resolution and is not replayed automatically.
- Pending approvals and approvals from earlier turns do not authorize a new operation after resume. The resumed agent must evaluate current policy and request fresh approval whenever the operation requires it.
- Persisted sessions, resume diagnostics, and session identifiers do not contain API keys, credentials, or unredacted secrets. Redaction tests cover prompts, tool arguments/results, command output, errors, and trace fields before persistence.
- Session-write failure is conservative: the agent does not claim a durable checkpoint that was not committed, and atomic replacement or an equivalent integrity mechanism prevents a partial record from being accepted as valid.

## 5. Line-Oriented Terminal UX Gates

- On a TTY, the CLI supports an ordered multi-turn line interaction, visible tool and approval events, synchronous default-deny approval, session identification, resume guidance, help/exit commands, and cancellation of the active turn.
- On non-TTY input or output, the CLI uses deterministic plain one-shot behavior, does not emit cursor-control/full-screen sequences, and never blocks waiting for an interactive approval prompt.
- User, agent, tool, approval, cancellation, error, and final events are emitted in causal order; the displayed order matches the order recorded in the durable session.
- Cancellation stops the active model/tool work, terminates owned command processes, reaches a stable session boundary, and leaves no orphan child process. Tests cover cancellation during model wait, command execution, and terminal input.
- P0 terminal behavior is line-oriented. Raw terminal mode, panels, mouse input, full-screen repainting, animation, embedded editors, and rich diff browsing are outside this gate.

## 6. Authority and Integrity Gates

- ENG-AGENT owns Runtime, Host Service, adapter, and authority implementation under TL technical direction and approval. The part-time ETAS-LIAISON has no implementation ownership and is engaged only for a minimal standalone upstream reproduction, Issue submission, and tracking when triage identifies a probable upstream defect.
- A runtime profile provides only the adapters and authority required by the current scenario; a source-code effect is not treated as authorization.
- The default workspace boundary is normalized; tests cover `..`, absolute paths, symbolic links, and race-condition risks.
- High-risk commands, writes outside the workspace, network access, and secret access require explicit policy; when policy is missing, fail closed.
- Commands must define timeout, output limits, exit-code handling, and cancellation behavior; they must not start uncontrolled background processes by default.
- API keys are referenced only by environment-variable name or an approved secret provider; they must not enter the repository, prompts, logs, traces, or fixtures.
- Traces/diagnostics are redacted before storage or upstream submission; private source code is limited to the minimum necessary excerpt.
- Treat any workspace-escape write, unauthorized execution, data corruption, or secret disclosure as S0 and stop the release.

## 7. Defect Severity and Release Admission

| Level | Definition | Gate |
|---|---|---|
| S0 | Data corruption, cross-boundary operation, credential exposure, or the entire toolchain being unusable | Stop affected development/release and escalate immediately |
| S1 | A P0 core path is blocked with no acceptable workaround | Prioritize ahead of lower-severity work; resolve before release or remove from scope |
| S2 | Functionality is impaired but a reasonable, controlled workaround exists | Address according to product impact or enter known limitations with TL/PO acceptance |
| S3 | Diagnostics, documentation, developer experience, or a non-critical enhancement | Add to the backlog; does not block release |

0.1 hard release gates:

- All P0 acceptance scenarios pass, and at least 8/10 benchmark tasks pass consistently.
- There are zero S0/S1 issues. Each S2 workaround has an Owner, risk, removal criteria, and linked issue: an Etas defect must link to its upstream Issue, and a `PROJECT` defect must link to its Nomo Issue.
- Core Product SLOC ≤ 15,000; the report shows no abuse of excluded categories.
- The recorded manifest/lockfile and current Etas CLI/version can reproduce the build, checks, tests, and demonstration in a clean environment.
- Authority, escape, rejection, secret, and trace regressions pass.
- Durable-session regressions cover successful resume, corrupt state, workspace mismatch, preserved budgets, non-replayed side effects, approval reset, and secret redaction.
- Terminal regressions cover TTY and non-TTY behavior, causal event order, cancellation, and absence of orphan command processes.
- Release notes list the Etas CLI/version and dependency state, known limitations, open defects, installation/run instructions, and rollback procedure.
- TL technical sign-off, QA-REL evidence sign-off, PM scope/documentation review, and PO product acceptance are complete.

## 8. Release Evidence Package

For every RC/release, retain: the Nomo release identifier or source package, `etas.toml`/`etas.lock`, current Etas CLI/version, relevant toolchain, OS/architecture, runtime profile fingerprint (without secrets), build/check/test commands and results, benchmark results, SLOC report, authority regressions, defect list, known limitations, and approval records. Include a specific upstream revision only when it was necessary for a documented defect reproduction or fix verification.

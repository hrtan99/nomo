# Project Goals and Charter

- Status: Approved
- Owner: Project Manager (PM)
- Approver: Project Sponsor / Product Owner (PO)
- Approval Date: 2026-09-03
- Last Updated: 2026-11-02 — PO raises inclusive Core maximum to 15,000 SLOC.
- Review Triggers: Scope changes, failed milestone exit, or a breaking change to the ETAS baseline

## 1. Project Mission

Deliver a minimal but usable, single-user, local CLI Coding Agent within a constraint of no more than **15,000 lines of inclusive core handwritten product code**. It should provide a line-oriented multi-turn terminal interaction, interact with a model in the context of a clearly defined workspace, read and search code, generate and apply changes, run commands within permission boundaries, continue reasoning from tool results, persist and reliably resume local sessions, and report verifiable outcomes.

The project also serves as a real-world validation environment for Etas. Language design gaps, frontend/compiler defects, interpreter/runtime defects, EDK/Host Service defects, and developer-experience issues discovered during development must be converted into upstream feedback that is reproducible, correctly assigned, and regression-testable.

## 2. Project Goals

| ID | Goal | Verifiable Outcome |
|---|---|---|
| G-01 | Establish the minimal Coding Agent loop | The full path—user task → model → tool → result → subsequent reasoning → final report—runs end to end |
| G-02 | Complete the core coding workflow | The Agent can read, search, modify, run verification, and report within the designated workspace |
| G-03 | Demonstrate Etas's permission and effect model | Capabilities such as files, commands, models, and network access are controlled by an explicit runtime profile and authority; high-risk actions can be denied and fail closed |
| G-04 | Keep the implementation minimal | Inclusive core hand-written product SLOC ≤ 15,000; tests, examples, and excluded items are reported separately without concealing product logic |
| G-05 | Establish an Etas feedback loop | Every Etas issue has the current Etas CLI version, a minimal reproduction, classification, Owner, upstream link, closure evidence, and a relevant revision only when the reproduction requires one |
| G-06 | Ensure reproducible development and validation | Use the project manifest and lockfile with the current Etas CLI version; builds, checks, tests, and benchmark scenarios can be executed reproducibly |
| G-07 | Provide reliable resumable local sessions | A stable session ID supports resume-by-ID and selection of the latest compatible session for the current workspace using bounded, redacted, Provider-independent state; checkpoints are atomic at committed boundaries, preserve budgets, never replay completed side effects, require a user decision for interrupted mutations, reject invalid or mismatched state, and do not carry approval authority forward |
| G-08 | Provide a minimal interactive terminal experience | A TTY supports ordered multi-turn events, synchronous `y/N` approval, session/resume guidance, and `Ctrl-C` cleanup, while non-TTY use remains deterministic and one-shot |
| G-09 | Use bounded subagent interaction in Nomo's ETAS Harness | The product main agent delegates task/context, receives child messages/results and consumes them in continued work; implementation stays within the 15,000-SLOC limit. Development-agent delegation is not product evidence |

## 3. Primary Deliverables

- A local CLI Coding Agent MVP written in Etas, with a minimal line-oriented interactive terminal UI and deterministic non-TTY one-shot mode.
- A bounded, redacted, Provider-independent local session store supporting stable IDs, atomic checkpoints, resume-by-ID, and selection of the latest compatible session for the current workspace.
- A reproducible Etas build-and-run baseline managed through the normal project manifest and lockfile, with the current Etas CLI version recorded.
- A set of automated tests, fixtures, and acceptance scenarios covering core user journeys.
- A least-privilege runtime profile, approval policy, and sensitive-information handling guidance.
- Architecture decision records, quality evidence, SLOC reports, and release notes.
- An Etas defect register, minimal reproductions, upstream Issue/fix links, and regression-validation results.

## 4. Success Criteria

The MVP/0.1 is successful only when all of the following conditions are met:

1. All P0 acceptance scenarios in [MVP Scope](MVP_SCOPE.md) pass; at least 8 of the agreed 10 representative Coding Agent benchmark tasks pass consistently, and the remaining failures have been attributed and accepted.
2. Inclusive core hand-written product code does not exceed 15,000 SLOC; the report also lists the size of tests, examples, scripts, and generated/dependency code.
3. Writes outside the workspace, unauthorized high-risk commands, and undeclared network access are all blocked in acceptance testing.
4. The manifest/lockfile-managed ETAS baseline and recorded Etas CLI version can build, pass static checks and Phase 1 readiness checks, run tests, and complete the demonstration in a clean environment.
5. No unaddressed S0/S1 product or ETAS-blocking defect remains at release; all known limitations are included in the release notes.
6. No discovered Etas issue exists only in chat or logs; every issue is entered into the register through the feedback process.
7. Session-resume acceptance proves that completed side effects are not duplicated, consumed budgets survive restart, interrupted mutations require a user decision, invalid or mismatched state fails closed, and historical approvals grant no resumed authority.
8. Terminal acceptance proves ordered multi-turn interaction, synchronous `y/N` approval, session/resume guidance, controlled `Ctrl-C` cancellation, and deterministic non-TTY one-shot behavior.

## 5. Constraints

- The core product implementation language is Etas, using `.es` source files.
- The project targets the Etas Phase 1 checked-HIR interpreter; AIR/FIR are not on the critical path for the first release.
- Etas is an experimental upstream dependency. The project uses its normal manifest and lockfile and records the current Etas CLI version; a repository revision is recorded only when needed to reproduce an upstream issue.
- The first release is not a production or high-assurance system and makes no production-readiness claim.
- The Project Manager does not write product code and does not substitute for the Technical Lead's approval of code correctness.
- Any non-Etas product logic introduced to work around an Etas defect requires an ADR, Product Owner approval, and an explicit removal condition.

## 6. Non-Goals for the First Release

- Fully reproducing Claude Code, Codex, or any other commercial product.
- A full-screen or rich TUI, IDE, Web UI, cloud hosting, or multi-user collaboration service; P0 includes only a line-oriented interactive terminal UI.
- Unbounded multi-agent swarms, autonomous background tasks, distributed scheduling, or full concurrency. PO's October 23 clarification includes bounded main-agent/subagent interaction inside Nomo's ETAS Harness; see [the corrected requirement](../agent/HARNESS_SUBAGENT_REQUIREMENT.md).
- An MCP/plugin ecosystem, vector database, complex RAG, or long-term knowledge base.
- Simultaneous support for many model Providers; the first release guarantees only one preferred integration path.
- Advanced persistence such as branching or shared sessions, cloud synchronization, searchable long-term memory, automatic replay of interrupted mutations, or migration across incompatible state schemas.
- Implementing AIR/FIR, complete protocol-state analysis, or the Etas compiler itself.
- Unverified cross-platform, performance, stability, or protection claims.

## 7. Key Assumptions

- The baseline team includes at least one Technical Lead, one Agent Engineer, and one QA/Release Lead; roles may be combined in a small team subject to independent-review rules. The Upstream Issue Liaison is an as-needed function assigned only when upstream reporting work exists.
- Etas's current models, files, commands, approvals, session, and trace Host Services can support at least the minimal loop validated in M1.
- The Product Owner confirms the target platform and active TL/ENG-AGENT ownership before M0 exit. QA-REL must be appointed before independent M1 validation and M1 exit; the preferred model path and license must be decided before the work that depends on them.

## 8. Scope Change Control

Any proposal that adds a P0 capability, changes the 15,000-SLOC limit or accounting rules, changes permission boundaries, or changes the milestone sequence must include an impact assessment covering scope, queue position, SLOC, and ETAS dependencies. The PM coordinates the review, and the PO approves it. The Technical Lead decides implementation choices through ADRs, but may not skip product-scope approval. The PO's 2026-11-02 decision raises the previous 10,000 limit to 15,000 without changing what is counted.

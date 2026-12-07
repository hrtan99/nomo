# Team Roles, Responsibilities, and RACI

- Status: Approved
- Owner: Project Manager (PM)
- Approver: Project Sponsor / Product Owner (PO)
- Approval Date: 2026-09-03
- Last Updated: 2026-10-27 — PO appoints the new Engineer chat; PM records the handoff.
- Review Triggers: Staffing changes, repeated role conflicts, or a milestone retrospective

## 1. Initial Staffing Register

Until actual names are available, work is managed through unique role seats. TL and ENG-AGENT must be active before M1 engineering work starts. QA-REL may be appointed during M1 but must be active before ENV-003, independent validation, or M1 exit.

| Seat | Current Assignee | Core Responsibilities | Does Not Own |
|---|---|---|---|
| Project Sponsor / Product Owner (PO) | Project user / name to be confirmed | Approve goals, scope, priorities, resources, and milestone acceptance | Routine task coordination or acting as a substitute for technical review |
| Project Manager / Documentation Lead (PM) | Codex (current) | Roadmap, continuous work queue, work breakdown, risk, status, cross-role coordination, and documentation governance | Product code, test code, or final approval of technical correctness |
| Technical Lead (TL) | Active role holder; identity to be recorded by PO | Architecture, module boundaries, durable-session and terminal contracts, runtime/Host/authority design, ADRs, SLOC budget, technical trade-offs, code review, and technical acceptance | Unilaterally expanding product scope |
| Agent Core Engineer (ENG-AGENT) | Engineer — local chat `01a17ce2-ab66-7eb2-bfae-b1d5512dad24`, explicitly appointed by PO on2026-10-27; current task handoff/start confirmed | Line-oriented terminal UX, durable sessions and resume, agent loop, model integration, context, runtime profiles, Host Services, authority/approval, tool orchestration, dependency configuration, and related tests | Final upstream ETAS disposition or final release approval |
| Upstream Issue Liaison function (ETAS-LIAISON) | Assigned per upstream Issue; no dedicated seat required | Reproduce suspected Etas issues, organize evidence, submit approved upstream Issues, and track responses and fixes | Runtime, Host Service, authority, architecture, product implementation, or dependency management |
| QA / Release Lead (QA-REL) | To be appointed | Test strategy, fixtures, end-to-end acceptance, regression, SLOC reports, and release evidence | Serving as the sole approver of their own product code |
| ETAS Upstream Maintainers (external) | etas-project | Semantic clarification, defect disposition, upstream fixes, and releases | This project's work queue or product acceptance |

## 2. Role Deliverables

### PO

- Approve Project Goals, MVP Scope, milestone order, and release acceptance.
- Resolve priority and resource conflicts, and accept or reject significant residual risks.
- Perform product acceptance against milestone exit criteria.

### PM

- Maintain the project charter, roadmap, status, risks, continuous work queue, work-item dependencies, and documentation index.
- Assign approved work items to PO-appointed role holders, record dependencies and acceptance evidence, and maintain queue state without appointing or removing personnel.
- Organize scope, milestone, risk, and release reviews, ensuring that conclusions are recorded in project documents.
- Oversee the completeness of the Etas defect register and the progress of upstream feedback.
- Report queue changes, blockers, and decision needs without substituting code contributions for resource coordination.

### TL

- Produce and approve the architecture, interfaces, durable-session semantics, terminal interaction contract, runtime/Host/authority design, failure model, and key ADRs.
- Allocate the 10,000-SLOC total budget across modules and lead simplification when thresholds are reached.
- Review product code, resume/idempotency behavior, terminal cancellation/process ownership, Etas workarounds, dependency changes, and cross-repository technical impact.
- Sign off on technical milestone exit criteria.

### ENG-AGENT

- Implement and test the CLI, line-oriented TTY/non-TTY behavior, durable session store and resume path, agent loop, model integration, runtime profiles, Host Services, authority/approval, and tool orchestration.
- Preserve budgets across resume, prevent automatic replay of completed or uncertain side effects, reset approval decisions appropriately, redact persisted secrets, and ensure cancellation leaves no orphan process.
- Maintain the project manifest and lockfile, record the current Etas CLI version, and validate dependency changes with the project test suite.
- Keep modules simple, and report SLOC increments and observable failures in each PR.
- Provide suspected upstream issues and project-context evidence to ETAS-LIAISON.

### ETAS-LIAISON

- Reproduce suspected Etas issues using the normal project environment and reduce them to independent minimal cases.
- Organize the expected/actual behavior, diagnostics, current Etas CLI version, environment, and a relevant revision only when the reproduction requires one.
- Prepare and submit upstream Issues after one recorded technical disposition, then track responses, fixes, and closure evidence. Do not request a duplicate TL review when the Issue remains within an accepted ADR or disposition; re-escalate only a material change.
- Return upstream status to PM, TL, ENG-AGENT, and QA-REL; the role does not implement runtime or product changes.

### QA-REL

- Define model stubs, unit/integration/end-to-end/regression strategies, and 10 representative benchmark tasks.
- Independently verify session resume, corruption handling, workspace binding, budget continuity, side-effect replay protection, approval reset, secret redaction, TTY/non-TTY behavior, event order, cancellation, and orphan-process cleanup.
- Maintain quality reports, SLOC reports, defect evidence, and release checklists.
- Independently verify permission boundaries, Etas fixes, and release candidates.

## 3. RACI

`R` means Responsible, `A` means Accountable, `C` means Consulted, and `I` means Informed. Each work item has exactly one accountable seat.

| Work Item | PO | PM | TL | ENG-AGENT | ETAS-LIAISON | QA-REL |
|---|---|---|---|---|---|---|
| Project goals and scope | A | R | C | I | I | C |
| Roadmap, status, and risk | C | A/R | C | C | C | C |
| Architecture and technical ADRs | I | C | A/R | C | I | C |
| Linux/container boundary model and backend recommendation | C | I | A/R | C | I | C |
| Product platform and canonical backend decision | A | R | C | I | I | C |
| Canonical container environment implementation | I | I | A | R | I | C |
| Container isolation and native-Linux verification | I | I | C | C | I | A/R |
| Agent core implementation | I | I | A | R | I | C |
| Durable session and resume implementation | I | I | A | R | I | C |
| Line-oriented terminal UX implementation | I | I | A | R | I | C |
| Runtime/Provider/permission integration | I | I | A | R | I | C |
| Manifest/lockfile and Etas CLI compatibility | I | I | A | R | I | C |
| SLOC budget and module control | I | C | A | R | I | C |
| Independent SLOC reporting | I | I | C | C | I | A/R |
| Test strategy and regression | I | C | C | C | I | A/R |
| Session and terminal acceptance evidence | I | C | C | C | I | A/R |
| Etas upstream Issue reproduction and submission | I | C | A | C | R | C |
| Etas register completeness | I | A/R | C | C | R | C |
| Release evidence and release candidate | I | C | C | C | I | A/R |
| Milestone/version acceptance | A | R | C | I | I | R |

## 4. Multiple-Role and Independence Rules

- In a small team, one person may hold multiple technical roles, subject to the independent-review rules.
- The PO alone appoints, combines, or removes role-seat holders. The PM records the decision and assigns approved tasks but does not appoint personnel or substitute task assignment for appointment.
- ETAS-LIAISON is an as-needed function, not a required permanent seat. TL assigns it when a probable upstream Issue exists, and it does not absorb runtime or product-engineering ownership.
- The PM may not create or modify product code or test implementation and may not also hold a product-coding role.
- The code author may not be the sole approver of that change.
- Release evidence must be independently reviewed by at least one of TL or QA-REL who was not a primary author.
- ETAS-LIAISON drafts and submits upstream bug reports after the technical disposition is recorded. A second submission review is not required unless reproduction or duplicate search materially changes the classification, severity, owner, expected behavior, workaround risk, or reporting path; high-impact bugs follow the upstream restricted-reporting path without operational details in public reports.

## 5. Defect Communication Rule

- Every role describes discovered problems as **software bugs** in task prompts, chat, reviews, status updates, registers, release notes, and upstream reports.
- Reports state the component, expected behavior, actual behavior, severity, evidence mode, impact, owner, fix condition, and regression result.
- Structured taxonomy values may remain in their fields, but prose does not introduce alternative labels for a software bug.
- Static-only bugs use reviewed call-chain evidence and optional mock-only regressions. An end-to-end reproducer is required only when PO and TL explicitly change the evidence mode.
- This wording rule changes communication, not prioritization, escalation, validation, or release gates.

## 6. Communication and Escalation

- Routine technical blocker: The Owner records it promptly in the status or risk register and notifies TL/PM.
- S0/S1 software bug, data loss, or risk to a milestone exit: Escalate immediately to TL, PM, and PO.
- Scope/resource conflict: PM provides options and impact; PO decides.
- Unclear specification or suspected Etas upstream defect: ETAS-LIAISON reproduces and organizes the issue, TL decides on technical treatment, ENG-AGENT owns any project implementation, and PM tracks the feedback loop to closure.

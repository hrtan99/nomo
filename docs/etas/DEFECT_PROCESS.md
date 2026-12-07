# Etas Defect Discovery and Feedback Process

- Status: Active under the PO's upstream reporting policy
- Owner: Project Manager (register completeness and routine publication decisions); part-time ETAS-LIAISON (upstream evidence and Issue coordination)
- Product technical accountability: ENG-AGENT / Tech Lead (TL)
- Technical reviewer: Tech Lead (TL); current scope authority: direct PO instruction
- Last updated: 2026-10-28
- Review triggers: first defect, an upstream process change, or a milestone retrospective

## 1. Purpose

Convert Etas issues discovered during Nomo development from "temporary chat/log entries" into engineering evidence that is reproducible, attributable, suitable for upstream submission, covered by regression tests, and formally closable. The quality of upstream feedback takes priority over quantity.

The [Upstream Software Bug Reporting Policy](../agent/UPSTREAM_BUG_REPORTING_POLICY.md), effective2026-10-28, supersedes conflicting earlier task releases and workaround approvals. Report a genuine ETAS compiler, interpreter or Host-adapter software bug upstream while preserving the original legal program and requirement. Do not fix the upstream implementation locally, build/adopt a patched derivative, or redesign application/tests merely to avoid the bug. Independent Nomo-owned fixes and reviewed adoption of an unmodified official upstream fix may proceed. Routine PM approval operates within this scope and cannot re-authorize the stopped routes.

All roles describe every discovered problem as a **software bug** in task prompts, chat, reviews, status updates, records, release notes, and upstream reports. Prose uses neutral engineering facts: affected component, expected behavior, actual behavior, severity, evidence mode, impact, owner, fix condition, and regression result. Structured taxonomy values remain available in their dedicated fields.

## 2. Scope and Classification

| Type | Classification Criteria | Preferred Upstream Repository |
|---|---|---|
| SPEC | Contradictory, ambiguous, or missing specification; implementation behavior is not necessarily incorrect | `etas` |
| LANG-GAP | Semantics required by a Coding Agent cannot be expressed reliably or concisely | `etas`, with the implementation repository linked where necessary |
| FRONTEND | Lexer/parser, AST/HIR, names, types/effects, or diagnostics | `etas-frontend` |
| INTERPRETER | Checked-HIR execution, handlers, state, trace/replay, or checkpoints | `etas-interpreter` |
| CORE-HOST | Shared types, Host contracts, authority, cache, or metadata | `etas-core` |
| CLI-PKG | CLI, driver, manifest, lock/package, or integration fixtures | `etas` |
| EDK | Agent integration packages, standard-package contracts, or package-level blockers | `etas-edk` |
| IDE-DX | LSP/editor issues | `etas-ide` |
| DOC-DX | Documentation, error messages, examples, or developer experience | Repository owned by the corresponding content owner |
| PROJECT | Reviewed evidence attributes the issue to Nomo | Do not submit upstream; convert to a Nomo issue |

If the specification does not define the expected behavior, classify the issue as `SPEC` or `LANG-GAP` first. Do not present a design proposal as an implementation bug.

### 2.1 Ownership Boundary

- ENG-AGENT owns Nomo Runtime, Host Service, adapter, and authority implementation, with TL responsible for technical direction and approval.
- ETAS-LIAISON is a part-time liaison role engaged only for a probable upstream issue. Its scope is limited to preparing retained evidence and any necessary approved minimization, searching for duplicates, submitting the upstream Issue, and tracking upstream responses. A reviewed static call chain may be sufficient without a fresh reproduction.
- ETAS-LIAISON does not own Nomo Runtime/Host/authority implementation, product fixes, or the general Etas development environment.
- ENG-AGENT/TL may analyze upstream source read-only for attribution. Their Nomo ownership does not authorize local upstream corrections, patched compiler routes or design avoidance under the current PO policy.

## 3. Identifier, Status, and Severity

Internal identifiers use `ETAS-NNNN`, incrementing from `ETAS-0001`.

```text
New
  → Needs Reproduction
  → Triaged
  → Upstream Ready
  → Submitted
  → Fix Available
  → Verified
  → Closed
```

Alternative statuses are `Project Bug`, `Duplicate`, `Cannot Reproduce`, `Accepted Limitation`, and `Mitigated`. Historical independently verified workaround records retain their existing `Mitigated` status and evidence; this is not authority to implement, expand or re-enable a workaround now. The stopped ETAS-0018 local derivative and ETAS-0019 design substitutions do not establish mitigation. No upstream issue is `Closed` until an official fix is available through the project's manifest/lockfile or current Etas CLI/version and regression verification is complete. Nomo-owned `PROJECT` fixes follow the product acceptance path below. `Submitted` requires an actual returned Issue URL/number; approval, a draft, an attempted request or an access error is insufficient.

| Severity | Criteria | Response Expectation |
|---|---|---|
| S0 | Data corruption, cross-boundary operation, credential exposure, or the entire toolchain being unusable | Stop affected work and escalate immediately; use the upstream restricted-reporting path |
| S1 | A P0 critical path is blocked with no acceptable workaround | Prioritize reproduction/classification ahead of lower-severity work and escalate to TL/PM/PO while the path remains blocked |
| S2 | Functionality is impaired or a scoped required behavior is blocked below S1 impact; a workaround is not required | Classify after active S0/S1 blockers and prepare upstream feedback; the severity does not authorize a new workaround |
| S3 | Diagnostics, documentation, developer experience, or a non-critical enhancement | Add to the backlog and prioritize by value |

## 4. Required Evidence for Every Record

- Internal identifier, title, type, severity, status, Owner, and affected milestone.
- Relevant `etas.toml`/`etas.lock` state, current Etas CLI/version, and OS/architecture; include the Rust version when relevant.
- A specific upstream revision only when it is genuinely necessary to reproduce, attribute, or verify this defect, including when a local upstream checkout is involved.
- Reuse an existing minimal standalone `.es` reproduction and its `etas.toml`/runtime profile when available. New minimization is needed only when the retained evidence cannot establish the finding and the work is within the approved scope.
- A precise reviewed static call chain, contract basis and retained diagnostics may replace a fresh or end-to-end reproducer when TL records that evidence disposition. Do not demand a new execution merely to satisfy the lifecycle label.
- The complete command executed from a clean state, its exit code, the expected result, and the actual result when runtime reproduction is part of the approved evidence path.
- The minimum necessary diagnostic, redacted trace, or checkpoint evidence.
- Specification basis; if the specification does not define the behavior, state explicitly that this is a design issue.
- Suspected owning repository and the attribution rationale.
- Impact on Nomo, the exact blocked original requirement and permitted next action; preserve any historical workaround/cost/removal facts without turning them into current implementation permission.
- Upstream Issue, applicable fix/release reference, Nomo regression test identifier, and verification result.

Place any approved reproduction code under `examples/repros/ETAS-NNNN/` and the record in [DEFECT_REGISTER.md](DEFECT_REGISTER.md), with bidirectional links when that reproduction exists. Static-only records link the reviewed chain and retained evidence instead. A minimal reproduction must not contain private business code, credentials, or unrelated logs.

## 5. Triage and Upstream Quality Gate

1. When an issue is discovered, the discoverer creates a `New` record and preserves the original command and environment.
2. ENG-AGENT and TL review the retained Nomo observations and source/contract evidence to distinguish a Nomo-owned problem, a supported configuration/API migration, or a probable upstream issue. Perform new reproduction only when necessary and approved. Nomo-owned corrections remain their implementation responsibility; an upstream attribution leads to reporting, not a local upstream patch or design substitution.
3. For a probable upstream issue, ETAS-LIAISON reuses the retained reproduction or TL-reviewed static call chain and diagnostics. No end-to-end reproducer is required for a recorded static disposition. Minimize only a material remaining evidence gap; otherwise do not repeat execution. If the finding cannot be established by either evidence path, record that gap and keep `Needs Reproduction`.
4. TL confirms the classification, severity, specification basis, ownership and evidence disposition once. A recorded TL disposition satisfies this gate; ETAS-LIAISON does not request a second unchanged approval. Keep existing severity classifications unless technical impact is reassessed; withdrawing workaround permission does not by itself change an S2 record to S1.
5. Mark the issue `Upstream Ready` only when all of the following conditions are met:
   - Retained reproducible evidence or a TL-reviewed precise static call chain establishes the finding; the recorded static path does not require fresh end-to-end execution.
   - The evidence/report isolates one issue and preserves the original legal pattern.
   - The expected and actual behavior and specification basis are clear.
   - Manifest/lockfile state, CLI/version, commands, and diagnostics are complete; a specific upstream revision is included only if necessary.
   - No secret, private content, or unrelated trace is included.
   - Potential duplicate issues have been searched.
6. PM approves the exact routine report/recipient under delegated authority; ETAS-LIAISON submits through an existing authorized route, records the returned Issue URL/number, and tracks upstream responses. Re-escalate to TL only when new evidence changes the approved technical attribution or content. No duplicate PO/unchanged TL confirmation is required. A connector-specific access failure does not establish that every authorized route is unavailable; inspect existing delivery access without changing credentials or permissions. Use the upstream restricted-reporting path for S0 bugs.
7. For an upstream software bug, report it and record the dependent original requirement as blocked. Do not design a workaround, modify upstream compiler/interpreter/Host code locally, qualify/adopt a patched derivative, or rewrite application/test structure merely to avoid the legal failing pattern. Preserve earlier artifacts and consumed counters. Continue independent Nomo-owned work, and consider an unmodified official fix through the normal reviewed adoption workflow. An ADR or routine PM/TL approval cannot override this direct PO restriction.

## 6. Fix, Acceptance, and Closure

### `Closed` (Fixed)

For upstream findings, the active fix route is reviewed adoption of an **unmodified official upstream fix**, followed by focused verification of the retained original legal pattern and affected behavior. Local patched derivatives and avoidance-only fixture passes do not satisfy fix, mitigation or product acceptance. Preserve historical successful observations within their actual scope without promoting them to current acceptance authority.

An issue may move from `Verified` to `Closed` only when all of the following conditions are met:

- The upstream fix is available through Nomo's intended manifest/lockfile or current approved Etas CLI/version. For a `PROJECT` issue, the Nomo fix is included in the intended product version.
- The retained original reproduction or legal pattern from the approved static evidence path has focused regression verification that distinguishes affected from fixed behavior; no unrelated new end-to-end campaign is implied.
- QA-REL has verified the fix in Nomo's actual affected scenario.
- The workaround has been removed. If a new independent issue appears, create a separate record and cross-link it.
- The defect register, operational environment record, risks, and release notes have been synchronized.

### `Accepted Limitation` (Not Fixed but Accepted)

Use this status only when PO explicitly decides that the behavior is outside the current scope or accepts its residual impact. The record must include the reason for acceptance, impact scope, approver/date, and re-review triggers, and it must appear in the release's known limitations. It must not be described as "fixed." If the project still depends on a workaround, keep the status as `Mitigated` until the workaround is removed or a separate scope decision is completed.

`Duplicate`, `Cannot Reproduce`, and `Accepted Limitation` records must retain their evidence, linked items, and approver. They must not be deleted directly and do not count as "closed as fixed."

## 7. Event-Driven Review

- Severity determines priority: S0/S1 events interrupt lower-severity work; S2/S3 remain ordered by product impact and available capacity.
- Review is triggered by discovery, severity or status change, new reproduction evidence, an upstream response, a dependency/CLI change, a fix becoming available, a milestone exit, or release-candidate preparation.
- PM reports material changes in new, submitted, fixed, verified, blocking, and unresolved issues at the corresponding project decision point; no calendar-based defect SLA is imposed.
- ENG-AGENT and QA-REL verify Nomo scenario and regression evidence at relevant milestone/release events. ETAS-LIAISON verifies the minimal upstream reproduction and tracks the upstream Issue only when that liaison scope applies.

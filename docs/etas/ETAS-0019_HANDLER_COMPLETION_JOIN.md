# ETAS-0019: Legal Handler Terminal Paths Become UnresolvedEffect

- Classification: FRONTEND.
- Severity/status: S2 / Verified, based on TL's actual original official006 regression acceptance for the completion-join defect. Whole E17 and formal closure remain open.
- Technical owners: Engineer / Tech Lead. Preferred upstream owner: `etas-frontend`.
- Discovered: 2026-10-28, during HARNESS-HANDLER-001 on selected normal005.
- Evidence mode: **static call-chain bug; no end-to-end reproducer required**. The retained application fixture already corroborates the rejection before Host execution. No additional reproduction or Model request is needed for attribution.
- Upstream Issue: [etas-frontend #15](https://github.com/etas-project/etas-frontend/issues/15), CLOSED/completed. Official merged implementation and local completion-join correction are technically verified by TL's original official006 evidence below. FRONTEND/S2 unchanged; full E17 acceptance and local Closed status are not implied.

PM registered this record and closed LIAISON-0019's concise English draft/six-query preparation from existing evidence. PM subsequently approved the corrected exact upstream-only report and existing-account delivery; frontend #15 is now published. No new reproduction or compiler patch was performed for publication, and no repeated PO or duplicate TL approval was required.

## TL Original Regression Acceptance — 2026-10-29

**Technically Verified for ETAS-0019**, following [TL's final original-regression disposition](../agent/evidence/official-fixes-20261029/tl-original-regression-disposition.json), [independent E17 review](../agent/evidence/official-fixes-20261029/original-regressions/E17/tl-original-review.json) and [normal006 adoption/build review](../agent/evidence/toolchain-latest-006/tl-common-build-review.json). This changes Fix Available to Verified on actual technical acceptance, not PM's earlier owner-reported PASS or remote Issue closure.

Original A18 and B22 components are independently accepted, including abort/tail-resume patterns. On the unchanged original E17 fixture `d10723087cefa8ca4e82407dfc065dd94d0a4b70db2790020e0c7496f4618492`, check/effects pass without UnresolvedEffect, and the original mixed finish/tail-resume controllers execute the first 10 groups. Thus the specific completion-join rejection is no longer reproduced on the selected unmodified official006 binary `78bf43442dee7d10222d8de1ad5ba1f5c65854f42bee53680d159b77f3714861`.

**Full E17 remains FAILED/OPEN:** group 11's unchanged whole-record comparison fails, ETAS exits 3, the Python driver exits 1, and the last 6 groups are not executed. The separate [ETAS-0020](ETAS-0020_NAMED_RECORD_EQUALITY_ORDER.md) tracks that interpreter comparison/contract observation; it does not reopen the fixed completion-join defect. Neither all finish alternatives nor every Harness behavior is claimed to have passed.

TL's independently parsed E trace has 126 paired successful native requests (63 Policy, 63 Console), no Model/File/Memory/Approval requests, and settled local work. There is no separate HTTP census or captured full returned-record pair. Actual typed-wire/backend acceptance is outside these original deterministic suites, so ETAS-0018 remains Fix Available.

Preserve all original failures and historical variants. No helper extraction, constructor normalization, reduced equality, local compiler fix, new suite replay or reproduction was performed by Liaison. Formal QA/Closed and whole-feature acceptance remain separate. The earlier merge-availability checkpoint and pre-fix observations below retain their historical scope.

- [x] Record actual independent TL acceptance of the specific original completion-join correction.
- [x] Distinguish original A/B acceptance and E first-10 execution from E group-11 failure/last-six unrun.
- [ ] Complete full E17 and formal closure through their own actual evidence/acceptance.

## Official Fix Available — 2026-10-29

Historical merge-inventory checkpoint: its local-pending disposition is superseded by TL's scoped original-regression acceptance above.

Liaison read the Issue, its completion reply and official PR metadata. [Frontend #15](https://github.com/etas-project/etas-frontend/issues/15) is CLOSED/completed, closed at `2026-10-28T16:40:35Z` (2026-10-29 in Hong Kong). The [upstream completion reply](https://github.com/etas-project/etas-frontend/issues/15#issuecomment-6474924658) links the implementation and actual interpreter execution coverage:

| Component | Confirmed merged PR | Exact merge commit |
| --- | --- | --- |
| Frontend completion analysis | [frontend #16](https://github.com/etas-project/etas-frontend/pull/16) | `bf00fb6322d35f9f5fe053e8278535c3f3781e3a` |
| Interpreter regressions | [interpreter #37](https://github.com/etas-project/etas-interpreter/pull/37) | `03643409884350906d73fe7ffaa1fb4c5076d687` |
| CLI integration | [etas #25](https://github.com/etas-project/etas/pull/25) | `cfd497493ed5b13406c46aeb8df409e8e6b8ef0e` |

The shared core dependency is officially merged in [core #26](https://github.com/etas-project/etas-core/pull/26), `4b305be0e04e372a34ef1b64c78022e06aa6a964`. These exact references are reused for the official006 handoff; no moving-head refresh or local compiler implementation was performed.

Upstream reports removing the unused scalar resume_count that duplicated path-sensitive Control completion, while preserving completion validation and rejection of multiple resumes, missing completion and return-inside-handler. Regressions cover the mixed finish/resume and abort/resume alternatives, exact effect facts, both execution branches and ordinary completion controls. Passing upstream frontend/interpreter/downstream suites do not establish that Nomo's original A/E fixtures pass. Liaison inspected metadata/replies, not implementation diffs or a new runtime test.

The existing [defect lifecycle](DEFECT_PROCESS.md#3-identifier-status-and-severity) permits Submitted → **Fix Available**: **official fix available, local regression pending**. Engineer/TL own official006 adoption and unchanged original Handler/observation regressions, including affected A/E requirements and dependent behavior. Remote closure establishes no successful Nomo original-pattern run, feature acceptance, Verified/Mitigated status or local Closed state. Preserve original failures, negative assertions and historical variants; no helper extraction, design avoidance or local frontend/interpreter patch is authorized.

- [x] Verify upstream completed closure and exact official implementation/integration merges.
- [x] Reconcile local lifecycle to Fix Available while retaining the original regression blocker.
- [x] TL accepts official006 adoption and the specific completion-join correction from original A/B/E evidence; whole E17 remains open.

## Expected and Actual Behavior

A handler arm with a conditional `finish` or terminating `abort` followed by one unconditional tail `resume` is accepted by the type checker. Each execution path terminates or resumes exactly once. Its handled custom effect should be eliminated and the remaining declared effects should determine runtime support.

The corrected Nomo fixture passes source/type checking, but `effects` reports `support: rejected[UnresolvedEffect]`. `run` then exits1 before any of the17 deterministic groups execute. The affected fixture flows are `deterministic`, `child_controller`, `summary_controller` and their `observe` caller. The separate all-`finish` dispatch trap is recognized as an ordinary runtime Handler.

This is distinct from the preceding project software bugs involving fresh nominal declarations used as transparent aliases and incorrectly typed fixture values. Those are corrected with canonical public-import reexports and explicit fixture typing before this failure occurs.

## Frozen Environment and Retained Evidence

Normal005 uses CLI `b2254eb24a472e73cad40423123e907b3612d453`, frontend `d6f2352e720b86a340dd84f6bb3c2ff46a264ca5`, core `32855a230b6ed2671484f0c21b4e0d64662c5016`, interpreter `4647415b79c077d08675e75e2623abb096e243a8`. Actual selected binary SHA256 is `e7c91b41f7198a5def09085b2e8217e9a51f716b07609b4a8e47eebeccf3dbd8`; lock SHA256 is `73048a15e90438e0071b85c854696621bf217c64cdc009708db11ef01b0743eb`. Linux/aarch64, Rust1.93.1, ordinary4GiB/4CPU/256PID lane.

Retain [the corrected fixture evidence](../agent/evidence/harness-handler001/harness-handler001-9ix5wla2/): copied project sources, successful `check`, `observe-effects.stdout.bin`, `observe.stderr.bin` and the command/result record. The normal command association is under [HARNESS evidence](../agent/evidence/harness-handler001/). The original earlier failure remains separate. There are zero application Model/HTTP requests from this frontend rejection; no runtime Handler behavior or budget settlement is established by it.

## Contract and Static Call Chain

The exact official sources are available read-only under `tmp/etas-normal005/sources`:

1. CLI `docs/design/05-type-system-and-errors.md`, around lines865–881, defines Handler elimination and `resume`/`finish` as control-flow operations; `finish` and `abort` terminate their path.
2. Frontend `crates/etas_types/src/pipeline/body/collect/handler.rs`, around lines188–204, installs both the action resume-output type and handled-expression finish-result type while checking an arm. Completion checking accepts a final `resume` or `finish`. `collect/stmt.rs`, around lines209–226, assigns `finish` the `never` type. The observed fixture passes this checking.
3. `crates/etas_effects/src/infer/semantics/transfer.rs`, around lines186–197, increments `EffectState.resume_count` for a `resume`; the earlier `finish` path keeps count0.
4. `semantics/interprocedural.rs::end_unit`, lines24–30, combines exit states with `exit.into_joined_domain()`.
5. `semantics/state.rs`, around lines159–171, treats unequal `resume_count` values as incomplete, even across these distinct terminal paths. `mark_incomplete` changes support to `Rejected(UnresolvedEffect)`.

Thus the valid finish0/resume1 alternatives acquire an unresolved-support classification without an escaping custom effect. The final effects report contains only ordinary Error effects in its escaping row. This is a frontend analysis software bug; native Handler execution has not started and is not the attribution target.

The same terminal0/resume1 condition affects the original session-discovery negative fixture: `observation_error` contains an inline `abort` if a controller wrongly continues after refusal, followed by its single tail `resume`. [Retained A effects](../agent/evidence/session-discovery001/session-discovery-pure-6ckblshf/pure-effects.stdout.bin) show only `Error<IndexError>` escaping, handled `SessionObservation.capture` in requested actions, no default actions, and `rejected[UnresolvedEffect]`. Source checking passes. The requested custom-action footprint is expected even when handled; it is not evidence of an escaping action. TL confirms this additional affected pattern from the copied source and same static join chain, without a new reproduction. Preserve its negative assertion; do not extract or erase it to obtain a pass. The affected18-group A validation remains open as well.

## PO Direction and Actual Fix Condition

The PO explicitly directs reporting upstream, without compromising the application/test design and without directly modifying the upstream compiler implementation. The actual human messages are in PM turn `01a18314-9d8d-7dc2-be35-953a6c65ea54`, messages `01a18318-ad9d-7310-a56d-4a69faed0dc4` and `01a1831b-5a63-7e52-832e-c41728c44eda`. This supersedes earlier workaround/local compiler-patch approvals.

Preserve the original legal conditional-finish/tail-resume pattern, intended Handler boundary and full acceptance criteria. Do not use the assertion-helper/abort/single-tail-resume rewrite to mark this software bug Mitigated or the Harness task complete. Preserve the existing rewritten variants and their results as historical diagnostics; do not delete or reset them. No local frontend/interpreter fork or implementation patch is authorized.

The actual correction must come from upstream: its effect analysis must correctly combine the distinct finish/resume terminal paths without inventing unresolved support, while preserving real escaping effects, action footprints and one-resume constraints. Adopt the official correction through the normal compiler workflow and rerun the original affected regression before accepting the feature. Preserve production Agents, prompts, caps, complete parent data, approvals, receipts and no-replay throughout.

Liaison prepares a concise truthful upstream report from this reviewed static chain and sanitized minimal language pattern. PM coordinates publication under the existing connection and records an actual Issue URL or concrete access failure. No additional end-to-end reproduction campaign, private attachment, local compiler modification or workaround-based completion is implied. Genuinely unaffected Nomo work may continue independently on official normal005.

## Historical Diagnostic Variants

The assertion-helper variant removes the frontend rejection and executes the first10 parent-controller groups. Its next full `LoopTurn` equality check fails. The expected fixture constructs fields in `status,state` order, while the actual child controller constructs `state,status`. The selected interpreter preserves construction order in `plan/records.rs` and compares record names/values by position in `value/comparison/runtime.rs`. This is a separate comparison observation: establish the intended equality contract and exact value difference before attributing another upstream software bug. Preserve the original full comparison and the evidence under `harness-handler001-tokwhdw9`; reordering the fixture solely to avoid a compiler/interpreter software bug cannot establish acceptance under the PO direction.

Later diagnostic groups and any reordered-constructor variants remain historical. Their passing results neither qualify the original legal completion pattern nor change this record to Mitigated. Engineer preserves/restores the intended authoritative fixture while retaining every earlier variant and failure.

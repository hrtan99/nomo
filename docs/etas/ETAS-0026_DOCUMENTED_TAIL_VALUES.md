# ETAS-0026: Documented Tail If/Match Values Become Unit

- Status: Fix Available — official tail if/match block-value correction and packaged CLI integration merged; original D4/D9 qualification pending.
- Type/severity: SPEC / FRONTEND / PARSER / S2.
- Owners: Engineer / TL technical attribution and original qualification; PM ID/publication decision; Liaison delivery/upstream tracking.
- Discovered: 2026-10-29, ARCH-USECASE-001/D4 original112-source check on official009.
- Upstream Issue: [etas-frontend #33](https://github.com/etas-project/etas-frontend/issues/33), CLOSED/completed; Frontend36/Interpreter54/CLI37 merged. Original single publication/readback is retained.
- Scope: documented tail-value rule is now supported by the official correction; original D4/D9 behavior remains unqualified. No global Spec conclusion.

## Original Failure and Attribution

The retained112-source check exits1 with four diagnostics. Three are unit/value mismatches: the unsemicolonized else-tail match at terminal_args.es:133 yields unit instead of Caps; the complete handled tail if/else at terminal_entry.es:112 yields unit instead of i32; the analogous original entry_probe.es fixture produces a downstream i32 argument mismatch at the assembled terminal_input_probe.es:83. The fourth MissingHighImpactAcknowledgement at work_chain_entry.es:102 is a separate ordinary Nomo declaration omission, excluded from this upstream report.

[TL's narrow attribution](../agent/evidence/arch-usecase-001/source-002/tl-tail-value-attribution.json) and [full independent review](../agent/evidence/arch-usecase-001/source-002/tl-D4-revision-source-review.json) bind the original [raw diagnostics](../agent/evidence/arch-usecase-001/actual-001/runtime/arch-usecase001-_kpwor0e/source-check.stderr.bin), source and result. The full review withdraws an earlier overbroad Nomo-error attribution for these three forms.

Pinned official grammar describes Stmt* FinalExpr?, with an unsemicolonized expression as block value and if/match among expressions. Positive examples show clamp_score's complete tail if/else and is_terminal's bool tail match. The static parser chain routes leading if/match through statements before final-expression selection, explaining the observed unit results without an instrumented parse. [The exact approved report](../agent/evidence/arch-usecase-001/source-002/liaison-proposed-issue-body.md) carries the pinned public grammar/example/parser links.

The observed graph is CLI `2f15688dee84c380c666cf505b9d7fcde9d6fbd1` / frontend `764be969d43a61dd204c8658efa52482b6c23c2c`. No new compiler, repro, effects, application-flow or business Host execution is claimed.

## Approval, Duplicate Check and Acceptance Boundary

PM assigned0026 and approved the exact title/160-word body and frontend recipient. [Approval](../agent/evidence/arch-usecase-001/source-002/pm-publication-approval.json), [dossier](../agent/LIAISON_TAIL_VALUE_DRAFT.md) and [one bounded four-query check](../agent/evidence/arch-usecase-001/source-002/liaison-duplicate-check.json) retain the decision. Returned frontend15 and interpreter6/11 address different effect-state/container subjects; no matching duplicate/fix was identified in the bounded search.

Preserve original source001, generated project, diagnostics, all three legal patterns and oracles. Revision002 helper/assignment alternatives have zero executions and cannot establish mitigation or original acceptance. The ordinary public-row correction stays separate; ETAS-0024/0025 remain independent. Require an actual intended-rule/correction disposition and focused original-pattern qualification before Verified.

- [x] Confirm independent source attribution and distinguish the ordinary Nomo correction.
- [x] Complete bounded duplicate/fix check and obtain PM's exact ID/classification/title/body/recipient approval.
- [x] Publish once and verify actual URL/title/body/author/state before Submitted.
- [x] Notify TL and PM of actual delivery.
- [ ] Qualify the original documented forms after an official disposition/correction.

## Verified Publication — 2026-10-29

One existing-account gh creation returned [frontend #33](https://github.com/etas-project/etas-frontend/issues/33). [Actual readback](../agent/evidence/arch-usecase-001/source-002/publication-readback-issue33.json) exactly matches PM's title/160-word body, author hrtan99 and OPEN state. The assembled diagnostic filename correction is the sole change from the retained TL159-word draft. Submitted records actual delivery, without intended-rule resolution, original-pattern acceptance or whole D4 completion.

## D9 Additional Local Occurrence — 2026-10-29

[TL's D9 attribution](../agent/evidence/arch-harness-prepare-001/focused-001/tl-D9-original-fixture-attribution.json) and [raw diagnostics](../agent/evidence/arch-harness-prepare-001/focused-001/runtime/harness-prepare-interface-jzq9p70z/check.stderr.bin) identify the same documented block-final if rule in the original prepare_interface_probe.es:69. An outer if's then block ends in a complete nested if/else yielding strings. The first BranchTypeMismatch says exactly `string` is not assignable to `unit`; line70 then reports a unit resume payload where string is required. The latter is downstream, not a separately registered Handler/ABI software bug.

The focused packet contains114 retained product sources and one checkexit1; original focused effects/behavior were not run. The separate [114-product-source check](../agent/evidence/arch-harness-prepare-001/source-check-001/runtime/harness-prepare-source-33q33wy7/results.json) passed, with no application-flow/business Host execution. Production source/effect or standalone callable controls do not qualify the failed original fixture. Preserve its full source, assertions and raw failure; no avoidance rewrite or new execution follows from this review.

[Local comparison/disposition](../agent/evidence/arch-harness-prepare-001/liaison-existing-0026-disposition.json) finds an additional occurrence within #33's already published general block-final if/match/parser-precedence scope, without a materially different rule or cause. Record D9 alongside D4 locally; do not create another Issue or repeat the existing report as a comment. ETAS-0026 remains Submitted, counts are unchanged, and original D4/D9 behavior remains unqualified.

- [x] Compare the D9 source/diagnostics and independent attribution against the exact submitted #33 report.
- [x] Record the additional affected slice locally without duplicate publication or a new defect ID.

## Official Fix Available — 2026-10-30

[Frontend36](https://github.com/etas-project/etas-frontend/pull/36), merge `f8c7c61d740a1aad1bf41b99d997ef9950836646`, preserves unsemicolonized complete tail if/else, else-if chains and match as block values; explicit semicolons and non-tail statement behavior remain. Loop-progress analysis includes final expressions. [Issue completion](https://github.com/etas-project/etas-frontend/issues/33#issuecomment-6499677048) attributes passing syntax/HIR/type/effect/runtime regressions to upstream; [CLI37](https://github.com/etas-project/etas/pull/37) supplies packaged integration with exact result checks.

The [2026-10-30 remote observation](../agent/evidence/liaison-upstream-20261030/observation.json) verifies actual CLOSED/completed status, merged implementation/delivery PRs and the current official CLI manifest. Latest merged CLI main is `2a57d709f9a352b26e59917b2e3fe4da761397f9`, source version0.1.4, pinning Core `9da73aec66367f724e2870f7738b436edb0faad5`, Frontend `9bba251b2e584080cbc37d7f525ce786674e837a` and Interpreter `6baed226c66dea56a9f9b00a1bc4ba7a4ae49fe1`. These are immutable published heads of merged producer PRs. Raw repository main heads differ from these pins and must not be manually combined into another graph. No local binary adoption or original acceptance was performed by Liaison.

After adoption, Engineer/TL can resume original D4 tail forms and D9's original nested tail-if fixture, preserving all original assertions and failures. The separate ordinary Nomo public acknowledgement omission remains a normal correction; fixing it does not permit changing the legal tail pattern. Held helper/assignment variants,114-product-source checks and separate static controls cannot replace original behavior. The latest official fix releases the upstream condition, without promoting local D4/D9 to Verified.

- [x] Verify actual upstream completion, merged delivery and inclusion in the published CLI pins.
- [ ] Complete actual official adoption and independent original-pattern qualification before Verified.

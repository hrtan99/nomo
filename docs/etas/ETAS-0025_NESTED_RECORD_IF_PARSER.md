# ETAS-0025: Nested Record Argument in an If-Condition Call Is Rejected

- Status: Fix Available — official contextual-record parser correction and packaged CLI integration merged; local adoption/original D2 qualification pending.
- Type/severity: FRONTEND / PARSER / S2.
- Owners: Engineer / TL for original attribution and later qualification; PM exact publication decision; Liaison delivery/upstream tracking.
- Discovered: 2026-10-29, ARCH-READ-001/D2's first original deterministic source check on official009.
- Upstream Issue: [etas-frontend #32](https://github.com/etas-project/etas-frontend/issues/32), CLOSED/completed; Frontend36/Interpreter54/CLI37 merged. Original single publication/readback is retained.
- Scope: first documented nested-record expression/parser failure. Later typing, effects, controller behavior and whole D2 remain open.

## Original Failure and Source Attribution

The original fixture contains `if !exercise(..., Session { ... }, ...) { ... }`. One `etas --no-config check --all` checks21 sources and exits1. Its first diagnostic is syntax::UnclosedDelimiter at90:87, the opening brace of the Session record inside the call's parentheses. All497 diagnostic headers/full raw stderr remain retained as the original failure; their cascades are not independent generic/effect/controller defects.

[TL's independent attribution](../agent/evidence/arch-read-001/parser-attribution-001/tl-record-if-attribution.json), [source attribution](../agent/evidence/arch-read-001/parser-attribution-001/source-attribution.json), [original diagnostic summary](../agent/evidence/arch-read-001/actual-001/diagnostic-summary.json) and [failed packet](../agent/evidence/arch-read-001/actual-001/runtime/arch-read001-aibf9_eg/) retain the source/command/identity bindings. The first failure is not attributed to module/path/bin or JSON-escaping assembly; no later fixture correctness is inferred.

The [pinned grammar](https://github.com/etas-project/etas/blob/2f15688dee84c380c666cf505b9d7fcde9d6fbd1/docs/design/09-syntax-principles.md#L918-L997) permits records/calls/unary expressions and Expr arguments. Static parsing goes from if_stmt_inner to expr_before_block, which disables record recognition across recursive condition parsing; argument parsing calls self.expr without restoring it. path_or_record_expr returns Session as a path and leaves its brace. This explains the first error without an instrumented parser trace or locally tested correction.

The reported selection is CLI `2f15688dee84c380c666cf505b9d7fcde9d6fbd1` / frontend `764be969d43a61dd204c8658efa52482b6c23c2c`. The original generated source, product4, bounds, dispatch, Session/State/Context/LoopTurn literals and whole-value oracles remain unchanged; detailed retained identities stay in the linked evidence rather than extra public hash text.

## Original Controls and Separate Static Results

The original fixture's ten controller cases, backend-abort and two planned callable negatives were not run. Fifteen planned commands after the first check were unrun; native business/runtime counters are unavailable/unexecuted, rather than a fabricated zero-action trace or passing runtime result.

The separate [six-002 independent review](../agent/evidence/arch-read-001/independent-six-002/tl-six-static-review.json) accepts the production source check, three effects queries and two standalone negatives: wrong output gives type::TypeMismatch, excess effects gives effect::EffectOutsideDeclaredRow. These are qualified static component results. They do not qualify the original failed fixture or complete D2; runtime dispatch, outcomes, charging and abort remain unverified. ETAS-0024/frontend31's documented-self contract question is independent.

## Exact Approval and Resolution Boundary

PM's [approval](../agent/evidence/arch-read-001/parser-attribution-001/pm-publication-approval.json) fixes the title/recipient and [182-word final body](../agent/evidence/arch-read-001/parser-attribution-001/pm-approved-issue-body.md). It removes unnecessary binary/local-fixture hashes and one extra-reproduction statement from the earlier candidate, while preserving the parser finding and distinct negative scopes. Only that final file is used for publication.

The [local dossier](../agent/LIAISON_RECORD_IF_PARSER_DRAFT.md) records the completed one four-query duplicate/fix check, all0. No matching report/confirmed fix was identified within that bounded result, without an exhaustive guarantee. No repeated query or new compiler/Model case is assigned for submission.

Require an official contextual-parser correction and actual qualified original-pattern evidence before later verification. A let/helper/extra-parentheses rewrite, local compiler patch, alternate fixture or six-static pass cannot replace original D2 acceptance. A later separately evaluated compact diagnostic reproduction may support the report without changing that boundary. Original failure/oracles and the bounded diagnostic-helper history remain preserved.

## Verified Publication and Closeout — 2026-10-29

The earlier single existing-account gh creation returned [frontend #32](https://github.com/etas-project/etas-frontend/issues/32). [Saved publication readback](../agent/evidence/arch-read-001/parser-attribution-001/publication-readback-issue32.json) matches PM's final182-word body and title, author hrtan99 and OPEN state. Closeout checked that existing Issue once and confirmed it still matches the approved report; no new create or public comment was issued.

The record moves Triaged→Submitted from actual delivery/readback. Original failed source/oracles, unrun original controls and separate accepted static negatives retain their distinct scopes. Future engineer-verified minimal reproduction evidence will be assessed for material value before any further feedback; none is presumed or executed here. Publication is not parser repair, original-fixture acceptance or whole D2 completion.

- [x] Register PM-assigned FRONTEND/PARSER/S2 as Triaged before delivery.
- [x] Obtain exact one-Issue approval and retain original/control-scope boundaries.
- [x] Verify the single created Issue's actual URL/title/body/state/author and update Submitted without another creation.
- [ ] Qualify the original pattern after an official correction and independent technical disposition.

## PO-Requested Upstream Follow-Up — 2026-10-29

The [13:40 HKT remote observation](../agent/evidence/liaison-upstream-followup-20261029-0540.json) confirms frontend#32 remains OPEN with zero comments. Direct gh reads found no newer default graph or visible corresponding correction PR; all four heads still match official009. This record remains FRONTEND/PARSER/S2/Submitted. Existing upstream merges for other defects do not qualify the original nested-record parser fixture or whole D2.

- [x] Check the existing Issue, official graph and visible pending fixes in response to the PO's update request.
- [x] Notify Tech Leader and PM of the actual observation and completed publication closeout.

## Official Fix Available — 2026-10-30

[Frontend36](https://github.com/etas-project/etas-frontend/pull/36), merge `f8c7c61d740a1aad1bf41b99d997ef9950836646`, restores normal record parsing inside delimited calls, groups, sequences and indexes while preserving the enclosing condition/block boundary. Upstream records a previously failing nested-record condition regression and checked-source runtime coverage. [Interpreter54](https://github.com/etas-project/etas-interpreter/pull/54) and [CLI37](https://github.com/etas-project/etas/pull/37) integrate those published revisions; the original downstream21-source fixture was not available upstream and is not claimed as rerun.

The [2026-10-30 remote observation](../agent/evidence/liaison-upstream-20261030/observation.json) verifies actual CLOSED/completed status, merged implementation/delivery PRs and the current official CLI manifest. Latest merged CLI main is `2a57d709f9a352b26e59917b2e3fe4da761397f9`, source version0.1.4, pinning Core `9da73aec66367f724e2870f7738b436edb0faad5`, Frontend `9bba251b2e584080cbc37d7f525ce786674e837a` and Interpreter `6baed226c66dea56a9f9b00a1bc4ba7a4ae49fe1`. These are immutable published heads of merged producer PRs. Raw repository main heads differ from these pins and must not be manually combined into another graph. No local binary adoption or original acceptance was performed by Liaison.

Commit ancestry proves the current CLI's Frontend pin includes the parser correction. After actual adoption, Engineer/TL can restore the original21-source check, affected effects, ten controller cases/backend-abort and original planned callable negatives under existing bounded tasks. Preserve original nested records, arguments, whole-value oracles and old497-diagnostic failure. Independent static negatives remain a separate accepted component. No helper/let/extra-parentheses alternative or upstream test count establishes original D2 acceptance.

- [x] Verify actual upstream completion, merged delivery and inclusion in the published CLI pins.
- [ ] Complete actual official adoption and independent original-pattern qualification before Verified.

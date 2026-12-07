# ETAS-0024: Documented Untyped Spec Receivers Rejected by Official009

- Status: Fix Available — documented implicit self confirmed valid; coordinated official implementation and CLI delivery merged. Local adoption/original qualification pending.
- Type/severity: SPEC / S2 — originally documented receiver/parser inconsistency; upstream now confirms implicit-self support and supplies coordinated frontend/runtime/metadata corrections.
- Owners: Engineer / TL technical attribution and later contract/correction review; PM ID/publication decision; Liaison delivery/upstream tracking.
- Discovered: 2026-10-29, in SPEC-INTERFACE-001's first original103-source check.
- Upstream Issue: [etas-frontend #31](https://github.com/etas-project/etas-frontend/issues/31), CLOSED/completed; Core35/Frontend39/Interpreter58/CLI40 merged. Original publication/readback is retained.
- Affected work: original documented receiver pattern and dependent Spec qualification. DIP and D1/D2 remain independent; universal Spec unavailability is not established.

## Documented Contract and Actual Result

Pinned [general constructs](https://github.com/etas-project/etas/blob/2f15688dee84c380c666cf505b9d7fcde9d6fbd1/docs/design/02-general-programming-constructs.md#L167-L191) and [type-system examples](https://github.com/etas-project/etas/blob/2f15688dee84c380c666cf505b9d7fcde9d6fbd1/docs/design/05-type-system-and-errors.md#L213-L234) show `flow encode(self)` inside Etas code fences for a behavioral Spec and its impl. Original SnapshotEncoder requirement and two nominal impls retain that receiver, generic bounds, explicit dispatch and effects.

The actual `etas --format json check --all` on103 frozen sources exits1. Three original declarations report expected-colon diagnostics, followed by14 total syntax/type errors. The selected [parameter parser](https://github.com/etas-project/etas-frontend/blob/764be969d43a61dd204c8658efa52482b6c23c2c/crates/etas_syntax/src/parser.rs#L259-L275) always expects colon and type. The official positive dispatch fixture uses explicit `value: Packet`; it does not settle implicit/generic self. This establishes the docs/selected-parser mismatch, while upstream must confirm whether to support the documented form or correct the documentation.

Effects and all16 pure cases were unrun. Four negative controls have qualified count0 because module/path/default-main assembly errors and the shared receiver parse failure contaminate them. No independent wrong-signature, extra-escaping-effect or generic-dispatch defect is inferred. The source-only observer layout correction7f859514 retains semantic constants/functions/oracles and was not executed; it does not validate or replace original self.

## Evidence and Exact Identity

[TL's independent attribution](../agent/evidence/spec-interface-001/doc-impl-attribution-001/tl-spec-receiver-attribution.json), SHA-256 `5ef0539acaeadfc7109857480f43bbfdeb773437e0c5bcb63a60359746a55d20`, binds [the retained report](../agent/evidence/spec-interface-001/doc-impl-attribution-001/report.md), [evidence](../agent/evidence/spec-interface-001/doc-impl-attribution-001/evidence.json), the four official source files and three untouched declarations. Liaison checked those bindings and read the exact pinned examples/parser/typed positive fixture without another compiler invocation or moving-head query.

Selected official009 is CLI `2f15688dee84c380c666cf505b9d7fcde9d6fbd1`, frontend `764be969d43a61dd204c8658efa52482b6c23c2c`, installed binary SHA-256 `9e1e7740a6cf6be7e62220db97ac2828d8b46d08b1750b3050123e6b49b0311c`. The first check's raw JSON output/empty stderr and original source identities remain retained; later layout-only edits are not a new test result.

The [local report/search dossier](../agent/LIAISON_SPEC_RECEIVER_CONTRACT_DRAFT.md) records one four-query org-wide check:0/0/4/1 Issue/PR rows. Message receiver type-hint, collection and Console hits do not answer this Spec receiver contract. No matching rule answer/duplicate/fix was identified within those bounded returned bodies; no exhaustive guarantee is claimed.

## Approved Publication and Resolution Boundary

PM's [exact approval](../agent/evidence/spec-interface-001/doc-impl-attribution-001/pm-publication-approval.json) assigns ETAS-0024/S2 and the consistency finding. Type SPEC records the unresolved supported contract rather than asserting a confirmed frontend implementation diagnosis; PM explicitly selects the single frontend recipient despite CLI documentation ownership. The [approved165-word body](../agent/evidence/spec-interface-001/doc-impl-attribution-001/pm-approved-issue-body.md), SHA-256 `73071960d381f91577ce9748cf2f1f920d416241400372e49de924b367af3d38`, asks for the intended receiver rule and appropriate docs/implementation correction.

Preserve original untyped self, nominal impls, generic bounds, dispatch, effects, strict oracles and failure. No explicit typed-receiver substitution, alternative callable design, local compiler patch, new reproduction or unqualified negative result accepts the original pattern. An actual upstream rule/correction must be reviewed before disposing of the original requirement and qualifying the intended supported form. No Model/Command/storage/runtime allowance follows from publication.

- [x] Reuse completed attribution, original evidence and one bounded recipient/duplicate/fix check.
- [x] Register PM-assigned ETAS-0024 / SPEC / S2 / Triaged before delivery.
- [x] Obtain exact one-Issue PM approval without another PO/TL confirmation.
- [x] Create one approved Issue and read back actual title/body/URL/state/author before Submitted.
- [ ] Review an actual supported-contract/correction disposition and focused qualification before Verified.

## PO-Requested Upstream Follow-Up — 2026-10-29

The [13:40 HKT remote observation](../agent/evidence/liaison-upstream-followup-20261029-0540.json) confirms frontend#31 remains OPEN with zero comments. Direct gh reads found no newer default graph or visible corresponding correction PR; all four heads still match official009. This record remains SPEC/S2/Submitted. The intended receiver rule, appropriate documentation/implementation correction and original-pattern qualification remain unresolved.

- [x] Check the existing Issue, official graph and visible pending fixes in response to the PO's update request.
- [x] Notify Tech Leader and PM of the actual observation and remaining qualification boundary.

## Verified Publication — 2026-10-29

Registered Triaged before delivery under PM's exact approval. One existing-account `gh issue create --body-file` invocation exited0 and returned [frontend #31](https://github.com/etas-project/etas-frontend/issues/31). [Actual readback](../agent/evidence/spec-interface-001/doc-impl-attribution-001/publication-readback-issue31.json) matches the complete approved title and165-word body, author hrtan99 and OPEN state. Approved body SHA-256 is `73071960d381f91577ce9748cf2f1f920d416241400372e49de924b367af3d38`.

Actual publication moves only Triaged→Submitted. No retry, attachment, cross-repository duplicate, additional query/reproduction/compiler/native/Model/Command run or authentication change occurred. Preparation/publication are complete; the intended receiver rule, correction ownership and original qualification remain unresolved. Original source and all negative/positive evidence limits remain intact.

## Official Fix Available — 2026-10-30

Upstream's [final completion](https://github.com/etas-project/etas-frontend/issues/31#issuecomment-6509011496) confirms documented untyped self is valid. The delivered correction includes receiver identity, normal impl body scheduling/call frames, generic method effect/trace specialization and checked cross-package implementation evidence. Merged [Core35](https://github.com/etas-project/etas-core/pull/35), [Frontend39](https://github.com/etas-project/etas-frontend/pull/39), [Interpreter58](https://github.com/etas-project/etas-interpreter/pull/58) and [CLI40](https://github.com/etas-project/etas/pull/40) establish official fix availability; earlier WIP comments are historical.

The [2026-10-30 remote observation](../agent/evidence/liaison-upstream-20261030/observation.json) verifies actual CLOSED/completed status, merged implementation/delivery PRs and the current official CLI manifest. Latest merged CLI main is `2a57d709f9a352b26e59917b2e3fe4da761397f9`, source version0.1.4, pinning Core `9da73aec66367f724e2870f7738b436edb0faad5`, Frontend `9bba251b2e584080cbc37d7f525ce786674e837a` and Interpreter `6baed226c66dea56a9f9b00a1bc4ba7a4ae49fe1`. These are immutable published heads of merged producer PRs. Raw repository main heads differ from these pins and must not be manually combined into another graph. No local binary adoption or original acceptance was performed by Liaison.

Engineer/TL can resume the original103-source receiver-Spec check after actual official adoption, then its original effects/pure cases and independently qualified negatives when prerequisites pass. Keep implicit self, original bounds/dispatch and strict oracles; no explicit-receiver substitution. Upstream's tests do not rerun the retained Nomo application. Optional method effect-row semantics and external MissingOutcomeSensitiveSummary are expressly not globally redefined. Metadata v13 rejects v12, and current checkpoint v58 rejects v57/legacy method targets. Preserve old artifacts; local Verified/formal closure remain pending.

- [x] Verify actual upstream completion, merged delivery and inclusion in the published CLI pins.
- [ ] Complete actual official adoption and independent original-pattern qualification before Verified.

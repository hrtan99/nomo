# ETAS-0027: Scoped Effect Becomes Unhandled After an Outer Handler Resumes

- Status: Fix Available — official nested Handler continuation correction and packaged CLI integration merged; original D12 nested qualification pending.
- Type/severity: INTERPRETER / S2.
- Owners: Engineer / TL original evidence and technical qualification; PM registration/publication decision; Liaison delivery/upstream tracking.
- Discovered: 2026-10-29, ARCH-HARNESS-PROGRESS-001/D12 original focused runtime on official009.
- Upstream Issue: [etas-interpreter #53](https://github.com/etas-project/etas-interpreter/issues/53), CLOSED/completed; Interpreter54/CLI37 merged. Original exact415-word publication/readback is retained.
- Scope: retained nested progress facade across outer main/child Handler resumption. Upstream now attributes the cause to forwarded inner Handler lifetime; local original regression remains pending.

## Observed Failure and Independent Technical Review

A separate118-product-source check passes. The retained119-source fixture passes check/effects (exit0/0); original observe exits3. Its single-layer Handler contains main, child and progress arms, and the success collector completes full expected Report/assertions. The production-compatible facade installs an inner HarnessProgress.write-to-Console Handler while the caller handles LegacyStringStages.main/child. The nested case outputs its first progress line and main-plan port; after the outer main arm resumes, the next progress action at harness_model_tools.es:95 escapes with analysis::UnhandledEffectAction.

[Independent TL attribution](../agent/evidence/arch-harness-progress-001/focused-001/tl-D12-runtime-attribution.json), [original fixture](../agent/evidence/arch-harness-progress-001/focused-001/runtime/harness-progress-k81libx9/project/src/app/harness_progress_probe.es), [commands/results](../agent/evidence/arch-harness-progress-001/focused-001/runtime/harness-progress-k81libx9/results.json), [stdout](../agent/evidence/arch-harness-progress-001/focused-001/runtime/harness-progress-k81libx9/observe.stdout.bin), [stderr](../agent/evidence/arch-harness-progress-001/focused-001/runtime/harness-progress-k81libx9/observe.stderr.bin) and [trace](../agent/evidence/arch-harness-progress-001/focused-001/runtime/harness-progress-k81libx9/observe.trace.json) preserve the actual observation.

The pinned scoped-dispatch/resume rule supports the inner progress Handler remaining available across the outer action's resume. interpreter eval/handler.rs216–225 closes a current scope when forwarding a nonmatching Perform; this is a source investigation lead consistent with the symptom, without a proven actual runtime call stack or root cause. The report does not assert that branch alone is the confirmed repair site.

The selected graph is CLI `2f15688dee84c380c666cf505b9d7fcde9d6fbd1` / interpreter `63033efce18de2174865bc2b3ed2595f7db183d9`. Actual trace records34 paired requests (17 Policy.evaluate/17 Console.stdout_write),51 confirmed operations and0 cleanup errors. Business Model/File/Memory/Approval/Command/SSH operations are0; do not relabel actual Policy/Console work as zero Host execution.

## Exact Approval, Accessible Excerpts and Acceptance Boundary

[PM's final approval](../agent/evidence/arch-harness-progress-001/focused-001/pm-publication-approval.json) covers the exact415-word [title/body candidate](../agent/evidence/arch-harness-progress-001/focused-001/liaison-proposed-issue-body.md), including original outer/inner/controller/stage code and key output. [Excerpt provenance](../agent/evidence/arch-harness-progress-001/focused-001/liaison-excerpt-provenance.json) maps copied lines; explicit omissions mean this is not a complete or separately executed reproducer. TL and Liaison independently checked the excerpts against the retained source/output; no private machine paths or credentials are included. The earlier196-word prose is retained as history.

The [dossier](../agent/LIAISON_HANDLER_SCOPE_DRAFT.md) and [one bounded four-query check](../agent/evidence/arch-harness-progress-001/focused-001/liaison-duplicate-check.json) retain report preparation. Broad container/cancellation/discussion Issues do not establish a matching duplicate or fix. Existing frontend completion-join and parser reports remain separate.

Preserve original controller/fixture, whole-result oracles, consumed observations and trace. Collector success does not qualify the nested path. Only first collector success and the first partial nested case ran; later cases, expected abort and original callable negatives were not reached. Later independent controls remain separately qualified. Require an unmodified official correction/disposition and independent original nested-pattern regression before Verified; no single-layer substitute, weaker oracle or local compiler/interpreter patch is acceptance.

- [x] Confirm original behavior, official rule and independent technical attribution without overstating root cause.
- [x] Complete bounded duplicate/fix check and obtain exact revised PM/TL review.
- [x] Publish once and verify actual URL/title/body/author/state before Submitted.
- [x] Notify TL and PM of actual delivery.
- [ ] Qualify the original nested pattern after an official correction/disposition.

## Verified Publication — 2026-10-29

One existing-account gh creation returned [interpreter #53](https://github.com/etas-project/etas-interpreter/issues/53). [Actual readback](../agent/evidence/arch-harness-progress-001/focused-001/publication-readback-issue53.json) exactly matches PM's revised415-word body/excerpts and title, TL's reviewed body digest, author hrtan99 and OPEN state. The original excerpts are accessible in the Issue, with omissions and non-standalone status explicit. No attachment, separate reproduction, public comment, compiler change or test replay accompanied publication. Submitted establishes delivery only; original nested behavior and root cause remain open.

## Official Fix Available — 2026-10-30

[Interpreter54](https://github.com/etas-project/etas-interpreter/pull/54), merge `f9e55af172e259c76ad783119cc7f7c631e21f00`, and the [upstream completion](https://github.com/etas-project/etas-interpreter/issues/53#issuecomment-6499914499) now confirm the forwarding/lifetime cause that was only a source hypothesis at original publication. The implementation retains a dormant inner boundary, reinstalls it on outer resume and discards it on outer finish; outer arms cannot see suspended inner handlers. Upstream tests cover multiple dormant handlers, exact output, finish, checkpoint/reentry corruption and scope-ID allocation. Those are upstream results, not an independently observed dynamic stack or original Nomo rerun by Liaison.

The [2026-10-30 remote observation](../agent/evidence/liaison-upstream-20261030/observation.json) verifies actual CLOSED/completed status, merged implementation/delivery PRs and the current official CLI manifest. Latest merged CLI main is `2a57d709f9a352b26e59917b2e3fe4da761397f9`, source version0.1.4, pinning Core `9da73aec66367f724e2870f7738b436edb0faad5`, Frontend `9bba251b2e584080cbc37d7f525ce786674e837a` and Interpreter `6baed226c66dea56a9f9b00a1bc4ba7a4ae49fe1`. These are immutable published heads of merged producer PRs. Raw repository main heads differ from these pins and must not be manually combined into another graph. No local binary adoption or original acceptance was performed by Liaison.

Commit ancestry proves the CLI's Interpreter pin includes the correction; [CLI37](https://github.com/etas-project/etas/pull/37) integrates a real before/after subprocess regression. After adoption, Engineer/TL can restore original119-source check/effects and the original full nested observation/case order, later cases and expected abort under existing allowances. Preserve the full controller/Report/trace and old34 paired Policy/Console requests,51 confirmed operations and0 cleanup/business Host. Collector-only success remains a control, not nested-path acceptance. The current graph uses checkpoint v58, with earlier format rejections retained; do not overwrite historical checkpoints or relabel their compiler identity.

- [x] Verify actual upstream completion, merged delivery and inclusion in the published CLI pins.
- [ ] Complete actual official adoption and independent original-pattern qualification before Verified.

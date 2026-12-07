# ETAS-0023: Chained Message Constructor/Cast Rejects Inferred Payloads

- Status: Fix Available — original009 Message diagnostic improvement remains accepted; the separate Err inference gate now has an official correction in the latest merged CLI graph. Original whole-fixture/runtime qualification pending.
- Type/severity: FRONTEND / TYPE-INFERENCE / S2, explicitly confirmed by TL's direct impact disposition on2026-10-29.
- Owners: Engineer / TL for technical attribution and original acceptance; PM for publication; Liaison for retained evidence, exact report and upstream tracking.
- Discovered: 2026-10-29 in the first VERIFY-COMMAND-001 fixture check on official008.
- Upstream Issue: [etas-frontend #24](https://github.com/etas-project/etas-frontend/issues/24), CLOSED/completed in PM's actual2026-10-29 02:44:38UTC observation. Original creation/readback remains historical.
- Evidence mode: retained008 failure/static attribution plus one actual unchanged009 check, independently TL-reviewed. No additional Liaison reproduction or unchanged campaign.

## Official009 Adoption and Original Check Evidence — 2026-10-29

TL's [final common adoption review](../agent/evidence/toolchain-latest-009/tl-common-build-review.json), SHA-256 `329cc3376ed1e303b17a5132f31b775cfad8b4b5a9732cedfc775409abba37e7`, accepts the actual unmodified009 release/all-features build and installed binary `9e1e7740a6cf6be7e62220db97ac2828d8b46d08b1750b3050123e6b49b0311c`, lock `c7367bd93964e931a155842fcc56d74bce1794b1ff46af1d6ff56e7e6a22aa19`,21 selected package origins and one102-source baseline. This establishes adoption, rather than relying on a version string or remote closure; the Message fixture has its own result below.

The [independent original-Message review](../agent/evidence/toolchain-latest-009/tl-original-message009-review.json), SHA-256 `275f0e2a3431ea36bde9f523cfc4c2d16fa3ade822e365e442fa446fb296b68c`, accepts the [one actual source-check record](../agent/evidence/toolchain-latest-009/original-message-check/result.json) and [raw diagnostic](../agent/evidence/toolchain-latest-009/original-message-check/check.stderr.bin). All12 frozen input hashes/lengths, the package, original driver, all five Message chains and original finish Err remain unchanged. No let split, explicit constructor argument, helper/encoder substitution, annotation or altered oracle is used.

On selected009, exactly one actual `check --all` still exits1 and prints checked10files. The previous five Message<Tfresh>/Message<T> mismatches are absent. The sole remaining diagnostic is the original `Err constructor requires an expected Result<T,E> type or explicit <T,E> arguments` at pure probe73:45. This is direct original-source diagnostic improvement, **not** a passing whole-project check, exact inferred-type fact dump or runtime cast/digest/byte proof. The retained pre-container transport failure made0 compiler checks and is not a second compiler failure or new source result.

Effects were not run; pure28/native cases and ETAS-0016 runtime field projection remain unexecuted. Command/Model0 and Command0/8 are unchanged. TL explicitly retains ETAS-0023 as Fix Available, pending actual original qualification; this phase is complete within its failed-fixture scope. Frontend#25 remains a separate unresolved question: no required-annotation, Nomo-error or upstream-bug conclusion follows from the remaining diagnostic. PM has this evidence for the existing narrow follow-up decision; no fresh query, public comment or further campaign is initiated by this update.

PM subsequently approved one material009 [follow-up comment](https://github.com/etas-project/etas-frontend/issues/25#issuecomment-6487003051) after one current answer check found no reply. [Exact body/author readback](../agent/evidence/liaison-finish-err-question/followup009-comment-readback.json) records delivery. This later reporting action does not change the failed original check, resolve the rule or promote the defect lifecycle.

- [x] Record actual009 adoption and independently reviewed original one-check diagnostic improvement.
- [ ] Obtain actual original acceptance beyond the still-failing fixture before promoting Verified.

## Official Fix Available — 2026-10-29

PM's [actual closure/comment snapshot](../agent/evidence/toolchain-latest-009/pm-upstream-fix-evidence.json) and [once-observed official009 freeze](../agent/evidence/toolchain-latest-009/pm-frozen-official-graph.json) establish availability, with no additional Liaison query/head sweep, reproduction or comment. The [completion reply](https://github.com/etas-project/etas-frontend/issues/24#issuecomment-6482053205) reports these coordinated merges:

| Official change | Reported merge commit |
|---|---|
| [Frontend PR #26](https://github.com/etas-project/etas-frontend/pull/26) | `2d3c3a783f0b3e119ac0fc0c3a8126db509540aa` |
| [Interpreter PR #45](https://github.com/etas-project/etas-interpreter/pull/45) | `235987fd0e40113ebc3c7d7d6ed11cef216a7e5f` |
| [CLI PR #31](https://github.com/etas-project/etas/pull/31) | `bf1902e1e3dc702d79bd28745e6c707576b02752` |

Upstream reports freshening declaration generic parameters before collecting method receiver/argument hints, while preserving original candidates for solver bounds/explicit-argument validation. No Message path special case, changed runtime cast or caller workaround is reported. The author reports old-code reproductions and fixed frontend1377/interpreter1226/CLI745 passing tests (one existing frontend helper/four live CLI tests ignored), including exact payload inference, independent casts, bytes/SHA values, a valid None conversion and checkpoint/resume. These are upstream results, not local Nomo regression evidence.

The author explicitly did not rerun the original unavailable10-source application and does not claim to fix the separate frontend#25 Result/handler rule question. PM's closure snapshot has#25 OPEN/0comments. At that availability checkpoint, official009 adoption/original qualification were still pending; the later local evidence above supersedes adoption and records only partial diagnostic improvement. Original package/diagnostics/oracles and the unresolved Err pattern remain preserved. The latest009 heads include later official changes, so individual fix merge refs are not substituted for the frozen graph. No local Verified, pure28/native pass, caller-error decision or allocation reset follows.

- [x] Record actual upstream completion/merged receiver-inference correction and update Fix Available.
- [ ] Verify original Message patterns after actual official009 adoption, retaining independent Err uncertainty.

## Expected and Actual Behavior

The retained10-source project has five legal `Message.new(payload).cast<Target>()` chains. Constructor payload types are known from the arguments; cast targets are explicit. Generic constructor inference and checked target conversion should compose without an unfreshened type parameter from another declaration constraining the constructor result. A valid checked cast may return None; successful compilation does not promise successful payload conversion.

The retained008 source check exits1 with five `call result type Message<T470> does not match expected output Message<T>`-style diagnostics (fresh IDs differ). Sites are native probe19/25 and pure probe49/97/100, spanning bytes→JsonValue, Digest→bytes and JsonValue→a record/Array<string>. The separate sixth `finish Err` diagnostic is an unresolved context-rule question, with no confirmed shared cause. Stdout `checked 10 files` is not a pass; effects, all28 pure cases and native execution are not reached. Command/Model starts are0, and the eight-Command allowance is unconsumed by this check. The later009 comparison above preserves this original failed result rather than rewriting it.

## Retained Evidence and Exact Identity

Primary evidence is [TL's completed attribution](../agent/evidence/verify-command-001-20261029/tl-message-chain-attribution.json), SHA-256 `41f70a05783267e45ca55f3616de141a19ba6fdea7ae1cfa87e4e624dead621a`, [fixture-control failure](../agent/evidence/verify-command-001-20261029/fixture-controls/result.json), [frozen package](../agent/evidence/verify-command-001-20261029/fixture/verify-command-rnmcpp2g/package.json), [check command](../agent/evidence/verify-command-001-20261029/fixture/verify-command-rnmcpp2g/check.command.json) and [raw stderr](../agent/evidence/verify-command-001-20261029/fixture/verify-command-rnmcpp2g/check.stderr.bin). Original native/pure source SHA-256 values are `17c8163184d32cb1bc1496a7cca6cf7b190287f5d655123ca0c0102a9cbc385d` / `3532e03f838b5689f1c3c8d12fcc6d2359dea6009f0f61356e4395c0002e9e86`; TL checks all12 retained package input bindings.

Official008 refs are CLI `ca6620a62f760f3b705d951508269753f51e9e97`, core `4be610b2d8b93e81e91103fc42be03acf6c911a6`, frontend `44f40854a20372598a7d616ba46821d30a8738c2`, interpreter `65f1161675a2b498502faf6ce69dcd956a032303`. Actual selected binary is SHA-256 `659056d0c5ea805cd82f72215bbc2da4660735881414602ffa9b629f72b886bf`. These are retained accepted identities, with no new graph sweep or build.

## Contract and Static Causal Chain

The pinned [postfix grammar](https://github.com/etas-project/etas-frontend/blob/44f40854a20372598a7d616ba46821d30a8738c2/crates/etas_syntax/src/grammar/expr.rs#L234-L290) permits constructor-call/method composition. Official tests separately support inferred `Message.new` and cross-payload `cast`; [the checked cast solver](https://github.com/etas-project/etas-frontend/blob/44f40854a20372598a7d616ba46821d30a8738c2/crates/etas_types/src/solver/mod.rs#L1257-L1312) accepts a Message receiver with any source payload and returns Option<Message<Target>>. No direct design-prose chain example was found; no official test was rerun by Liaison.

TL traces the explicit outer cast through raw_std_method_candidates(instantiate=false) and common_candidate_inputs, leaking raw declaration `Message<T>` into recursive receiver collection. The inner imported-type spelling follows legacy std_member_fact/value_type_from_fact, freshening its own constructor variable. method_call.rs142–145 chooses the leaked expected output, and callable output unification at callable.rs152–175 produces the observed mismatch. This is source control/data-flow attribution, without an instrumented TypeId trace, local patch or tested repair.

## Impact, Severity and Acceptance

TL explicitly assigns S2: the confirmed impact is rejection of legal chains and blocked new fixture/pure/native qualification. Existing107 product source/effects and Host-launcher controls remain valid. This sits on the P0 verification path, but does not establish universal Command/result API unavailability, corruption or permission bypass comparable to ETAS-0016's original S1 scope. S2 authorizes no workaround. The independent Err rule is now asked in [frontend #25](https://github.com/etas-project/etas-frontend/issues/25), without a new defect ID or classification.

Preserve all five chains, original inputs/oracles and failed records. No split let, explicit constructor generic, alternate digest/encoder helper, local compiler patch, reduced test or additional native/Model trial substitutes for the original pattern. Require an official correction followed by actual original source qualification and independently accepted affected behavior. ETAS-0016 remains Fix Available pending actual runtime result projection; this fixture check is not a new result-field failure. The separate [Err context attribution](../agent/evidence/verify-command-001-20261029/tl-fixture-result-context-attribution.json) remains clarification-only, without a confirmed new bug or Nomo error.

The [exact218-word frontend draft and four-query disposition](../agent/LIAISON_MESSAGE_CHAIN_CAST_DRAFT.md) were reviewed and approved by PM. All four targeted Issue/PR queries returned0; no confirmed duplicate/fix was identified within that bounded preparation. No new execution occurred.

## Verified Publication — 2026-10-29

PM's [exact approval](../agent/evidence/liaison-0023/pm-publication-approval.json) binds the final title and [218-word body](../agent/evidence/liaison-0023/pm-approved-body.md), SHA-256 `8b74573099a014d9d1bdb636dec219e35a33a1beb4eeba6e721da545686453f4`. One existing-account gh creation returned [frontend #24](https://github.com/etas-project/etas-frontend/issues/24); [actual readback](../agent/evidence/liaison-0023/publication-readback.json) matches the complete title/body and verifies author hrtan99 and OPEN state. Actual delivery moves Triaged→Submitted. No retry, additional search, source/trace attachment, public comment, authentication change or compiler/Command/Model invocation occurred. Original acceptance remains blocked; the separate Err context was not bundled or classified as confirmed misuse/bug.

- [x] Confirm original diagnostics, legal chain contract and static ownership with TL.
- [x] Confirm S2 impact and next-free0023 registration under PM's assignment.
- [x] Prepare exact frontend report and bounded duplicate/fix disposition.
- [x] Obtain PM exact publication approval, create one Issue and verify actual URL/title/body/author/state before Submitted.
- [ ] Verify the original pattern after reviewed official adoption; retain separate Err uncertainty.

## Official Fix Available — 2026-10-30

The separate [frontend25 inference question](https://github.com/etas-project/etas-frontend/issues/25) is now CLOSED/completed with [Frontend37](https://github.com/etas-project/etas-frontend/pull/37), Interpreter55/56 and [CLI38](https://github.com/etas-project/etas/pull/38) merged. The original unannotated inline finish Err receives concrete handled-body answer context; no forced generic annotation or Nomo misuse is required to explain it. [Current CLI0.1.4/pin ancestry](../agent/evidence/liaison-upstream-20261030/observation.json) includes both the existing Message correction and this later Err fix.

Engineer/TL can resume original VERIFY-COMMAND qualification after actual official adoption. Preserve the unchanged009 partial result/sole Err failure as history and restore original chains, handler/constructor form,28 pure cases/native Command criteria under existing task allowances. No new check/runtime was performed here. ETAS-0023 remains Fix Available until its original acceptance, and0016's actual result-projection/consumer qualification remains separate.

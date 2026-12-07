# ETAS-0020: Named-Record Equality Depends on Field Storage Order

- Status: Verified — official normal007 adoption and the unchanged original full E17 regression independently TL-accepted. Formal closure remains pending.
- Type/severity: INTERPRETER / S2, supported by TL's owner/source disposition. The initially unresolved equality contract was subsequently confirmed upstream; the original evidence limits remain recorded below.
- Technical owners: Engineer / TL completed official adoption and independent regression acceptance; PM coordinates formal closure; Liaison maintains the upstream record.
- Discovered: 2026-10-29 in the original official006 E17 regression.
- Affected work: the original HARNESS-HANDLER-001 E17 comparison blocker is removed on normal007; all17 groups pass in their original order. Historical006 first10PASS/group11FAIL/last6unrun evidence is retained.
- Upstream Issue: [etas-interpreter #39](https://github.com/etas-project/etas-interpreter/issues/39), CLOSED/completed at 2026-10-28T18:17:05Z (2026-10-29 02:17:05 HKT). Liaison independently read the Issue, design/completion replies and both merged PR records. Upstream closure does not establish local Verified status.
- Evidence mode: retained006 runtime failure/static chain plus actual007 original full-suite evidence and independent TL acceptance. Liaison performed read-only evidence reconciliation, with no new test or upstream comment.

## TL Original Regression Acceptance — 2026-10-29

TL's [independent normal007 build/adoption review](../agent/evidence/toolchain-latest-007/tl-common-build-review.json) accepts the actual unmodified four-repository graph, installed binary and21 package origins. The adopted refs are CLI `1e047b3df985994be5374258914985e9ebf42361`, core `4b305be0e04e372a34ef1b64c78022e06aa6a964`, frontend `c4a2ffc195c46c570b55a3d1f40625a76d349db9` and interpreter `a36646db41392ca8ae88e807ba9d7631defbb377`. Actual selected binary SHA-256 is `044e23da0b95a15bf9cadd0b13007eea22843dcf101a629c6efa39294bef562b`.

The [independent original-E17 review](../agent/evidence/toolchain-latest-007/tl-original-E17-review.json), SHA-256 `7e491a596487b72fc7b21b3a03d11112069f69ebd9fe08b78c962722a2ed15f4`, accepts the [actual full-suite results](../agent/evidence/toolchain-latest-007/original-E17/harness-handler001-fxdkrmqx/results.json) and [root execution result](../agent/evidence/toolchain-latest-007/original-E17/root-result.json): source/effects/run exit0 and all17 original groups PASS in order, including group11's complete `LoopTurn ==` and the following six groups. Original fixture SHA-256 remains `d10723087cefa8ca4e82407dfc065dd94d0a4b70db2790020e0c7496f4618492`; runner remains `49bec33cfbbcd5c858898d8b33e78b9c493e3e071a589835c6c8d14167f960c2`. The expected constructor still lists `status,state`, the real controller still lists `state,status`, and no fieldwise oracle, field-order normalization, helper substitution or remaining-only suite replaces the original comparison.

Execution used the frozen durable primary69+E7 target with32 imported product modules and the unchanged original fixture, rather than the whole historical T worktree. Accepted primary preview and contract preservation account for documented differences from the older006 source closure; the32 product files are not claimed byte-identical to all31 historical006 files. TL's [final E acceptance](../agent/evidence/toolchain-latest-007/tl-harness-final-acceptance.json), SHA-256 `07fc007b2a28bef72e1cbe112ccf8b23b125585693e9f67b257d8a28768b572a`, confirms this original-regression result supports **ETAS-0020 / INTERPRETER / S2 / Verified**.

The reviewed trace has144 unique successful paired Host requests (72 Policy/72 Console),216 confirmed operations, completed/settled execution and no unknown outcomes. Native Model/File/Memory/Approval/Command/atomic actions are0. There was no independent HTTP observer in this deterministic network-disabled regression. This accepts the original record-equality requirement, without establishing typed backend/Qwen success or resolving ETAS-0021/0022. Existing B reservations and failed outcomes are unchanged; this result grants no refund or retry.

- [x] Verify actual official007 adoption and the independent original all17 acceptance.
- [x] Update ETAS-0020 to Verified while retaining006 failure, publication and fix-availability history.
- [ ] Complete formal QA/PM closure under the defect process.

## Official Fix Available — 2026-10-29

The [updated approved language decision](https://github.com/etas-project/etas-interpreter/issues/39#issuecomment-6476271457) supersedes the earlier pending-design reply: two values of the same nominal record type compare equal when corresponding fields match by name and their values compare equal, independently of construction order. The [completion reply](https://github.com/etas-project/etas-interpreter/issues/39#issuecomment-6477022912) reports the implementation and integration complete. Verified merge metadata:

| Official change | Merge commit | Tested feature / dependency |
|---|---|---|
| [Interpreter PR #41](https://github.com/etas-project/etas-interpreter/pull/41), merged 2026-10-28T18:17:04Z | `a36646db41392ca8ae88e807ba9d7631defbb377` | Final feature `c13040a4582554c95ce2215756cf5e108e099fe4` |
| [CLI PR #27](https://github.com/etas-project/etas/pull/27), merged 2026-10-28T18:17:08Z | `1e047b3df985994be5374258914985e9ebf42361` | CLI head `0ce78ebb818b3ed2895d4d9a78dcfda55502abc2`; pins interpreter `c13040a4582554c95ce2215756cf5e108e099fe4` |

Upstream describes field-name pairing with matching commutative labeled-field hashing and checkpoint/membership behavior, while preserving nominal identity, constructor field-expression evaluation/storage order and strict artifact-definition integrity. The completion reply reports 1,222 interpreter tests passed and 639 CLI/Driver/Package tests passed, with four existing live tests ignored; these are **upstream results**, not a Nomo rerun. Upstream explicitly did not rerun the original downstream fixture or Linux/aarch64 acceptance.

At this historical availability checkpoint, official adoption and independent original all17 regression were still pending, with006 group11FAIL/last6unrun as the last actual result. The later normal007 acceptance above supersedes that local pending state; the original observations and exact upstream refs remain retained. ETAS-0021 and ETAS-0022 remain independent Submitted findings.

- [x] Verify upstream completion, approved equality decision and exact interpreter/CLI merge metadata.
- [x] Reconcile ETAS-0020 detail/register to Fix Available; retain original failed evidence.
- [x] Notify Tech Leader directly with the exact fix provenance and pending original-regression acceptance.
- [x] Complete official local adoption and pass the original all-17 regression with independent TL acceptance, as recorded above.

## Expected and Actual Behavior

The original fixture compares the real child controller's complete `LoopTurn` against a directly constructed expected `LoopTurn`, using unchanged whole-value `==`. The expected constructor lists `status,state`; the controller constructor lists `state,status`. TL's static expansion derives the same named values on the success path, with only the outer construction/storage order different. This is a source derivation, not an observed pair of complete runtime values.

On actual selected official006, source checking succeeds and effects no longer reports `UnresolvedEffect`. The original first 10 runtime groups pass; group 11, `child controller resumes deterministic model`, reports FAIL and the ETAS command exits 3. The Python runner propagates that as exit 1. Six later groups are not run. The full equality, constructor order and fixture `d10723087cefa8ca4e82407dfc065dd94d0a4b70db2790020e0c7496f4618492` are unchanged.

At reporting, expected behavior required upstream confirmation: should the same named record type with equal named values compare equal regardless of field construction/storage order? The inspected pinned prose did not explicitly promise that law. The updated upstream decision above now confirms the rule; this does not retroactively supply the missing complete runtime-value capture.

## Evidence, Identity and Uncertainty

Retained owner evidence: [original regression summary](../agent/evidence/official-fixes-20261029/original-regressions/root-summary.json) and [E17 results](../agent/evidence/official-fixes-20261029/original-regressions/E17/harness-handler001-sqbdbfke/results.json). Accepted technical disposition: [TL final regression decision](../agent/evidence/official-fixes-20261029/tl-original-regression-disposition.json), [independent E17 review](../agent/evidence/official-fixes-20261029/original-regressions/E17/tl-original-review.json) and the `record_equality_contract_review` / `original_E_group11_static_derivation` sections of [TL's exact-source audit](../agent/evidence/toolchain-latest-006/tl-official-handler-review.json). TL directly supports INTERPRETER/S2 registration and an accurate upstream contract/correction request.

Official006 pins: CLI `cfd497493ed5b13406c46aeb8df409e8e6b8ef0e`, interpreter `03643409884350906d73fe7ffaa1fb4c5076d687`, frontend `bf00fb6322d35f9f5fe053e8278535c3f3781e3a`, core `4b305be0e04e372a34ef1b64c78022e06aa6a964`. Actual selected binary SHA-256 is `78bf43442dee7d10222d8de1ad5ba1f5c65854f42bee53680d159b77f3714861`, lock SHA-256 `73048a15e90438e0071b85c854696621bf217c64cdc009708db11ef01b0743eb`, Linux/aarch64. These identities are reused from the accepted adoption and retained run, without another build or head refresh.

Static derivation gives status 0; four events `(user,context,original,Q)`, `(user,input,empty,T)`, `(model,text,qwen,empty)`, `(assistant,final,empty,Seen blue)`; characters 23, spent 1, stopped false, calls 1, tokens 2048, tools 0 and scan 0. Nested constructors and event order derive identically. **Actual complete returned records were not serialized.** The trace corroborates the two-event precharge context, decoded final array and assistant output, not every final inner value. Runtime fieldwise equivalence and absence of every alternative execution fault are not independently established.

TL's trace review finds 126 paired successful native requests: 63 Policy and 63 Console, with no native Model/File/Memory/Approval requests and local work settled. There is no separate HTTP census in this packet. Neither these ledgers nor the failed whole equality manufacture a captured full-value pair.

## Exact Source and Contract Basis

At interpreter `03643409884350906d73fe7ffaa1fb4c5076d687`:

1. [Record construction](https://github.com/etas-project/etas-interpreter/blob/03643409884350906d73fe7ffaa1fb4c5076d687/crates/etas_interpreter/src/plan/records.rs#L113-L166) retains checked source field order in storage.
2. [RecordLayout](https://github.com/etas-project/etas-interpreter/blob/03643409884350906d73fe7ffaa1fb4c5076d687/crates/etas_interpreter/src/value/record.rs#L5-L25) describes a storage permutation; [named/checked access](https://github.com/etas-project/etas-interpreter/blob/03643409884350906d73fe7ffaa1fb4c5076d687/crates/etas_interpreter/src/value/record.rs#L88-L126) maps names/lexical slots to storage.
3. [Comparison dispatch](https://github.com/etas-project/etas-interpreter/blob/03643409884350906d73fe7ffaa1fb4c5076d687/crates/etas_interpreter/src/value/comparison/runtime/node.rs#L153-L158) selects Record children. The [record comparison cursor](https://github.com/etas-project/etas-interpreter/blob/03643409884350906d73fe7ffaa1fb4c5076d687/crates/etas_interpreter/src/value/comparison/runtime.rs#L256-L267) pairs storage fields by position and returns false when their names differ. Outer `status` versus `state` therefore predicts failure before comparing nested payloads.

The pinned [named-field documentation](https://github.com/etas-project/etas/blob/cfd497493ed5b13406c46aeb8df409e8e6b8ef0e/docs/design/02-general-programming-constructs.md#L705-L740) and [value-semantics text](https://github.com/etas-project/etas/blob/cfd497493ed5b13406c46aeb8df409e8e6b8ef0e/docs/design/02-general-programming-constructs.md#L901-L917) provide rationale for asking about order-independent named values; the latter chiefly specifies mutation isolation. Existing source tests cover reordered construction/evaluation, named access and checkpoint behavior; ABI tests cover field permutation. TL found no explicit cross-permutation source `==` contract there.

## Separate Fix Scope and Resolution Condition

[ETAS-0019](ETAS-0019_HANDLER_COMPLETION_JOIN.md) remains technically Verified from TL's original official006 completion-join evidence. ETAS-0020's later original full-E17 acceptance uses its own actual normal007 evidence above. ETAS-0018 remains Fix Available pending actual typed-wire/backend validation;0021/0022 remain Submitted.

Reviewed official adoption and a passing unchanged original full regression now satisfy this defect's technical verification condition. Formal closure is separate. No local interpreter patch, constructor reordering, helper substitution, weaker fieldwise oracle or reduced/remaining-only E suite was used as acceptance. Preserve all failures and historical variants.

[Local exact draft and bounded search](../agent/LIAISON_0020_NAMED_RECORD_EQUALITY_DRAFT.md) are PM-closed. PM approved the unchanged report; one existing-account gh creation published [interpreter #39](https://github.com/etas-project/etas-interpreter/issues/39), and [publication-time readback](../agent/evidence/liaison-0020/publication-readback-issue39.json) matches the approved body exactly. Historical Submitted/OPEN and Fix Available checkpoints are superseded by the actual normal007 local acceptance above. The original006 full returned values remain unserialized; the new original whole-comparison PASS does not retroactively supply them. No new public write, reproduction or authentication change accompanies this record update.

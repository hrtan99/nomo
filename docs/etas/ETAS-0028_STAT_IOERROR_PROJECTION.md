# ETAS-0028: Missing-file stat Bypasses Its Declared IOError Handler

- Status: Verified — scoped to the original baseline/direct/bounded missing-file IOError Handler patterns on the independently built official0.1.12 candidate. Normal project toolchain adoption and QA/formal closure remain pending; the complete test batch remains failed.
- Type/severity: INTERPRETER / S2.
- Classification: Upstream-confirmed software bug in ordinary authorized filesystem I/O classification/projection. The original report's bounded ENOENT expectation has now been confirmed; other Host failure classes remain separate.
- Owners: Engineer/TL original evidence and technical qualification; Liaison reporting/tracking; PM register/publication coordination.
- Discovered: 2026-10-30, BOUNDED-EDIT-READ-001 original missing-file case and retained direct control.
- Impact: The three original synthetic missing-file Handler paths are independently verified on the fixed candidate. Earlier failures remain historical evidence; nine other synthetic edit observations retain their separate scope. No general user-workspace edit acceptance or whole-batch pass follows.

## Original Evidence and Exact Environment

Both the unmodified original Nomo caller and direct std.fs.stat control construct a valid WorkspacePath for `missing.txt` in an empty owned synthetic workspace. A canonical std.fs.IOError alias is caught by an enclosing Handler. Each actual CLI invocation instead exits3, prints no caught marker, and diagnoses `analysis::UnhandledRuntimeError: filesystem host boundary failed: workspace capability operation failed (error=No such file or directory (os error 2))`.

Each trace records Policy.evaluate and one Fs.stat; its Host finish is failed/InvalidRequest with ENOENT. Both have settled local work and no write. The observing driver succeeds because it verifies the failure, not because the Handler criterion passed. Preserve the original missing-file failure and all earlier outcomes.

[Independent TL control review](../agent/evidence/bounded-edit-read-001/tl-stat-control-review.json), [exact result](../agent/evidence/bounded-edit-read-001/stat-control-001/evidence/stat-control-buz6vgxc/result.json), [baseline trace](../agent/evidence/bounded-edit-read-001/stat-control-001/evidence/stat-control-buz6vgxc/baseline.trace.json), [direct trace](../agent/evidence/bounded-edit-read-001/stat-control-001/evidence/stat-control-buz6vgxc/direct.trace.json), [unchanged fixture](../agent/evidence/bounded-edit-read-001/checkout/tests/fixtures/bounded_stat_control/probe.es), and [original driver/runtime profile](../agent/evidence/bounded-edit-read-001/checkout/tests/bounded_stat_control.py) retain exact commands and inputs. The profile binds the configured region to an empty fixture with read=true/write=false/delete=false and permits Fs.stat/Fs.read; no real user directory is involved.

Commands in the retained driver use the selected CLI with `run <owned-project> --flow bounded_stat_control_baseline|bounded_stat_control_direct --profile fixture --allow-effects --trace-out <separate-trace>`. No new command was executed by Liaison. Linux container, network none, 4GiB/4CPU/256PID; actual CLI binary SHA256 `76b855252d03d95933677c971d4c2dc200c23e15f56a891c1036654dbd8c370e`, official012 Cargo.lock SHA256 `a3f4b2bd1142e9d8a2cc3a8167cc3971708f6d06bae0065a1f8281828a38cbab`. The graph is CLI5de5cb3c24d1227450bb47705798360c52630578, Coreee0fa652cb7a8f703a4c389c351de5762ebdd50a, Frontendf6bc92f65928d7ae5c49d0935feb8e267fbafb51, Interpreter394b1ef4c24fe70bab6c9c91711fe6ad9f428dc2. These revisions are necessary to identify the experimental0.1.9 implementation.

## Bounded Attribution and Approval

[Liaison's assessment](../agent/LIAISON_STAT_ERROR_ASSESSMENT.md) and its pinned source index trace the declaration to runtime: stat declares Error<std.fs.IOError> and Fs.stat<R>; capability-relative metadata maps NotFound to Host InvalidRequest; Interpreter host dispatch projects filesystem errors into typed IOError only for ReadLimited, while Stat reaches retry_or_report and its generic UnhandledRuntimeError diagnostic. Normative05/06 error/effect design supports typed recoverable errors and wrapper exposure, but does not enumerate stat ENOENT explicitly.

TL accepts probable attribution within this ordinary ENOENT scope and the retained two executions plus static chain; no additional end-to-end reproducer is required. Expected recoverability is a bounded inference, not a claim that every Host error is catchable. Authority/policy denial, cancellation, budget, malformed ABI, fatal runtime paths and other filesystem operations remain outside the report. Core's generic HostErrorCode taxonomy is not independently classified as a software bug.

[Technical disposition and PM's exact publication decision](../agent/evidence/bounded-edit-read-001/liaison-stat-source/publication-approval.json) approve the [exact report](../agent/evidence/bounded-edit-read-001/liaison-stat-source/issue-body.md) to `etas-project/etas-interpreter`. [Bounded duplicate search](../agent/evidence/bounded-edit-read-001/liaison-stat-source/duplicate-search.json) found no exact existing report; Core36 bounded reads and Core8/PR9 confinement are separate. Only the verified Core source anchor was corrected editorially to185–203.

## Acceptance Boundary

No local compiler/interpreter/Host correction or application/test avoidance is authorized. Scoped Verified requires an unmodified official fix and independent verification of the retained original missing-file Handler behavior. It does not establish normal project adoption; intended manifest/lock/binary delivery and QA conditions remain separate before Closed. Do not replace the original failure with an observation-driver pass, another operation or weaker expected result. Preserve existing fixture histories, binaries, locks, budgets and outcomes.

- [x] Preserve original baseline/direct evidence and exact compiler identity.
- [x] Complete pinned static chain, limited duplicate check and TL technical review.
- [x] Obtain PM approval of exact content/recipient for one Issue publication.
- [x] Publish once and verify returned URL, author/state and exact title/body.
- [x] Notify Engineer/TL/PM and register actual Submitted status; [delivery receipts](../agent/evidence/bounded-edit-read-001/liaison-stat-source/publication-notice-receipts.json).
- [x] Obtain upstream disposition and independent original-pattern acceptance on the identified official candidate, with the limited Verified scope recorded below.

## Official Fix Available — 2026-10-30 21:34 HKT Observation

[Upstream confirmation](https://github.com/etas-project/etas-interpreter/issues/62#issuecomment-6523537940) identifies both cause components: ENOENT was classified InvalidRequest, and only ReadLimited Host failures were projected as typed IOError. The [completion](https://github.com/etas-project/etas-interpreter/issues/62#issuecomment-6523785515) confirms the ordinary-file-error contract and merged coordinated release. Core now has an explicit IoFailure class; Interpreter projects only that class through the canonical checked std.fs.IOError across filesystem boundaries. The bounded-read catch-all is removed. Authority, invalid input/response, budget, cancellation/interruption, timeout and provider/protocol failures do not become catchable file errors.

The [complete official0.1.12 handoff](../agent/LIAISON_TOOLCHAIN_012_RELEASE.md) and [actual Issue/PR/commit/tree evidence](../agent/evidence/toolchain-012release-observation-20261030/upstream-evidence.json) verify CLI main `53f5b68cdcc7e10f060a889f1cfef98baa93ec7d`, pinning Core `afb5519aba05e03b9a06f46f3b4feb3aa7389747`, Frontend `d207b429b977c8e358d61a86bad415090f6774c7`, Interpreter `0ecd20032392414e3d424547db67b77c6c5cafbc`. Core43/Frontend49/Interpreter64/CLI46 actually merged; all selected/tested/merged trees match. Do not hand-combine later producer heads.

Upstream reports the unchanged original probe now exits0, returns i32=0 with no diagnostics, prints the caught marker exactly once and retains one failed Fs.stat/IoFailure plus Console output and settled work. Its read-only negative still refuses writes before filesystem dispatch. These are upstream observations, not an independently executed local Nomo acceptance. Existing original failures remain historical evidence; status advances Submitted→Fix Available, not Verified or Closed.

The new graph also includes runtime checkpoint v60 and Host-owned replay keys from0.1.11, rejecting official012/v59 artifacts. Engineer/TL should first adopt/build the unmodified official graph and review owned persistent key-provider configuration, then validate the retained original baseline/direct missing-file pattern and affected contracts. No new permission, compiler patch, weaker oracle, real workspace read or replay of old consumed operations follows.

- [x] Confirm actual upstream completion, four merged companions and immutable manifest graph.
- [x] Deliver Fix Available status, exact graph and v60/key-provider compatibility directly to Engineer/TL/PM; [delivery receipts](../agent/evidence/toolchain-012release-observation-20261030/handoff-receipts.json).
- [x] Independent original Nomo Handler acceptance on the exact official0.1.12 candidate; normal selector adoption remains separate.

## Independent Original-pattern Verification — 2026-10-30

[TL's independent review](../agent/evidence/p0-official-012/stat-run-001/tl-stat-review.json), [the three actual cases and failed batch](../agent/evidence/p0-official-012/stat-run-001/evidence/stat-012-t5xkfmu9/result.json), [owner outcome/cleanup](../agent/evidence/p0-official-012/stat-run-001/result.json) and [build identity](../agent/evidence/p0-official-012/build-run-001/evidence/build-result.json) establish scoped local verification. Liaison read these existing records and traces; no test was rerun or changed.

The independent unmodified official build is CLI0.1.12/53f5b68 on the already recorded graph. Binary SHA256 is `5d6bdf9e585c6679797b16cd67910b054cb5ada17c6ed006a96696813efa94e8`; its resolved lock SHA256 is `6dee1920e774ef807c931db6c508f3be39627b53446ec1541335957844cdd53c`, and metadata SHA256 is `5a647be7dd0185a5ed03ba0dd77c13dc10409fa3ef40d39e23d4a2c8988ff3f2`. [Preparation](../agent/evidence/p0-official-012/prepare.py) fixes the same four commits/trees; [offline audit/build](../agent/evidence/p0-official-012/offline.py) verifies that graph/lock/metadata before building. The original source identities are checked by the retained [stat driver](../agent/evidence/p0-official-012/stat_regression.py).

| Original case | Actual result | Host stat evidence |
|---|---|---|
| baseline | exit0, exactly CAUGHT baseline IOError; completed i32=0, no diagnostics | One failed Fs.stat/IoFailure with ENOENT |
| direct | exit0, exactly CAUGHT direct IOError; completed i32=0, no diagnostics | One failed Fs.stat/IoFailure with ENOENT |
| bounded | exit0, exactly PASS missing IOError; completed i32=0, no diagnostics | One failed Fs.stat/IoFailure with ENOENT |

All three traces retain policy and Console output pairs, settled local work and no write. They use the original checked error alias and original source patterns, rather than an alternative passing fixture. The failure-to-success distinction is therefore established for ETAS-0028's original ordinary ENOENT scenario.

The fourth, additional policy-denial control records only Policy.evaluate: policy rejects before Fs.stat, no caught marker, and language failure. Its old driver unconditionally expected one stat and failed before recording the subprocess exit for that case. The driver and owner results remain **failed/exit1**. This review neither repairs that oracle nor relabels the batch passed; no unrecorded policy subprocess exit is invented. Permission denial, cancellation, all filesystem failures and general application compatibility are outside the Verified scope.

The normal project selector still identifies official012/CLI0.1.9 in this observation. The new build is a verified candidate, not an adopted normal toolchain. Preserve old binary/lock/checkpoints and outcomes. Engineer/TL can carry this exact identity and the existing three-case evidence into the normal adoption handoff without rerunning successful cases for bookkeeping alone; a changed identity or concrete new concern warrants only the relevant focused check. Runtime v60/key-provider recovery and QA/formal closure remain separate.

- [x] Review original three-case behavior and exact official candidate identity independently.
- [x] Record scoped Fix Available→Verified while preserving the failed policy-control batch.
- [x] Deliver the scoped status and remaining normal-adoption boundary directly to Engineer/TL/PM; [status review](../agent/evidence/p0-official-012/stat-run-001/liaison-status-review.json) and [actual notice receipts](../agent/evidence/p0-official-012/stat-run-001/liaison-status-notice-receipts.json).
- [ ] Record normal project adoption and applicable QA/formal closure evidence before Closed.

## Latest Source Inheritance — 2026-11-01

The [latest official observation](../agent/LIAISON_UPSTREAM_20261101.md) selects CLI0.2.2 main `0f5ff52ffec23686108b3ed059237be0e1621faf` with actual manifest pins Core `38d6491c565def47cf926b435dc5b5f87af30844`, Frontend `db8c65bf74435b5d5bba3d1754ced0539ac0c5ce`, Interpreter `38492282a03474292ca3ce5a66eb1f548a7291b7`. Complete comparisons from this record's fixed0.1.12 graph are ahead with the fixed commits as merge bases. The workspace IoFailure mapping and Interpreter filesystem Host dispatch are not among changed source files. Upstream62 remains CLOSED/completed with the same two replies; no new behavior or disposition was reported, so no further unchanged check or public contact was made.

The local lifecycle remains **Verified only for the retained baseline/direct/bounded synthetic ENOENT cases on the independently built0.1.12 candidate**. No0.2.2 product execution/adoption/QA was performed by Liaison, and no current-project or whole-workflow acceptance is inferred. New reportv2/sealed-file/logical-checkpointv61 compatibility affects adoption and session observers, as described in the handoff; these do not reopen or automatically close this software bug. Counts and prior failed/accepted evidence remain unchanged.

## Verified Publication — 2026-10-30

One authorized `gh issue create` returned [interpreter62](https://github.com/etas-project/etas-interpreter/issues/62), created18:25:38 HKT (10:25:38 UTC) by hrtan99. [Readback](../agent/evidence/bounded-edit-read-001/liaison-stat-source/publication-readback-issue62.json) and [exact comparison](../agent/evidence/bounded-edit-read-001/liaison-stat-source/publication-verification.json) confirm OPEN state and matching title/body, SHA256 `4eaf7f995105cdb98d4a56318f57a36af0101d69170c2a11aa016c26a17d6471`. No duplicate creation, comment, attachment, fresh test or toolchain modification accompanied publication. Submitted records delivery only: ordinary ENOENT recoverability remains an explicitly stated contract inference for upstream confirmation, and the original Handler failure is retained.

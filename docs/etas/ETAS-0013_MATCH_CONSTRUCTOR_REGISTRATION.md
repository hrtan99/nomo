# ETAS-0013: Memory Match Constructor Cannot Execute

- Status: Technically Verified on the adopted normal Linux/arm64 graph, 2026-10-04. Prepared publication replaces the product workaround after independent full migration regression. QA/formal Closed status and public upstream confirmation remain separate.
- Type: CORE-HOST / INTERPRETER; standard constructor registration software bug.
- Severity: S2 historically; the specific constructor/publication blocker is verified removed on the exact adopted graph. This is not full session/QA acceptance.
- Date found and TL reproduction: 2026-10-03.
- Technical owner: ENG-AGENT / TL; register completeness: PM.
- Affected work: historical SESSION-STORE-001A isolated graph; fixed-graph adoption independently accepted under ETAS-ADOPT-0013.
- Upstream repository: etas-core standard registry, coordinating etas-interpreter dispatch.
- ETAS-LIAISON: submission and first candidate follow-up completed on 2026-10-03 as [etas-core #16](https://github.com/etas-project/etas-core/issues/16). Fresh read-only follow-up on 2026-10-28 confirms the Issue is CLOSED/completed and all three fix PRs are merged. Earlier OPEN/unmerged-candidate/Mitigated observations below are historical; normal technical adoption remains Verified without a new public post.

## Summary and Impact

Current disposition: [normal adoption acceptance](../agent/NEXT_TASKS_LOCAL_SESSION_TRYOUT.md#tl-independent-etas-adopt-0013-acceptance--2026-10-04) supersedes the historical Mitigated/non-adoption statements below. Exact core `198c362a`, frontend `7b1974b9`, interpreter `d8e7ecaf` and CLI `8c156adb` are reproducibly selected through the new normal cache; release CLI SHA-256 `53ed298713a810c9445f1858d33c39543e5a93c68ed5aa3f374d9acf2176950e`. No source patch or copied isolated binary is used. [ADR-0012](../decisions/ADR-0012-session-publication-versioned-cas.md#active-decision--normal-adoption-2026-10-04) now requires prepared final publication, full receipt validation and exact committed-version/full-row readback. The `put_versioned` product workaround is removed, not its mandatory readback or refusal safeguards.

TL independently passed the complete affected normal/storage/entry suite, including 24 actual fault cases and 79 entry checks, with all 175 inputs unchanged and matching ENG's delivery. TL `results.json` SHA-256 is `c0611d6e3edb3db15d372213a36c15176c322bbc769cc67a605724bf364eba52`; the linked acceptance records commands, full identities, retained inputs and limitations. Previously accepted assertion-based constructor controls are retained. Prepared final Unknown returns an explicit refusal without following storage operations; caller refusal logging is allowed. Append retains its terminal contract. The old affected-binary observer remains historical and is not re-labelled as a passing regression.

Local lifecycle is now **Verified**, not Closed: QA/formal closure remains outstanding. The adoption review did not query or modify upstream state; the later read-only follow-up below confirms Issue #16 is already CLOSED. SESSION-CLI-001B ordinary-route delivery and PM commits have their own acceptance records.

## Upstream Follow-up — 2026-10-28

At PO's request to follow up and notify Tech Leader, Liaison fetched Issue #16, all three replies and each linked fix PR through connected GitHub. The Issue is CLOSED with reason `completed`, closed at `2026-10-03T07:13:52Z`. The [final upstream reply](https://github.com/etas-project/etas-core/issues/16#issuecomment-5966668607) supersedes the earlier candidate/open snapshots.

| Fix PR | Confirmed merged into main | Exact merge commit |
| --- | --- | --- |
| [core #17](https://github.com/etas-project/etas-core/pull/17) | 2026-10-03 06:59:58 UTC | `198c362a937139b50c4484ae2cf7a4819a9df714` |
| [frontend #4](https://github.com/etas-project/etas-frontend/pull/4) | 2026-10-03 07:00:37 UTC | `7b1974b95c64e7833779ee1eda5ec73c4374b4fe` |
| [interpreter #15](https://github.com/etas-project/etas-interpreter/pull/15) | 2026-10-03 07:01:03 UTC | `d8e7ecaf8f5a234dea48ef887a20d829ccdc401e` |

Upstream reports successful original constructor execution and 385 interpreter tests on the main-based combination. Independently, Nomo's existing October 4 normal-adoption acceptance already covers the paired fixed graph and prepared-publication replacement. These are separate evidence sources; no new runtime run or compiler/main sweep was performed in this follow-up. The specific constructor blocker is removed and the product workaround was already removed by the accepted adoption. Local status stays **S2 / Verified**, with QA/formal closure outstanding. This finding does not repair ETAS-0017's separate Agent WallTime software bug or resolve ETAS-0016's publication-access failure.

- [x] Recheck upstream Issue closure, all replies and exact fix PR merge metadata.
- [x] Reconcile the upstream result with existing independent normal adoption and preserve formal-closure limits.
- [x] Deliver the current result directly to Tech Leader chat `01a065a4-02d0-7272-a90e-66ab0672e025`. The send returned that thread ID with `isError: false`; notification is complete, without implying a new review or runtime result.

On the retained affected graph below, the public payload constructor `std.memory.Match(version)` passes source checking but cannot execute. This software bug prevents the prepared exact-version publication write after Nomo has confirmed Pending, appended its single bundle and verified history. The first affected save remains incomplete; it is not evidence of a successful round-trip. The separate fixed graph's successful verification is recorded at the end of this document and does not relabel the historical reproduction.

This is distinct from [ETAS-0012](ETAS-0012_BARE_STANDARD_CONSTRUCTOR.md): that observation concerned a bare zero-argument constructor whose invoked form worked. Here the invoked payload constructor fails in all four tested spellings, with missing runtime registration identified in source. The shared error text does not establish a duplicate. This four-digit defect ID is also distinct from the ETAS-013 isolated-validation work item.

## Reproduction Environment

The fresh setup and review are recorded in [SESSION-STORE-001A](../agent/SESSION_STORE_001A_IMPLEMENTATION.md#independent-graph-and-constructor-review--2026-10-03). Exact source revisions matter because this isolated API surface is newer than the accepted normal graph: core `375a6a088eca4df2d0accf4d8c9550901721b1e3`, frontend `59b2115de2ca7c33b5c5743f4113fa51eb3eb69e`, interpreter `481ff62c895978853bc7385d76c1a799a5f780b1`, CLI `8c156adb04812307bf34bfba9d4faa277957b3d2`.

The actual four locks, metadata/origins, toolchain and build evidence remain under `/private/tmp/nomo-session-store-graph.fzpZsn`. CLI is `etas 0.1.0`, SHA-256 `d132effe40b47ca023642ec1c1d09f4498bfceccd51d41e18fddd45c5fc288e2`; retained toolchain is Rust/Cargo 1.93.1, Linux/arm64. This is a fresh resolution, not recovery of the earlier missing ETAS-013 artifacts.

The observation runner is [tests/session_store_match_probe.py](../../tests/session_store_match_probe.py), SHA-256 `1eeda30b2c5bb8e8e0e703a735f3a98e142f7fedf2287b772ebb116f9520a89d`. It generates six standalone packages with a local-static Console-only profile and approval deny. It creates a synthetic MemoryVersion token only to exercise constructors/preparation, never commits it, and opens no database. Each generated `etas.toml` and source is retained with the result. No remote package dependency is declared by those manifests; execution uses the identified CLI's standard library.

TL copied the runner and its protected source inputs into `/private/tmp/nomo-session-match-tl.Lape4h` to avoid reading changing product files during the run. The engineer's graph was mounted read-only. Exact invocation from the repository root:

```sh
docker compose -f compose.yaml -f tests/fixtures/etas013/compose.yaml run --rm --no-deps --tty=false --volume /private/tmp/nomo-session-store-graph.fzpZsn:/validation:ro --volume /private/tmp/nomo-session-match-tl.Lape4h:/tl-review --env SESSION_STORE_GRAPH=/tl-review --env ETAS=/validation/target/debug/etas --env CARGO_HOME=/validation/cargo --env XDG_CACHE_HOME=/tmp/nomo-match-tl-cache --env PYTHONDONTWRITEBYTECODE=1 dev python3 -B /tl-review/tests/session_store_match_probe.py
```

TL evidence: `/private/tmp/nomo-session-match-tl.Lape4h/session-store-match-5od3o__h/results.json`, SHA-256 `adce87cf2ae9bf3abaf4e72b99fddb1c13f7cdd2772c612f2ee1478b34ba9742`. It retains every check/run command, exit, stdout and stderr. The runner itself exits 0 when observations are collected; that is not a passing Match assertion. TL separately verified all six checks exit 0, both controls run 0 with their marker, and all four Match cases run 3 with the diagnostic below.

## Expected and Actual Results

The declared pure `MemoryVersion -> WriteCondition` constructor should construct the exact-version condition through the supported public source path. Preparing the mutation does not require a committed database version or any storage I/O.

| Case | Check | Run |
|---|---:|---:|
| `version(...)` control | 0 | 0 |
| `prepare_put(..., Missing)` control | 0 | 0 |
| Imported `Match(observed)` | 0 | 3 |
| `std.memory.Match(observed)` | 0 | 3 |
| `WriteCondition.Match(observed)` | 0 | 3 |
| `std.memory.WriteCondition.Match(observed)` | 0 | 3 |

All four failures report `InvalidArguments: import alias does not name a runtime value`; none reaches the success marker. ENG's earlier independent six controls agree at `/private/tmp/nomo-session-store-graph.fzpZsn/session-store-match-_k4nq541/results.json`.

## Source Basis and Attribution

Paths below are relative to the retained exact source checkouts, not unverified current upstream branches:

1. `core/crates/etas_std/src/modules/memory/intent.rs:45` declares Match using `builder.symbol`, kind Constructor and a pure one-argument Flow. `core/crates/etas_std/src/registry/builder.rs:35` supplies no intrinsic, and line 67 leaves `enum_owner` absent.
2. `frontend/crates/etas_types/src/lower/std.rs:85` lowers the Flow declaration into a callable signature. It does not establish executable constructor registration.
3. `interpreter/crates/etas_interpreter/src/plan/dispatch.rs:56` registers standard enum constructors only when `enum_owner` exists; the alternate callable path at line 85 requires an intrinsic. Match has neither.
4. `interpreter/crates/etas_interpreter/src/eval/const_expr.rs:199` then evaluates the unresolved import as a value. The standard-value helper at line 228 only handles a Value declaration (plus the special None case), so this Flow reaches the observed diagnostic.

This is a source-supported registration/dispatch attribution, not a claim that an upstream fix has been tested. A repair must align the public callable declaration with supported runtime construction and retain exact backend-version checking. No uninspected normative specification is cited.

## Workaround and Removal

[ADR-0012](../decisions/ADR-0012-session-publication-versioned-cas.md) permits only the final publication to use public `put_versioned` with the actual Pending receipt's backend-issued version, followed by mandatory exact published-row readback and a changed version. Initial Pending retains prepared Missing/commit and source receipt/durability checks. Unknown, conflict and errors stop the save protocol; no handler, retry, unconditional fallback, version fabrication or automatic repair is allowed. Prepared Pending Unknown returns an explicit refusal that the caller may log; Append/Publish acknowledgement loss is runtime-terminal with no ordinary caller continuation. Neither route reports success or performs subsequent storage operations.

The new `publish` function currently contains 10 physical product SLOC under the existing counting convention, plus same-line import/call substitutions; it is counted in the package, not excluded as infrastructure. It also adds one mandatory metadata read. Recount if it changes. Source receives no final prepared receipt or returned commit version from `put_versioned`; final receipt validation and durability depend on the pinned driver and SQLite backend, as explicitly limited in the ADR.

ENG's earlier `session-store-cases-ppa90d87` remains progress evidence, not the final input-retained delivery. [Final independent TL acceptance](../agent/SESSION_STORE_001A_IMPLEMENTATION.md#final-independent-tl-acceptance--2026-10-03) now verifies the same product code in separate TL-owned stores: all three exact save/reload modes, 22 storage refusals, 49 state/budget cases and all 24 actual fault cases pass. The strengthened Pending assertion driver is included. TL again reproduced the four failing Match spellings with two passing controls. Status is therefore Mitigated, not Verified or Closed; constructor behavior is not fixed.

Removal requires a separately admitted graph in which public Match constructs correctly, assertion-based constructor regressions pass, and the prepared publication path passes actual success, stale-version conflict, lost acknowledgement and exact-readback regressions without weakening the protocol. Remove only the workaround-specific path; retain mandatory readback. No automatic dependency upgrade is authorized. QA/closure remain separate from the completed publication below.

## Liaison Reproduction and Submission — 2026-10-03

PO directly instructed Tech Leader to notify Liaison to report this software bug upstream. Liaison read that human authorization in the Tech Leader thread (`01a065a4-02d0-7272-a90e-66ab0672e025`) and the scoped handoff. This authorizes ETAS-0013 only and supersedes its earlier no-publication state; unchanged TL classification and workaround approval were not repeated.

The [portable reproduction](../../examples/repros/ETAS-0013/README.md) reduces the six cases to constructor evaluation alone: no Nomo product imports, database, preparation or commit. The manifest/profile, exact command, CLI identity, retained Cargo-lock hashes, all source inputs and per-command results are documented there. The synthetic token is never described as backend-issued evidence. Both successful controls and all four check-0/run-3 failures were rerun twice on the same identified binary; final assertion runner exits 0 and explicitly means the software bug remains reproduced, not fixed.

Final evidence: `/private/tmp/nomo-etas0013-liaison.LKPJIa/match-repro-0_dcy5b1/results.json`, SHA-256 `508f49f6fcf9bfe16aef1d03664cd1e2d1345f63a2082d048958ff961b610f3a`. The first run's diagnostic-format assertion software bug and unmodified initial output are recorded in the reproduction README. Workspace, existing graph and accepted cache were mounted read-only; all new execution output used the new task-owned directory/container cache. Root manifest/lock, pure validator, codec/orchestrator, graph CLI binary and four Cargo-lock hashes were identical before/after. No product source, default dependency or historical evidence was changed.

### Bounded duplicate and fix check

Checked 2026-10-03 06:26–06:30 UTC, before publication. Search command: `gh api -X GET search/issues -f q='<query>' -f per_page=100`. No type/state restriction: both Issues and PRs, open and closed; all nine responses had `incomplete_results=false`.

| Query | Results |
| --- | ---: |
| `repo:etas-project/etas-core Match in:title,body` | 3 |
| `repo:etas-project/etas-core WriteCondition in:title,body` | 0 |
| `repo:etas-project/etas-core "constructor registration" in:title,body` | 0 |
| `repo:etas-project/etas-core "import alias" in:title,body` | 0 |
| `repo:etas-project/etas-interpreter Match in:title,body` | 2 |
| `repo:etas-project/etas-interpreter WriteCondition in:title,body` | 0 |
| `repo:etas-project/etas-interpreter "constructor registration" in:title,body` | 0 |
| `repo:etas-project/etas-interpreter "import alias" in:title,body` | 0 |
| `org:etas-project "memory.Match" in:title,body` | 0 |

Candidate bodies and relevant replies were inspected. [core #15](https://github.com/etas-project/etas-core/issues/15) concerns package metadata selectors, [core #6](https://github.com/etas-project/etas-core/issues/6) Console timeout and [core #2](https://github.com/etas-project/etas-core/issues/2) WorkspacePath construction. [interpreter #12](https://github.com/etas-project/etas-interpreter/issues/12) concerns checked layouts/captures; [interpreter #6](https://github.com/etas-project/etas-interpreter/issues/6) is a container correctness/performance audit. None establishes this Match registration report as a duplicate. All-state PR lists (limit 100) contained only core #7/#9/#14 and interpreter #2/#3/#5, all merged; no corresponding open fix PR was identified. This bounded check does not claim exhaustive absence across the organization.

`gh api repos/etas-project/<repo>/commits/main` confirmed that all four current heads exactly equal the affected pins in Reproduction Environment above. The linked declaration, builder, frontend lowering, interpreter dispatch and error path were checked against those exact sources. An additional source-only check of the public `perf/interpreter-values-checkpoints` candidate (core `a7c85379dd31cd6a5d1c8097e6464fb6e3428312`, interpreter `2b373dd53b312b6200ca4c16f81bf265e5bd90f6`) did not identify a fix: the intent file blob remains `16811386b8adac224516d486fef97d438f01ff1a`, and the builder/dispatch requirements remain. No candidate runtime test or dependency admission is claimed.

### Publication and completed owner checklist

- Target: `etas-project/etas-core`; interpreter association explained in the body, no cross-repository duplicate.
- Issue: [#16 — Software bug: std.memory.Match(version) checks but fails at runtime](https://github.com/etas-project/etas-core/issues/16).
- Created: 2026-10-03 06:30:41 UTC (14:30:41 Hong Kong), using the user's `gh` identity `hrtan99`.
- Exact public body: [UPSTREAM_ISSUE.md](../../examples/repros/ETAS-0013/UPSTREAM_ISSUE.md). Only that body and the title were sent; no attachments, internal reports, business sources, absolute machine paths, credentials or unrelated logs.
- Readback: URL, exact title/body and OPEN state verified after creation. Submission does not change the S2/Mitigated workaround disposition or establish a fix.

- [x] Verify scoped PO publication authorization and existing TL disposition.
- [x] Minimize, independently inspect and execute the standalone synthetic reproduction/profile and six assertions.
- [x] Complete bounded duplicate/fix search and current source-pin verification.
- [x] Publish one English software-bug Issue and verify its actual content/link/state.
- [x] Update the defect record/register with repository, URL, date, evidence and search result; preserve Mitigated.

Next trigger at submission was an upstream response or fix relevant to this constructor; the response below now satisfies that trigger. Any product migration, workaround removal and QA closure require their existing separate scope and regression gates; no polling automation or repair PR was created.

## Upstream Fix Candidate Follow-up — 2026-10-03 06:45 UTC

PO asked Liaison to follow up on the apparent upstream fix and notify Tech Leader. The [upstream response at 06:42:19 UTC](https://github.com/etas-project/etas-core/issues/16#issuecomment-5966451536) confirms the reported registration software bug and says the fix is pushed for review on `perf/interpreter-values-checkpoints`, explicitly **not merged**. Issue #16 remains OPEN (`closedAt: null`).

### Inspected candidate changes

| Repository | Exact candidate commit | Scope inspected in the commit diff |
| --- | --- | --- |
| core | [`28814d6fe29cbdb2622d7a238608e9d0ed4238d8`](https://github.com/etas-project/etas-core/commit/28814d6fe29cbdb2622d7a238608e9d0ed4238d8) | Register owned WriteCondition constructors; re-export public Match with canonical identity; validate re-export targets/collisions and add registry tests |
| frontend | [`5d7b3d76cb9d634c69676d17ed49c30057968b36`](https://github.com/etas-project/etas-frontend/commit/5d7b3d76cb9d634c69676d17ed49c30057968b36) | Module catalog and wildcard signature binding consume registry module exports |
| interpreter | [`53ec92bb1924dfc338fe43872290d7a69bcc3367`](https://github.com/etas-project/etas-interpreter/commit/53ec92bb1924dfc338fe43872290d7a69bcc3367) | Add constructor, payload/arity, preparation/checkpoint and actual backend-version regressions; no Match-specific dispatch implementation added by this commit |

Core and frontend must be consumed together. The core diff retains module-level Any/Missing/Exists values; the constructor uses the existing enum execution path. This is source inspection, not downstream acceptance or an independent runtime verification of the candidate.

GitHub compare/ref/associated-PR reads independently confirm the three candidate branch heads equal the commits above and all three are divergent from unchanged main. Core is ahead 9 / behind 1, frontend ahead 10 / behind 1, interpreter ahead 65 / behind 1; the commit-to-PR API returned no associated PR for these commits. Thus these branch tips are not isolated one-commit upgrades to the accepted graph. The four main heads remain core `375a6a0`, frontend `59b2115`, interpreter `481ff62`, CLI `8c156ad` (full SHAs in Reproduction Environment). No merged fix or approved CLI/dependency integration was found.

### Upstream-reported validation and limits

The upstream report states that the original standalone manifest/source now check and run with exit 0 and `PUBLIC_CONSTRUCTOR_OK`. Its reported coverage includes the four call forms plus renamed/wildcard imports and payload readback; wrong types/arity rejected by checking; prepared put/delete retaining the exact token across checkpoint encode/decode/resume with no storage calls; and current/stale backend versions, idempotent intent replay and exact-version deletion on InMemory and SQLite.

The actual added tests and assertions were inspected in the interpreter commit. Reported test execution is **upstream evidence only**: standard registry and frontend/type suites passed (one existing frontend helper ignored), interpreter library 844 passed, relevant strict Clippy and all three format/diff checks passed. The report identifies macOS with local cross-repository dependencies and explicitly says the downstream Linux/aarch64 Docker graph was not independently rerun. Liaison did not build or run a candidate, inspect raw upstream test logs, modify source pins/caches, or change the accepted workaround in this follow-up.

### Tech Leader handoff boundary

Please assess the coordinated candidate and the next explicitly scoped independent validation. Linux/aarch64 verification must cover the original six controls plus the prepared publication route's success, stale conflict, lost acknowledgement and exact-readback requirements before any workaround removal. The existing `examples/repros/ETAS-0013/verify.py` intentionally pins the affected binary and asserts failing observations; it must not be misused as a passing fix-regression runner. Retain its historical evidence and separately define admitted-fix assertions. Do not infer migration or runtime-setup authority from this notification alone.

- [x] Read upstream response and inspect exact implementation/regression commits.
- [x] Verify issue state, candidate refs, unchanged main and non-merge status.
- [x] Record upstream-reported validation separately from missing downstream verification; retain S2 / Mitigated.
- [x] Notify Tech Leader with exact references and the coordinated-validation boundary. Message delivered to the existing Tech Leader task (`01a065a4-02d0-7272-a90e-66ab0672e025`) under PO's explicit request; no downstream acceptance is implied.

## PM Merged-Fix Inventory — 2026-10-03

PM read PO's actual publication instruction in the Tech Leader task and closed the completed Liaison submission/first-follow-up work. A fresh read of core #16 found the later [main-line merge report](https://github.com/etas-project/etas-core/issues/16#issuecomment-5966581460); direct PR reads independently confirmed:

| PR | State / merged UTC | Merge revision |
|---|---|---|
| [core #17](https://github.com/etas-project/etas-core/pull/17) | MERGED, 06:59:58 | `198c362a937139b50c4484ae2cf7a4819a9df714` |
| [frontend #4](https://github.com/etas-project/etas-frontend/pull/4) | MERGED, 07:00:37 | `7b1974b95c64e7833779ee1eda5ec73c4374b4fe` |
| [interpreter #15](https://github.com/etas-project/etas-interpreter/pull/15) | MERGED, 07:01:03 | `d8e7ecaf8f5a234dea48ef887a20d829ccdc401e` |

All target main. CLI main remains `8c156adb04812307bf34bfba9d4faa277957b3d2`. Upstream describes isolated cherry-picked fix/regression PRs rather than adoption of the divergent performance branch. It reports fresh main-only tests and original reproduction success, but not the reported downstream Docker/aarch64 run. Those are upstream results, not PM or Nomo execution. Issue #16 remains OPEN with no closedAt value.

[ETAS-0013-VERIFY](../agent/NEXT_TASKS_AFTER_SESSION_STORE_001A.md#validation--etas-0013-verify) proposes a separately admitted isolated fix graph and fixed-behavior tests. Normal migration, repository workaround removal and a public downstream confirmation are not authorized or completed by this inventory. Do not repeat Liaison publication/search or use the affected-binary observer as a fix-pass assertion. A narrow TL review of the three new portable reproduction files remains before their separate PM code/config commit; previous technical classification remains accepted.

## Independent Isolated Fix Verification — 2026-10-03

The later PO release and [TL acceptance](../agent/NEXT_TASKS_AFTER_SESSION_STORE_001A.md#tl-independent-etas-0013-verify-acceptance--2026-10-03) supersede the inventory's proposed/pending-verification wording. Exact admitted pins are core `198c362a937139b50c4484ae2cf7a4819a9df714`, frontend `7b1974b95c64e7833779ee1eda5ec73c4374b4fe`, interpreter `d8e7ecaf8f5a234dea48ef887a20d829ccdc401e` and retained CLI `8c156adb04812307bf34bfba9d4faa277957b3d2`. Source trees, locks, actual local origins and Linux/aarch64 binaries were independently inspected; no divergent performance branch or source patch was admitted.

ENG's final 19 cases / 53 commands passed, and TL independently reran all of them in new synthetic stores with the graph read-only. The original portable constructor and six controls now check/run successfully. A test-copy-only prepared-publication replacement passes three modes' success, real stale-version conflict, actual committed acknowledgement loss and exact-readback refusal. Unknown returns a refusal and no subsequent storage operations; caller refusal logging is allowed. Full metadata/budgets and exact bundles are preserved, and separate-process reload makes no writes/Resolve or logical database changes. The replacement compares the full published row and the actual returned committed version; no version is manufactured.

TL evidence: `/private/tmp/nomo-etas0013-tl.VEfvvO/evidence/etas0013-fixed-cases-mbbt9g90/results.json`, SHA-256 `d5827a077cba083341ab66d82f354b72e966f956c33b809c3ccefe4e0e9a2380`. New CLI SHA-256 is `03eb25beb9e64d2aa8fdbf0f3e0ad21e5aed2c0d9d79d9ea4a0aa2561a030b7e`; exact commands, setup/test hashes, protected fingerprints and coverage limits are in the linked acceptance. This is independent execution of inspected ENG-built binaries, not an independent rebuild or full normal-graph migration test.

The technical isolated-verification task is accepted for PM's separate code/test commit and closure. The three historical reproduction files were also narrowly accepted, separately. Neither acceptance changes the old failing observer, product adapter, normal/storage dependency graphs or local Mitigated status. Workaround replacement/adoption and any public upstream confirmation remain outside this validation assignment; no outgoing message or issue closure was performed.

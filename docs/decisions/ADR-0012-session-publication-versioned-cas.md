# ADR-0012: Versioned CAS for Session Publication

- Status: Accepted prepared-publication decision on the adopted normal graph, 2026-10-04. The earlier scoped workaround is retired from the product adapter; historical evidence is retained below. ETAS-0013 is technically Verified, not Closed.
- Date: 2026-10-03.
- Owner / technical approver: TL; implementation owner: ENG-AGENT.
- Related work: SESSION-STORE-001A; [ETAS-0013](../etas/ETAS-0013_MATCH_CONSTRUCTOR_REGISTRATION.md).
- Scope: The final publication write on the exact normal graph admitted by ETAS-ADOPT-0013. No new backend, user database, retry, repair or general resume authority.

## Active Decision — Normal Adoption, 2026-10-04

[ETAS-ADOPT-0013 independently passed](../agent/NEXT_TASKS_LOCAL_SESSION_TRYOUT.md#tl-independent-etas-adopt-0013-acceptance--2026-10-04) on the normal Linux/arm64 release CLI, exact core `198c362a`, frontend `7b1974b9`, interpreter `d8e7ecaf` and CLI `8c156adb`. The separate versioned cache and reproducible bootstrap are accepted; the original cache and affected-graph evidence remain retained. This later PO-approved release supersedes the isolated-verification exclusion recorded at the end of this document.

1. Keep initial prepared Missing CAS, receipt checks, append/reconstruction validation and exact Pending readback unchanged.
2. Final publication now calls the same prepared `write` adapter with `Match(actual_pending_version)`, not `put_versioned`. Check operation key/fingerprint, exact target, `SqliteWalFull` and `Written(committed_version)`.
3. Before reporting success, require readback of the exact key/full intended Record and that exact committed version; also reject an unchanged Pending version.
4. Initial and final prepared Unknown return explicit refusal with no subsequent storage read/write/append or success. Ordinary caller refusal logging is allowed. Append acknowledgement loss remains runtime-terminal.
5. Do not add automatic retry, repair, fallback writes, version fabrication, replay or refund. A separate read-only reload may assess actual durable state without repairing it.

The reviewed adapter SHA-256 is `e64f1e77b28992f18dcef508ced936d97e232a0340a9b2132432408319aad783`. Product totals 1,221 SLOC, +3 over the prior accepted baseline. TL independently passed the full normal/storage/entry migration matrix, including all 24 actual storage fault cases and 79 entry checks; immutable source/result identities and evidence limits are in the linked acceptance. The previous missing source-visible final receipt/version limitation is removed on this route. The final readback requirement remains mandatory.

The workaround removal criteria are satisfied for this exact adopted graph. ETAS-0013 is technically Verified, not QA/formally Closed. A is PM-committed as `42435a1`. Subsequent [SESSION-CLI-001B independent acceptance](../agent/NEXT_TASKS_LOCAL_SESSION_TRYOUT.md#tl-independent-session-cli-001b-acceptance--2026-10-04) covers fresh-demo initialization and ordinary save/show; it moves this adapter unchanged to `src/nomo/metadata_store.es`, with total product SLOC now 1,336. B's PM feature commit remains separate. No upstream publication, general resume or broad capability claim is implied.

## Historical Scoped Workaround — 2026-10-03

The following context, decision and execution records describe the superseded isolated affected-graph workaround; they are retained for attribution and reproducibility, not current product instructions.

## Context

Public `Match(version)` checks but cannot execute on the reviewed isolated source pins. TL independently reproduced four failing spellings and two passing controls. The software bug prevents the prepared exact-version final publication. The existing public `put_versioned` path can express the required CAS without constructing Match in source; it does not return a prepared-write receipt to the application.

## Decision

Retain the approved protocol and substitute only the final write mechanism:

1. Confirm initial Pending with `prepare_put(..., Missing)` and `commit`, checking operation identity, target, Written backend version and `SqliteWalFull` receipt in source.
2. Append the single non-model bundle, verify its exact contents and reconstruction, and verify that the Pending row/version remain unchanged.
3. Publish through public `put_versioned` with that actual Pending backend-issued MemoryVersion. Never manufacture a version or replace CAS with Any/Exists/Missing or unconditional put.
4. Before reporting success, require `get_entry` to return the exact key and complete intended published Record, with an opaque version different from Pending. Return/refuse conservatively on mismatch. Separate-process reload still verifies unchanged final metadata around exact bundle validation.

No Nomo error/conflict handler, automatic retry, fallback write, second append, refund, duplicate charge or repair may be added. Unknown stops the save protocol without a successful projection or any following storage operation. Its source-level behavior differs by route:

- Initial prepared Pending commit exposes `WriteOutcome.Unknown`; the adapter returns `Err("metadata commit unknown; no retry")`, and save immediately returns that refusal before append. An ordinary caller may print a refusal or a generic `AFTER_STORE_CALL` marker. Such a marker is not a success marker and does not prove protocol continuation.
- Append and final `put_versioned` acknowledgement loss are runtime-terminal on this pinned route. Neither returns to the ordinary caller; no following application marker, console output, storage read or write is permitted in that invocation.

A separately invoked read-only reload assesses actual durable state without repairing it. This 2026-10-03 clarification corrects the documentation software bug in the earlier blanket no-next-marker wording; it does not change the approved protocol or authorize a product-code change.

## Source Evidence and Limits

At interpreter `481ff62`, `eval/memory_store.rs:184` turns `put_versioned` into `MemoryOperation::Put` with `WriteCondition::Match(expected)`. The version comes directly from the argument decoded as MemoryVersion. `driver/dispatch/memory_write.rs` derives the operation reference and verifies committed receipt kind, target and exact operation identity. Its Unknown path is Terminal, and `driver/dispatch/memory.rs` turns Terminal into a runtime fault. Non-commit/conflict paths do not imply source success; this slice has no retry/resumption handler.

Unlike the prepared route, `put_versioned` exposes unit to source. The new readback proves the full expected row and a version changed from Pending; it cannot compare with a final commit version that source never received, nor independently inspect the final receipt's durability. Do not claim either. This bounded decision relies on the pinned runtime's receipt checks and the already selected SQLite WAL/FULL backend, not arbitrary interchangeable Hosts. Retained backend evidence and actual lost-ack/conflict tests must support final acceptance.

Nomo still owns ordering, reconstruction and refusal policy. Concrete versioned calls remain in the metadata adapter and effectful composition; pure validation and budget/recovery rules remain unchanged, consistent with [SOLID](../architecture/SOFTWARE_DESIGN_PRINCIPLES.md).

## Cost and Verification

Current `metadata_store.publish` is 10 physical product SLOC, plus same-line import/call substitutions; it adds one metadata read. Its reviewed source hash is `1ecd23a2315fe1baf69ea2b03f9ed8a8ceec9699ed81069f9afa3e3699415c31`; the accompanying orchestrator hash is `036c771551e1bada345fdddf641aaf1811d2e64d19228480619f584e95bba598`. These are a review checkpoint, not frozen final delivery.

ENG's three separate-process CLI round-trips and repeated-save refusals at `/private/tmp/nomo-session-store-graph.fzpZsn/session-store-cases-ppa90d87/results.json` match those source copies. They are inspected ENG executions, not independent TL feature reruns. The earlier 19 negative cases at `session-store-cases-fvzujpvp` predate this change and must be rerun against final delivered code where applicable.

The earlier runner also has an evidence-retention software bug: it overwrites generated mode entries, retaining only the final input rather than immutable per-command inputs. ENG must preserve each case's entry, manifest/profile and source hashes in the final runner. Reported earlier outputs remain progress observations, not a fully replayable final delivery.

Acceptance still requires independent code review and key actual process/storage reproductions: final CAS success, real stale-version conflict, route-specific lost-ack behavior, exact final readback refusal and reload version-change refusal. For Pending loss, assert the exact refusal and absence of a successful projection or any following storage read/write/append; caller refusal logging may occur. For Append/Publish loss, assert no return-to-caller marker or following console/read/write. Keep actual committed-then-lost receipts separate from injected Unknown values. Require unchanged validator/default graph regressions, bounded codec cases and final SLOC inventory. This ADR does not check off these pending results or make full feature acceptance a prerequisite for continued in-scope coding.

## Alternatives and Removal

Verification outcome: [final TL acceptance](../agent/SESSION_STORE_001A_IMPLEMENTATION.md#final-independent-tl-acceptance--2026-10-03) independently reran the final code, including all three real round-trips and all 24 actual fault cases with the strengthened Pending assertions. Success, exact-version conflict, Pending/Append/Publish acknowledgement loss, changed publication readback and reload version changes meet the route-specific requirements above. Immutable inputs and final product/test hashes are retained. The earlier runner's input-retention and Pending-assertion software bugs are corrected. The source-visible final receipt limitation remains; these results verify the bounded workaround, not an upstream constructor fix or broader integration.

Changing spelling has failed the four constructor controls. Any/Exists/unconditional write weakens exact-version publication and is rejected. Forged constructors, local upstream patches and silent source-pin upgrades are outside scope. Waiting for an upstream fix is unnecessary for independent codec/failure work and the bounded alternative's validation.

Remove the workaround-specific function/call path once public Match works on a separately admitted dependency graph and the prepared final-publication route passes constructor, success/conflict, actual lost-ack and readback regressions. Keep the mandatory final readback and all safety semantics. Register status may become Mitigated only after scoped review passes; neither this decision nor that status constitutes an upstream fix or closure.

### Isolated Fix Verification Update — 2026-10-03

[ETAS-0013-VERIFY is independently TL-accepted](../agent/NEXT_TASKS_AFTER_SESSION_STORE_001A.md#tl-independent-etas-0013-verify-acceptance--2026-10-03) on the separately approved merged-fix graph. All 19 cases / 53 commands passed in ENG and independent TL stores, including a test-copy-only prepared publication using the actual Pending version, full receipt checks and exact returned-version/full-row readback. Final prepared commit Unknown returns an explicit refusal without any subsequent storage operation; unlike the retained `put_versioned` workaround, ordinary caller refusal logging is possible. This satisfies the scoped technical constructor/publication verification prerequisite on that graph, not adoption in the accepted product setup.

The PO release expressly excludes repository workaround removal and normal dependency migration. The repository adapter therefore remains unchanged and this ADR remains the active product decision. Any subsequent scoped adoption must preserve the exact receipt/readback guarantees and route-specific Unknown behavior; the isolated result is not permission to substitute code now or claim full migration/QA acceptance. Local ETAS-0013 remains Mitigated.

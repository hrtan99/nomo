# ADR-0011: Isolated Session Store Product Package

- Status: Historical isolated layout superseded by independently accepted SESSION-CLI-001B canonical integration on 2026-10-04. Source/counter and ordinary Docker runtime review passed; PM feature commit remains separate in its handoff.
- Date: 2026-10-03
- Owner / Technical approver: TL
- Related work: SESSION-STORE-GRAPH-001, SESSION-STORE-001A; later ETAS-ADOPT-0013 and SESSION-CLI-001B.
- Partially supersedes: ADR-0001's product-location convention for this package only. ADR-0010's historical counter pin remains evidence for earlier deliveries; a new counter revision must be independently reviewed and fingerprinted for this delivery.

## Context

### Canonical relocation update — 2026-10-04

The reversal condition below is now met: ETAS-ADOPT-0013 is independently accepted and PM-committed as `42435a1`, and PO approved the ordinary SESSION-CLI-001B entry. Move the nine storage modules into `src/nomo`, not a second maintained copy or an implicit package dependency cycle. Eight modules retain the accepted bytes; `session_cli` changes only its entry name to `run_session` and scoped documentation strings. The new initialization module and thin root entry also live in this counted canonical root. The manifest still declares one source root, `src`.

Pin the same physical-counting convention `nomo-physical-v2` at its new layout-specific fingerprint `2bf81841772a0da53c79f3ab0e77aecc1b3040a5883b1d16a4d0a9e142af5220`. Ten counter tests independently pass, including canonical inclusion, required-root refusal and rejection of any counted source left in the retired `packages/session-store/src` root. TL independently cross-counted **1,336 product SLOC / 1,508 raw lines / 21 Etas files**, +115 over A's 1,221. All moved and new product code is counted; no threshold or line-counting policy is relaxed. Keep examples/tests/scripts separately reported and preserve all earlier fingerprints as historical evidence.

The shell launcher is reviewed only as Docker argument/profile/mount wiring and directory admission checks; it contains no SQL, claim ownership, recovery or budget implementation. Those decisions remain in counted Etas. Supplementary Rust/Python fault observers and disposable generated sources are tests, absent from the ordinary user route. This responsibility review, not their directory names, supports their exclusion from product SLOC. Any later product logic in those helpers must be counted and separately reviewed.

The following isolated-layout decision describes the earlier release and is retained as history, not an instruction to restore the second product root. [Current B delivery and independent verification](../agent/NEXT_TASKS_LOCAL_SESSION_TRYOUT.md) govern runtime acceptance and feature closure.

The approved storage slice needs newer Memory/Session APIs while the default application and accepted ETAS-011 dependencies must remain unchanged. The root manifest sets `source.root = "src"`; existing verification runs `etas check --all`. ENG reports that placing the new modules under this source root exposes them to the old graph's all-files check even when the default entry does not import them. This ADR accepts an explicit package boundary without requiring an investigation into whether nested manifests happen to exclude files.

## Decision

Keep the new handwritten Etas product modules in `packages/session-store/src/nomo`, outside the root application's source tree. The package is product code, not test code or an excluded prototype. Keep test drivers and the fixture-only process entry under the existing test/engineering boundaries. Do not change the root manifest, root lock, accepted normal CLI/cache, default entries or the accepted pure validator.

Use a task-specific test manifest/copy on the separately approved isolated graph. Shared pure helpers may be copied from their existing source into that owned build copy and verified by hash; do not create hand-maintained second implementations. The fixture harness may assemble code/configuration and invoke the Etas program but must not implement product persistence or codec behavior in Python/Rust.

All handwritten product behavior in both roots contributes to one Core Product SLOC total. ENG must update the counter with an explicit new version and fingerprint, retain the existing physical-line convention, report each product root and the combined total, and reconcile the unchanged 744-SLOC baseline plus actual additions. Tests/examples/scripts retain separate totals; required runtime helpers count as product regardless of their directory or language. No threshold or accounting policy is relaxed. Copied build artifacts are reported as generated copies, not counted again as independently handwritten product; repository-maintained duplicate implementations would count separately.

The existing `tool-001a-verify.py` regression copy includes `src`, `tests` and `scripts`, not `packages`. A counter run there cannot silently become the authoritative whole-product total. ENG may copy the package source as well while keeping the accepted manifest's source root unchanged, or label that result as a partial fixture inventory and separately require the full-repository combined count. Either way, add a counter regression proving that the new product root contributes to the total. The full-repository inventory, not a convenient subset, governs the SLOC gate.

An authoritative report must verify that declared product roots exist; the current `rglob` implementation silently returns zero for an absent root. Test missing-root refusal as well as inclusion and per-root aggregation. Intentional partial copies must be explicitly labeled rather than silently accepted as complete. The regression wrapper also omits `examples`, so adding the product package alone does not supply every repository category. Count declared product source roots, not every file under `packages` regardless of responsibility; tests, temporary dependencies and generated outputs keep their separate classifications. Existing source-only probe results remain accepted-graph regressions, not proof the new package was checked.

## Options and Consequences

An independent package keeps source discovery and dependency compatibility explicit, at the cost of a second source root and a reviewed counter update. Keeping newer modules under the original `src` risks breaking the existing all-files checks; relying on unverified nested-manifest exclusion would obscure that boundary. Moving runtime behavior into fixtures or filtering it out of checks/counts is not an acceptable alternative.

This is an internal layout choice within already approved coding, not normal dependency migration, public packaging/distribution, a new entry point or permission to change storage scope. It adds no preliminary report or start gate. ENG may proceed; TL reviews the actual counter, code and isolated evidence independently, while PM retains staging and feature-commit ownership. Documentation stays local and uncommitted.

## Verification and Reversal Criteria

Verification outcome: [final independent TL acceptance](../agent/SESSION_STORE_001A_IMPLEMENTATION.md#final-independent-tl-acceptance--2026-10-03) confirms the unchanged normal source/manifest/lock, separate package checks and actual storage/failure runs. Pin `nomo-physical-v2`, SHA-256 `eb60949c1e26d4f58970b383d354bdc52e0a5f55581622577950f5bf997715f4`, for this delivery: nine tests and independent cross-count pass, including missing-root refusal and full-copy inventory. Product total is 996 SLOC (744 unchanged root + 252 package), 1129 raw lines, 16 files. This is the counter revision foreseen by this ADR, not a change to inclusion policy or thresholds. Historical counter/results in ADR-0010 remain unchanged; QA/milestone-wide confirmation is not inferred.

- Existing root `check --all` and affected regressions still run on accepted ETAS-011 with unchanged root manifest/lock and validator fingerprints.
- New package checks and actual save/reload tests use the recorded isolated pins/locks/origins/toolchain, with fixture/product responsibilities separated.
- Independent full-repository cross-count matches per-root and combined product totals; inclusion tests and counter fingerprint are recorded before scoped acceptance. No acceptance is inferred from this layout decision.
- If root discovery still includes `packages`, report the concrete failure rather than weakening old checks or silently migrating dependencies. Reconsider the package/test-manifest boundary.
- After a separately approved normal migration makes source co-location compatible, reassess whether this package remains useful; do not move files or restore the old counter automatically.

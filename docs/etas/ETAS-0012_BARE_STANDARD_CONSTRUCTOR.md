# ETAS-0012: Bare Standard Constructor Checks but Fails at Runtime

- Status: Triaged; local feedback preparation PM-closed with missing-artifact limits, not Upstream Ready.
- Type: INTERPRETER; checked frontend/interpreter compatibility software bug.
- Severity: S2, as recorded by TL in ETAS-013 section 9.
- Found and technically reviewed: 2026-09-15; registered by PM: 2026-09-22.
- Technical owner: ENG-AGENT / TL. Local feedback owner: ETAS-LIAISON under LIAISON-0012.
- Affected work: ETAS-013 isolated validation; not a blocker for TOOL-001A on accepted ETAS-011.
- Suspected upstream repository: etas-interpreter, coordinating frontend contract semantics.
- Upstream issue / duplicate search: not submitted / bounded September 22 Liaison search complete; no confirmed duplicate or fix. ETAS-0011 remains separate.

## Existing Evidence

This record summarizes [the engineering execution and independent TL disposition](ETAS-013_ISOLATED_VALIDATION.md#9-tl-independent-first-package-review--2026-09-15); PM did not perform a new runtime reproduction.

On the isolated Linux/arm64 graph, `Lookup.Unresolved` passes checking/effects but running the policy exits 3 with `InvalidArguments: import alias does not name a runtime value`. A canonical `ReconcileResult.Unresolved` control also fails. Invoked `Unresolved()` / `Expired()` forms pass the supported policy control. Renaming alone is therefore not the cause.

The existing fixture is `tests/fixtures/etas013/policy.es`. Exact execution commands, resolved dependency setup and retained canonical/renamed/control artifacts remain in sections 1, 4 and 5 of the evidence report. The report identifies the affected isolated graph, not the normal Nomo CLI. A verified standalone reproduction package is not delivered. [LIAISON-0012's draft](../agent/ETAS-0012_LOCAL_FEEDBACK_DRAFT.md) distinguishes surviving fixture/profile templates from missing original canonical/renamed/control artifacts and graph identity files. PM closed that local preparation with the explicit gap; ETAS-013-RECOVER owns exact evidence recovery or narrowly scoped new controls. No cause of missing files or new runtime result is inferred.

## Expected Behavior and Attribution

TL inspected core `375a6a0` standard constructor declarations, frontend `59b2115` checked-value handling, and interpreter `481ff62` import evaluation. These existing revisions distinguish the isolated finding from the accepted graph; no new repository hash inventory is required.

Frontend deliberately types an imported zero-argument standard constructor as its output value. Interpreter evaluation instead accepts standard values (with a special Option.None case), not the constructor Flow, then rejects execution. Checking and execution should agree. Matching runtime construction is the direct remedy for the inspected implementation; an explicit language decision to disallow the spelling would instead require consistent checker rejection. No uninspected normative specification guarantee is asserted.

## Impact, Workaround and Verification

Use the already-tested invoked forms only in the isolated policy control. This adds no Nomo product workaround or approved storage protocol. The bare policy test remains a failure observation; do not call the entire policy suite passing.

Fix verification requires canonical and renamed bare forms to follow the chosen checked/runtime contract, while invoked controls and conservative outcome handling remain correct. No fix, normal migration, QA verification or closure is recorded.

TL classification and scope are already settled for local preparation. No repeat approval is needed unless evidence materially changes them. Publication is a separate action; no new Issue or comment is authorized by registration.

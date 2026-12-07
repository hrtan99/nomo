# ADR-0009: Bounded Foundation Step Validation

- Status: Accepted for the local workaround; implementation independently verified 2026-09-10
- Date: 2026-09-10
- Owner / Approver: TL
- Related: [D-10 / FOUNDATION-001](../agent/M2_FOUNDATION_IMPLEMENTATION.md), [ETAS-0010](../etas/ETAS-0010_PARSE_ERROR_ABI.md)
- Supersedes: none; ADR-0008 remains Proposed

## Context and Decision Drivers

D-10 requires a positive step limit and permits small concrete implementation decisions without a new preliminary report or PO approval. The accepted runtime has a software bug on the failure-result path of `std.text.parse_i32`; malformed configuration must still produce an explicit product error.

## Options and Decision

Accept an Etas-only finite string-to-integer mapping for canonical decimal values `1` through `16`. Reject every other string before starting the turn. This is a FOUNDATION-001 implementation bound, not a PO-prescribed numeric range or a general parser. State it in help, diagnostics and delivery documentation.

Waiting for an upstream fix would unnecessarily stop this independent slice. A new parser or a non-Etas runtime adds complexity and is not needed. Do not introduce either or change the dependency graph.

## Consequences

The reviewed in-progress mapping occupies seven physical product SLOC (match opening, four value rows, fallback and closing), plus the existing range check. Final whole-slice SLOC remains ENG delivery evidence subject to independent TL measurement. The principal compatibility cost is rejection of alternative numeric spellings such as `01` and `+1`; this is explicit, not silent coercion. No storage, real-tool, cancellation or full P0 acceptance is implied.

## Verification and Reversal Criteria

ENG tests `1` and `16`, exhausted-step behavior, and rejection of `0`, `17`, negatives, malformed/oversized numbers and noncanonical spellings. TL reviews actual implementation/tests before foundation acceptance. Keep ETAS-0010 open; approve Mitigated only after these tests pass independently.

Verification update, 2026-09-10: TL independently ran the complete foundation suite including every canonical value 1..16 and the negative/budget cases above. ETAS-0010 is Mitigated, not fixed; the bounded foundation is TL-accepted in the D-10 handoff.

Revisit when configuration requirements or the approved runtime change. Remove the mapping after an approved runtime correctly exposes valid and invalid parse results, replacing it with ordinary parsing and explicit range validation while preserving the documented configuration contract. No upstream publication or dependency migration is authorized here.

# ETAS-0010: parse_i32 failure cannot cross the checked pure ABI

- Status: Mitigated; TL independently reproduced the software bug and verified the local configuration workaround on 2026-09-10; not fixed
- Type: INTERPRETER (standard-library ABI integration)
- Severity: S2
- Found: 2026-09-10
- Technical owner: ENG-AGENT / TL
- Affected work: M2 / FOUNDATION-001 configuration validation
- Suspected upstream owner: etas-interpreter; coordinate with etas-core standard-library declarations/builtin representation
- Upstream Issue: not submitted; duplicate search completed 2026-09-10, no match found in inspected interpreter/core Issues or relevant changes
- ETAS-LIAISON: LIAISON-0010 preparation PM-closed on 2026-09-14; [local Issue draft](ETAS-0010_UPSTREAM_ISSUE_DRAFT.md) and [search/owner handoff](../agent/ETAS-0010_LIAISON_HANDOFF.md) retained. PUB-0010 separately tracks publication authority; UPSTREAM-CHECK-002 and LIAISON-0010-COMPARE are now PM-closed; the September 15 source comparison is retained below. No public submission is claimed; product status stays Mitigated.

## Evidence and Attribution

ENG reports that a source call to `std.text.parse_i32("abc")` with `Ok` / `Err` matching typechecks, but execution produces:

```text
UnhandledRuntimeError: checked pure builtin StdIntrinsicId(21): UnsupportedValue("checked pure intrinsic ABI does not support result type TypeId(17): Named(std.text.ParseError)")
```

ENG supplied a [standalone reproduction](../../examples/repros/ETAS-0010/README.md) and actual commands in the [D-10 handoff](../agent/M2_FOUNDATION_IMPLEMENTATION.md). TL independently reran it in the unchanged offline container on 2026-09-10:

```bash
docker compose run --rm --no-deps --tty=false --volume "$PWD:/workspace:ro" dev etas check /workspace/examples/repros/ETAS-0010
docker compose run --rm --no-deps --tty=false --volume "$PWD:/workspace:ro" dev etas run /workspace/examples/repros/ETAS-0010 --args 3
docker compose run --rm --no-deps --tty=false --volume "$PWD:/workspace:ro" dev etas run /workspace/examples/repros/ETAS-0010 --args abc
```

Results were respectively exit 0 (one checked file), exit 0 (`run value` i32 `3`), and exit 3 (`analysis::UnhandledRuntimeError`, unsupported `std.text.ParseError`). The invalid case should instead return i32 `-1` through the source `Err` branch. Its actual diagnostic uses TypeId(16); type IDs vary by program and are not the contract. Liaison subsequently completed duplicate search and local draft preparation; publication remains pending. Preparation readiness does not change the Mitigated status or establish an adopted fix.

TL independently inspected the accepted cached sources, without editing or executing candidate code:

1. Core `crates/etas_std/src/modules/core/text.rs` declares the support type `ParseError` and `parse_i32(string) -> Result[i32, ParseError]`.
2. Core `crates/etas_builtin/src/text/string.rs:99` returns `ResultOk(I32)` for valid input and `ResultErr(String(error))` for invalid input.
3. Interpreter `crates/etas_interpreter/src/intrinsic/pure/abi/output.rs`, `from_builtin_for_type`, recursively converts the `ResultErr` payload against its declared error type. `AbiShape::Unsupported` produces the reported diagnostic before a language-level `Err` value can be matched.

Expected behavior follows the shipped standard-library result signature: invalid input returns a source-observable `Err`, not an unhandled ABI conversion failure. Attribution is to the standard-library/interpreter boundary, not Nomo argument parsing. This is a software bug with independently confirmed runtime evidence and static corroboration, not a static-only reporting disposition.

## Environment

Accepted ETAS-011, existing offline Linux/aarch64 Docker. CLI `eb3d22b10f30fd1d5b4a376d896fec866efe964b`; core `9c9d3a17b007745c81e03bb49c977c9f65454b6f`; interpreter `5de9203109c75746f53e8e6bd8083fbd932f73bc`. Revisions identify the cached source call chain inspected above, which the Nomo package lock alone does not identify.

TL's same-day read-only baseline check found CLI SHA256 `0dead4ce2fd435a2c711629a7197bc0da041ed7ad2ff241f2f4f9b3ef17fbaad`, Nomo `etas.lock` SHA256 `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b`, and integration `Cargo.lock` SHA256 `3e8bfec4e09a57b52bcf4bb29f9e8c394eb91e23eadf1eb8287de9a2ff8e60d1`. CLI/core tracked and index trees were clean.

## Impact, Workaround and Closure

FOUNDATION-001 may continue with the local Etas finite configuration mapping in [ADR-0009](../decisions/ADR-0009-foundation-step-validation.md). Only canonical decimal strings `1` through `16` are accepted; all other values receive a deterministic configuration error. No generic integer parsing is claimed. This is a bounded workaround, not an upstream fix or full foundation acceptance.

TL independently ran `bash scripts/foundation-001-verify.sh` in the same container: the 70-assertion revision passed, including all canonical step values 1..16, both exhaustion points, and rejection of 0, negative/out-of-range, malformed, overflowing and noncanonical spellings. The seven-line finite mapping plus range validation is therefore Mitigated, not fixed. After an unrelated oversized line-command validation software bug was corrected, TL independently reran the final 74-check suite successfully and accepted the bounded foundation in the D-10 handoff.

Preserve valid and invalid parse cases for the upstream regression; remove the mapping after an approved dependency update correctly returns both `Ok` and `Err` and Nomo range-validation tests pass. No dependency migration or upstream publication is authorized by this record. Fix reference, post-fix result, QA verification and formal closure are pending.

## Liaison Preparation — 2026-09-10

[Recorded search evidence](../agent/ETAS-0010_LIAISON_HANDOFF.md#actual-read-only-search--2026-09-10) covers all listed interpreter/core Issues/PRs, title/body/comment searches for `parse_i32`, `ParseError` and `"checked pure"` (zero matches), and relevant candidate changes. No duplicate or confirmed fix was found. The inspected interpreter #5/core #14 candidates retain the relevant declaration/builtin/ABI paths; no candidate execution is claimed. Attribution and expected behavior match the accepted TL disposition, so no repeat technical approval is requested.

The [local draft](ETAS-0010_UPSTREAM_ISSUE_DRAFT.md) reuses the exact standalone example and valid/invalid evidence. No upstream publication is authorized yet: GOV-006 remains unresolved and D-08 covered only core #10. PM must record the applicable publication decision. FOUNDATION-002 continues independently of this feedback task.

## September 15 Targeted Comparison — PM Closure

The [Liaison comparison](../agent/NEXT_TASKS_2026-09-15.md#liaison--liaison-0010-compare-2026-09-15) inspects interpreter #6/#13 and exact main/reported/branch source references. These are related ABI work, not confirmed duplicates or established exact-case fixes. The inspected call chain retains the incompatible ParseError conversion; this is source inference with explicit limits, not a new runtime result or a claim about all upstream work. No essential evidence remains unavailable for this bounded comparison. PM closes LIAISON-0010-COMPARE without repeating unchanged TL attribution review; keep the accepted mitigation and PUB-0010 decision unchanged.

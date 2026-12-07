# ETAS-0011: Imported array_push Callability Disagrees Between Checking and Execution

- Status: Triaged; contract clarification pending, not Upstream Ready
- Type: SPEC (source call-form contract; implementation ownership not yet settled)
- Severity: S3 (developer-facing callability/diagnostics; supported product method path is unaffected)
- Found: 2026-09-10 exploratory observation; independently reduced/confirmed 2026-09-14
- Technical owner: ENG-AGENT / TL
- Affected work: ETAS-014; observed during FOUNDATION-002, not a foundation blocker
- Suspected routing: etas specification/standard-library contract, then etas-frontend or etas-interpreter according to that contract; etas-core supplies declaration metadata
- Upstream Issue / duplicate search: not submitted / bounded search delivered 2026-09-14; frontend #2 is related, not a confirmed duplicate. See [Liaison evidence](../agent/ETAS-0011_CONTRACT_HANDOFF.md).
- Liaison: LIAISON-0011 local preparation PM-closed on 2026-09-15; PUB-0011 separately awaits a decision on the exact clarification comment. The technical disposition below is unchanged.

## Independent Evidence

TL reran the paired fixtures and read the actual accepted declaration and interpreter call paths on 2026-09-14. Both fixtures contain only an array `[1]`, an append of `2`, and return of index 1; their own manifests require no Host grant. Keep the existing diagnostic fixtures under `tests/fixtures/etas014/` as authorized by ETAS-014; no duplicate reproduction code or product adapter is needed.

```bash
docker compose run --rm --no-deps --tty=false --volume "$PWD:/workspace:ro" dev bash scripts/etas-014-verify.sh
```

| Fixture / command in container | Exit | Result |
|---|---:|---|
| `etas check /workspace/tests/fixtures/etas014/imported` | 0 | One file checked |
| `etas run /workspace/tests/fixtures/etas014/imported` | 3 | `analysis::InvalidArguments: import alias does not name a runtime value`, line 7 |
| `etas check /workspace/tests/fixtures/etas014/method` | 0 | One file checked |
| `etas run /workspace/tests/fixtures/etas014/method` | 0 | i32 value `2` |

The imported form is `import std.collections.array_push; array_push(values, 2)`. The working form is `values.push(2)`. Verifier exit 0 asserts the observed disagreement; it does not mean that the imported form works or that this software bug is fixed. The earlier exploratory exit-1 statement is superseded for this exact reduced invocation by independently observed exit 3.

## Contract and Attribution

Accepted core `crates/etas_std/src/modules/core/collections.rs:141` declares a generic `push(Array[T], T) -> Array[T]` operation with no effects, documented as returning a new array with the value appended. Lines 222–242 register the symbol `array_push` as a Flow and attach `.with_value_method(...)`. `decl/flow_decl.rs:87` explicitly binds the receiver-method spelling `push`; it does **not by itself establish a separate public free-function guarantee**.

Accepted interpreter `eval/callee.rs`, `resolve_static_call_target_for_call`, resolves imported aliases through intrinsic descriptors or source flow/agent items. An unresolved runtime alias can fall through to `eval/const_expr.rs:199–215`, which only obtains standard value aliases or source top-level values before emitting the observed diagnostic. The method path has its own `push` handling in `eval/method/collections.rs` and passes the paired runtime test.

This warrants a separate software-bug record for the inconsistent/unclear source callability contract. Under the defect process, classify SPEC first because the supported direct-import contract has not been established; do not claim a proven interpreter violation or demand a new free-function feature. Expected resolution: clarify the intended spelling and align checking/execution/diagnostics. If direct calls are supported, both forms must run with the same value; if the name is method metadata only, reject the unsupported direct call at checking with a useful diagnostic and retain the working method form. Final implementation owner follows that decision. No broad language audit is requested.

## Environment, Impact and Closure

Existing offline Linux/aarch64 Docker, accepted ETAS-011: CLI `eb3d22b`, core `9c9d3a1`, interpreter `5de9203`, frontend `f24b445`. These revisions identify the cached declarations/call-chain inspected; Nomo's package lock alone does not identify that source. CLI SHA256 `0dead4ce2fd435a2c711629a7197bc0da041ed7ad2ff241f2f4f9b3ef17fbaad`; integration lock `3e8bfec4e09a57b52bcf4bb29f9e8c394eb91e23eadf1eb8287de9a2ff8e60d1`; package lock `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b`. No candidate, dependency or environment changes.

Nomo already uses the explicitly bound receiver method and its accepted state tests pass. No new compatibility shim, required non-Etas runtime or workaround SLOC is introduced; do not remove idiomatic `.push` merely to close this record. FOUNDATION-002 remains independently accepted. Paired fixtures cost 41 test SLOC plus 7 script SLOC in total, with no product growth (see [ENG evidence and TL disposition](../agent/NEXT_TASKS_2026-09-14.md)).

Closure requires an authoritative call-form contract, aligned checked/runtime regression on an approved dependency update, and the normal QA/closure evidence. No fix reference, duplicate disposition, upstream publication or post-fix acceptance is claimed. PM may assign a separate bounded contract/duplicate-search handoff; this record does not authorize outgoing content.

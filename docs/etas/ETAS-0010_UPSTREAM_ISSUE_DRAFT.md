# Local Issue Draft — ETAS-0010

- Preparation: PM-closed on 2026-09-14; exact publication decision remains pending under PUB-0010; not submitted. Refresh the dated duplicate/fix search before any authorized submission.
- Proposed repository: `etas-project/etas-interpreter`, coordinating with `etas-project/etas-core` on the standard declaration/builtin representation.
- Evidence: [TL-verified record](ETAS-0010_PARSE_ERROR_ABI.md), [standalone reproduction](../../examples/repros/ETAS-0010/README.md), and [search/owner handoff](../agent/ETAS-0010_LIAISON_HANDOFF.md).
- Publication boundary: only the proposed title and body below are candidates for publication. Local preparation is authorized; a public Issue/comment requires the applicable PM/PO publication decision. GOV-006 remains unresolved and D-08 covers only core #10.

## Proposed title

std.text.parse_i32 invalid input fails checked pure ABI conversion before Err matching

## BEGIN OUTGOING BODY

`std.text.parse_i32` declares `Result[i32, ParseError]`. A checked program can match `Ok` and `Err`, but invalid input raises an unhandled checked-pure ABI conversion error before the `Err` branch runs. Valid input succeeds. This is a standard-library/interpreter integration software bug.

### Standalone example

`etas.toml` (no package dependencies or Host profile):

```toml
[package]
name = "etas-parse-error-repro"
version = "0.1.0"
edition = "2026"

[source]
root = "src"

[[bin]]
name = "parse-error-repro"
module = "app.main"
flow = "main"
```

`src/app/main.es`:

```etas
module app.main;

import std.text.parse_i32;

flow main(args: Array<string>) -> i32 {
    let parsed = parse_i32(args[0]);
    return match parsed {
        Ok(value) => value,
        Err(error) => -1,
    };
}
```

Commands from the standalone project directory:

```bash
etas check .
etas run . --args 3
etas run . --args abc
```

These are the recorded commands with the project path normalized to `.`; the project takes exactly one argument. Both engineering and independent technical review observed:

| Case | Expected | Observed |
|---|---|---|
| Check | Typechecks | Exit 0; one checked file |
| Input `3` | Source result i32 `3` through `Ok` | i32 `3`; CLI exit 0 |
| Input `abc` | Source result i32 `-1` through `Err` | CLI exit 3; `analysis::UnhandledRuntimeError` |

Essential diagnostic from the original engineering run:

```text
UnhandledRuntimeError: checked pure builtin StdIntrinsicId(21): UnsupportedValue("checked pure intrinsic ABI does not support result type TypeId(17): Named(std.text.ParseError)")
```

Numeric type IDs vary by checked program; the independent run used TypeId(16). CLI process status is distinct from the source return value.

### Environment and attribution

Reproduced on 2026-09-10 in offline Ubuntu 26.04 Linux/aarch64 Docker, using CLI `eb3d22b10f30fd1d5b4a376d896fec866efe964b`, core `9c9d3a17b007745c81e03bb49c977c9f65454b6f`, and interpreter `5de9203109c75746f53e8e6bd8083fbd932f73bc`. The example requires no Host grant or network.

Core's [standard declaration](https://github.com/etas-project/etas-core/blob/9c9d3a17b007745c81e03bb49c977c9f65454b6f/crates/etas_std/src/modules/core/text.rs) exposes the support type `ParseError`; the [builtin](https://github.com/etas-project/etas-core/blob/9c9d3a17b007745c81e03bb49c977c9f65454b6f/crates/etas_builtin/src/text/string.rs) returns `ResultErr(String(error))`. Interpreter [checked output conversion](https://github.com/etas-project/etas-interpreter/blob/5de9203109c75746f53e8e6bd8083fbd932f73bc/crates/etas_interpreter/src/intrinsic/pure/abi/output.rs) recursively converts that payload against the declared error type, then rejects its unsupported ABI shape. Routing here for checked-value conversion, with core coordination on representation.

### Impact and fix condition

Malformed numeric configuration cannot reach ordinary source error handling. Our S2 mitigation accepts only a finite set of canonical decimal configuration values; it is not a general parser or an upstream fix. Remove it after an approved runtime correctly returns both `Ok` and `Err` and configuration range/invalid-input regressions pass.

Read-only search on 2026-09-10 found no matching interpreter/core Issue or PR. The inspected interpreter #5 and core #14 candidates do not change these parsing/ABI files; those candidates were not executed for this report.

## END OUTGOING BODY

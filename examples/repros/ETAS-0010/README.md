# ETAS-0010: parse_i32 error-result ABI software bug

This standalone, pure Etas project is engineering evidence for the local defect record, not an upstream submission. It takes exactly one argument. It requires no Host grant or network access and does not form part of Nomo's runtime.

In the existing accepted Linux/aarch64 container:

```bash
etas check /workspace/examples/repros/ETAS-0010
etas run /workspace/examples/repros/ETAS-0010 --args 3
etas run /workspace/examples/repros/ETAS-0010 --args abc
```

Accepted ETAS-011 CLI `eb3d22b`, core `9c9d3a1`, interpreter `5de9203`: check exits 0; valid input returns i32 `3` and exits 0; invalid input exits 3 with `analysis::UnhandledRuntimeError` / unsupported `std.text.ParseError` ABI type, instead of reaching the `Err` branch and returning `-1`. CLI process status is distinct from the source return value.

The checked program's type ID is not stable across programs. Attribution, severity, workaround removal criteria and review status are in [the local defect record](../../../docs/etas/ETAS-0010_PARSE_ERROR_ABI.md); raw command/output evidence is in [the foundation handoff](../../../docs/agent/M2_FOUNDATION_IMPLEMENTATION.md). Liaison owns any later upstream publication.

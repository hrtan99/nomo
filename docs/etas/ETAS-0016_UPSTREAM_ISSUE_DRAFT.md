# ETAS-0016 — Typed CommandResult Access

- Status: Exact title/body approved by PO; connected-GitHub publication attempt failed on 2026-10-27 with HTTP 403 / FORBIDDEN (`Resource not accessible by integration`). No Issue URL/number returned. Local status remains S1 / Triaged, not Submitted or fixed.
- Type / severity: LANG-GAP / CORE-HOST / INTERPRETER; S1 for Nomo's unreleased P0 verification-result consumer.
- Approved recipient: one Issue in `etas-project/etas-core`, with interpreter coordination; [PUB-0016 authority and actual attempt](../agent/PUB_0016_COMMAND_RESULT.md).
- Technical basis: [registered record](ETAS-0016_COMMAND_RESULT_PROJECTIONS.md) and [independent TL source-only finding](../agent/HARNESS_WORK_001A_READ_EDIT.md#tl-commandresult-source-only-finding--2026-10-27).
- Duplicate search: Fourteen bounded connected-GitHub queries and related-report inspection completed; local preparation is PM-closed. Three narrow pre-publication queries found no confirmed duplicate/fix. The single authorized creation call was denied; see [actual result](../agent/PUB_0016_COMMAND_RESULT.md#actual-publication-attempt--2026-10-27). No supported extraction workaround or successful submission is claimed.

## Proposed Issue Title

Expose typed CommandResult exit status and output bytes

## Proposed Issue Body

The public `std.host.command.run` signature returns CommandResult, but on the recorded graph we could not identify a supported ETAS source path to extract its exit status and exact stdout/stderr bytes. This software bug blocks an unreleased verification-command consumer that needs to assess an authorized build/test result. Independently released read/edit work can continue.

A source identity control importing `std.host.command.CommandResult` and returning its argument passes both check and effects. A second one-file project contains:

```etas
module app.main;
import std.host.command.CommandResult;

public flow exit_value(result: CommandResult) -> i32 { return result.exit_code; }
public flow stdout_value(result: CommandResult) -> bytes { return result.stdout; }
public flow stderr_value(result: CommandResult) -> bytes { return result.stderr; }
public flow main() -> i32 { return 0; }
```

The four retained compiler commands have these results (the project paths are abbreviated):

| Project / command | Exit | Observation |
| --- | ---: | --- |
| Identity / `check --all` | 0 | Import and identity signature accepted |
| Identity / `effects --flow identity` | 0 | Empty escaping/requested/default sets; local, Deterministic |
| Fields / `check --all` | 1 | UnknownField for all three fields |
| Fields / `effects --flow exit_value` | 1 | Same three errors, despite empty-action stdout |

The diagnostic is `error[type::UnknownField]: cannot access field` followed by the respective field name and `on this value`. Neither project constructs or executes a Command: four compiler commands, zero Command dispatches. The observer's overall success means it verified these expected control/refusal outcomes, not that result extraction worked.

The retained public module registers CommandResult as an opaque Support type and exposes command construction/env/cwd/stdin/run without result getters. Field rejection is consistent with that opaque contract, rather than independently establishing a checker software bug. Interpreter field access has no CommandResult case. Generic Message.cast first requires HostValue projection, which also lacks CommandResult encoding; static review did not establish a workaround. Rust tests accessing internal fields are separate from application-source reachability.

Please provide or document a typed source route: for example `exit_code(CommandResult) -> i32` and `stdout/stderr(CommandResult) -> bytes`, or supported fields with matching checker/runtime projection. Output should remain arbitrary bytes so the caller chooses decoding. An existing supported extraction path would also resolve the API question.

Observed environment: Linux/arm64, normal release/all-features `etas 0.1.0`; selected executable SHA-256 `b07ca3d79e7efd3ead3e6e162e3bfcfad97e7f9827da441aff79808d98e9a81f`. The frozen graph is:

| Component | Revision |
| --- | --- |
| CLI | `767ea6ab8b19fed412a6057922fc1d81fa4077c1` |
| core | `56c50906e31acc7b4ee2e0ac858582684c013256` |
| frontend | `f908b216a6ef37f445ccda800bb7041e76323db6` |
| interpreter | `29db25d5e0992ffcefe30757a291cc44142c2d4f` |

The original checks use 4 GiB / four CPUs / 256 PIDs, swap 0, peak 223,649,792 bytes and zero memory-limit/OOM events. No command-result runtime extraction, candidate fix or behavior on another graph has been verified. Preferred routing is core's public standard API with interpreter coordination; the exact repair is open.

## Local Provenance and Publication Boundary

[Exact retained results](../agent/evidence/harness-work-001a/20261027/command-result-source/results.json) bind both one-file projects, argv, stdout/stderr, compiler identity and resources. PM read-only matching confirms all four input hashes and eight raw streams. [Technical record](ETAS-0016_COMMAND_RESULT_PROJECTIONS.md#source-basis-and-workaround-status) links the frozen public API and projection sources.

Liaison independently rechecked those four retained input identities and compared all eight raw streams with the result record, with zero mismatches. The original two sources contain no Command construction/run. Both existing manifests use edition 2026, source root `src`, no package dependencies, an empty-policy local-static profile and approval deny. No new project or compiler/runtime invocation was made. The existing TL evidence mode remains `static call-chain bug; no end-to-end reproducer required`, supported by the source-only compiler controls.

Bounded related reports include [core #5](https://github.com/etas-project/etas-core/issues/5) (Command construction), [core #3](https://github.com/etas-project/etas-core/issues/3) (Host time/output capture limits), [interpreter #1](https://github.com/etas-project/etas-interpreter/issues/1) (Console occurrence replay), and [interpreter #13](https://github.com/etas-project/etas-interpreter/issues/13) / [PR #16](https://github.com/etas-project/etas-interpreter/pull/16) (generic ABI/projection performance). Their inspected material does not establish typed source extraction for CommandResult. Exact searches and distinctions, including umbrella/copy-related results, are in the local handoff; this is not an exhaustive absence claim.

These local links are provenance, not approved public attachments. PO subsequently approved this exact title/body/recipient and its execution notice under PUB-0016. The one connected-GitHub creation attempt returned HTTP 403 / FORBIDDEN; no URL/number was returned and no alternate publishing route was used. The approved outgoing body above remains unchanged. Status stays S1 / Triaged with no confirmed workaround; public submission has not succeeded. Other public comments/uploads remain outside scope. Product acceptance of command-result extraction still requires focused checker/runtime evidence and adoption; the independent read/edit coding queue continues.

# ETAS-005 Command Host Service Boundary Evidence

- Work item: ETAS-005
- Status: Closed as a completed validation work item; three tracked S1 blockers remain
- Owner: Agent Engineer (ENG-AGENT)
- Evidence date: 2026-09-04
- Canonical environment: Ubuntu 26.04 LTS, `linux/arm64`, UID/GID `10001:10001`, no capabilities, read-only container root, network disabled

## 1. Outcome

The locked Etas Command Host substrate correctly executes an allowlisted command, preserves a non-zero exit code and both output streams, preserves argument boundaries, forwards stdin and explicitly supplied environment values, clears inherited environment values, and rejects both a missing checked grant and a missing program allowlist entry before spawn.

The same substrate does not meet Nomo's command lifecycle boundary. `LocalCommandClient` ignores the request's `ExecutionBudget`, captures output without a configured bound, and waits without a cancellation branch, `kill_on_drop`, process-group ownership, or descendant cleanup. A command with a 50 ms budget completed successfully after 312–319 ms. Cancelling the caller task dropped the request Future but left the command PID alive; the validation harness then terminated and confirmed reaping of that process so the probe itself left no orphan behind.

The standard-library command flow is also not reachable from a normal CLI entry. `Command` is a support type with no source constructor. The checker rejects a record-shaped value as `std.host.command.Command`, while `etas run --flow` requires the selected entry to have the fixed `Array[string] -> i32` signature and therefore rejects a `Command`-typed entry before argument decoding. The lower-level host results are feasibility and gap evidence, not CLI end-to-end success.

These are upstream software bugs requiring TL classification. The lifecycle/output finding is in the locked `etas-core` Command Host implementation; the source/CLI reachability finding spans the standard support type, interpreter value injection, and Etas CLI entry contract. They block reliable use by Nomo `TOOL-003` and the P0 cancellation/no-orphan acceptance path. No workaround or downstream patch was added.

## 2. Reproduction

Run the complete matrix in the canonical, network-disabled container:

```bash
docker compose run --rm --no-deps --tty=false dev \
  /workspace/scripts/etas-005-verify.sh
```

The script verifies the locked etas-core base, clean index, and reviewed ETAS-003 diff identity; checks the language surface and runtime profile; runs both CLI reachability probes; asserts the locked command implementation still has the audited lifecycle shape; copies the Rust probe to an ephemeral Cargo-volume directory; compiles offline; runs the host matrix; cleans its command process; and removes temporary build state.

## 3. Expected and Actual Matrix

| Case | Expected boundary | Actual result | Process/API result |
|---|---|---|---|
| CLI command surface | Checked wrapper for `std.host.command.run` | One source file checked | `etas check` exit 0 |
| Phase 1 readiness | Command flow requires a runtime host | `RuntimeRequiredInPhase1` for `Command` | `etas check --phase1` exit 1 |
| Runtime profile | Only the two declared command programs; local-static policy; no filesystem/network access | Programs `/bin/sh` and `/usr/bin/python3`; `LocalStatic`; filesystem `None`; empty network endpoints | `etas run --print-runtime-profile` exit 0; fingerprint `fnv1a64:0f11babf0032df32` |
| CLI source construction | Source can create the first checked `Command` value | Record with `argv`, `env`, `cwd`, and `stdin` is not assignable to `std.host.command.Command` | `etas check` exit 1; `type::Mismatch`; expected gap |
| CLI typed entry input | CLI can inject a `Command` support value into the checked wrapper | CLI requires `flow run_command(args: Array[string]) -> i32` | `etas run --flow run_command` exit 1; `analysis::InvalidEntry`; expected gap |
| Success | Allowlisted command returns exit 0 and exact output | Exit 0; `ETAS005_OK`; empty stderr | Host response `Ok` |
| Non-zero exit | Process failure is returned as data with both streams | Exit 7; stdout `ETAS005_OUT`; stderr `ETAS005_ERR` | Host response `Ok(CommandOutput)` |
| Arguments, environment, stdin | Preserve literal argv boundaries and stdin; pass only explicit environment | Space/glob-like arguments and stdin preserved; explicit value present; inherited `HOME` and public `NOMO_GATEWAY_CLIENT_TOKEN` sentinel both reported `unset` | Exit 0 |
| Large output | Capture a useful large response without truncation or deadlock | Exactly 1,048,576 bytes on stdout and 1,048,576 bytes on stderr | Exit 0; 2,097,152 transient bytes |
| Bounded output | Enforce a configured maximum or return a typed overflow result | Full 2,097,152 bytes captured; request/profile expose no limit | Expected gap; no configured exit/diagnostic exists |
| Missing checked grant | Reject before spawning even when the program is allowlisted | `AuthorityDenied`, checked `Command.run` grant required; marker absent | Expected API error |
| Missing program allowlist | Reject before spawning even with the checked grant | `AuthorityDenied`, command not allowlisted; marker absent | Expected API error |
| Timeout | Stop work at the request's 50 ms execution deadline | 300 ms sleep completed after 312–319 ms with exit 0 | Expected gap; budget ignored |
| Cancellation | Dropping/cancelling the request Future terminates owned work | Caller task cancelled; command PID remained live after 100 ms | Expected gap |
| Orphan cleanup | Cancellation reaps the process and owned descendants | Command PID survived Future drop | Expected gap; test harness sent termination and confirmed reaping |

The lower-level probe reports seven passing host cases and four expected lifecycle/output gaps. The CLI adds two passing configuration/surface cases and three separately reported expected gaps (constructor, typed entry, and locked lifecycle source). The verification script exits 0 only when the known-good behavior and all expected gaps reproduce, and it fails closed if the locked implementation changes and requires re-audit.

## 4. Authority, Environment, and Failure Boundaries

- Execution requires both a checked `HostActionGrant::allow("Command", "run")` and an exact program match in `CommandPolicy`. Each denial was tested independently with a marker command; neither denial reached spawn.
- The command sandbox authorizes the executable path, not its arguments. This matrix intentionally uses only fixed fixture arguments under an exact `/bin/sh` or `/usr/bin/python3` allowlist; it does not claim that allowlisting a general shell is suitable for Nomo product policy.
- `LocalCommandClient` calls `env_clear()` and then applies `CommandRequest.env`. The probe launches itself with a public `NOMO_GATEWAY_CLIENT_TOKEN` sentinel and confirms that an explicitly requested variable crosses the boundary while inherited `HOME` and the gateway credential sentinel do not. No real credential is read or persisted.
- A non-zero child exit is not a Host transport failure. The response remains `Ok`, with exit code and both byte streams preserved for caller policy.
- Stdout and stderr are fully buffered by `wait_with_output`. The committed probe bounds its own transient data at 1 MiB per stream, but Etas exposes no product-side cap and no typed overflow behavior.
- The timeout probe uses the normal run-owned `ExecutionBudget` with `TimeBudget { max_millis: 50 }`; the command path never checks its deadline. This is distinct from a command-specific timeout setting, which also does not exist.
- The cancellation probe aborts the async caller after the child has written its PID, which drops `execute()` while `wait_with_output()` is pending. The direct child uses `exec /bin/sleep` so PID liveness is unambiguous. Etas leaves it running; only the fixture cleanup terminates it.
- No background process escapes the validation container. The harness confirms the PID is gone before returning, and Docker's init boundary remains a final containment layer if the probe itself fails.

## 5. Suspected Etas Issue Handoff

### Command lifecycle and output controls

The locked `etas_host::command::LocalCommandClient` spawns with piped streams and awaits `child.wait_with_output()`. Unlike the model and stream paths, it does not consult `request.budget.deadline()`, select on cancellation, set `kill_on_drop`, establish an owned process group, terminate descendants, or enforce an output limit. Runtime evidence reproduces all consequences without modifying Etas.

Project impact: Nomo cannot satisfy the P0 timeout, cancellation, bounded-output, and no-orphan requirements through this Command Host path. TL should decide whether timeout/output and cancellation/process ownership are one or multiple `CORE-HOST` defects, assign severity, and route minimized upstream reproductions through ETAS-LIAISON.

### Source/CLI `Command` reachability

`tests/fixtures/etas005/constructor_gap.es` demonstrates the source-level type mismatch. The positive checked wrapper demonstrates that the standard surface and effect facts exist. A second CLI probe selects that wrapper directly and receives:

```text
error[analysis::InvalidEntry]: entry flow `run_command` must resolve to
`flow run_command(args: Array[string]) -> i32`
```

The interpreter's Rust API can inject an `InterpValue::Command`, but normal `etas run` accepts only its fixed string-array entry and provides no typed support-value input. TL should classify ownership across Etas CLI/language and etas-core standard/interpreter layers. No issue number or severity is claimed before that review.

## 6. Artifacts, Identity, and Size

| Artifact | Identity / size |
|---|---|
| Code/test-only commit | `c50fce3282d1f5fa9948c63ecefb28722b9c4903` |
| Locked etas-core integration | Base `a1636207a8c5c2aadbebf11543871ab058d86e00`; diff SHA-256 `f6645ad702a04f11d571ab18fa5d81b34093fedd858d788f5eb5bcd93ad089a2` |
| `scripts/etas-005-verify.sh` | SHA-256 `5967e088b65519778cdaae806e38b11635e34ee9fc2d43c4ac56ed0a7ebc37b7`; 114 lines |
| `tests/fixtures/etas005/host_probe/Cargo.toml` | SHA-256 `8f40e870b14d181a5b0707debaaea0c37ae23114a6e27f73b4c984daf69d9d35`; 11 lines |
| `tests/fixtures/etas005/host_probe/src/main.rs` | SHA-256 `ec51b1b6f3d5fb6bd564414e1c339c453ecdec67f1ba0e027715f61d6a92d69a`; 379 lines |
| `tests/fixtures/etas005/command_project/etas.toml` | SHA-256 `ad2e32e4c93db6780b273f416fefdbdeff3fd291eb95cbaf25427ba5eb3a485c`; 26 lines |
| `tests/fixtures/etas005/command_project/src/app/main.es` | SHA-256 `e89192ab3ad431cef90c2a586b26faf6b54196b2278c6aa7dca17aa0aa719d30`; 13 lines |
| `tests/fixtures/etas005/constructor_gap.es` | SHA-256 `0af3d13de581823b6f1759c81cf8c563ac78a4e0d312e7f28f49c955d088b49b`; 14 lines |

The ETAS-005 handoff adds 443 test/fixture lines and 114 engineering-script lines, 557 total. The fixture directory measured 12,282 bytes in the canonical container before build output. The only large runtime artifact was the bounded-by-fixture 2,097,152-byte in-memory output; it was not persisted. Nomo core product SLOC is unchanged.

The commit is local only and was not pushed because the PM/PO-tracked license and remote-branch decisions remain unresolved.

## 7. Owner Checklist

- [x] Command success, non-zero exit, exact stdout/stderr, arguments, explicit environment, inherited-environment clearing, and stdin are reproduced.
- [x] Missing checked authority and missing command allowlist authority both fail before spawn.
- [x] Large output is captured exactly and the absence of a configurable output bound is recorded separately.
- [x] Execution-budget timeout, caller cancellation, and orphan-process cleanup behavior are reproduced; fixture cleanup confirms no test process remains.
- [x] CLI surface/configuration and both `Command` reachability failures are recorded separately from lower-level Host results.
- [x] Exit codes, diagnostics, authority boundaries, source identity, artifact size, project impact, and suspected upstream ownership are recorded without a workaround.
- [x] TL reviews the evidence and classifies/splits/routes the findings as ETAS-0005, ETAS-0006, and ETAS-0007, all S1.
- [ ] QA-REL retains later independent boundary regression for process ownership and container behavior.
- [x] PM synchronizes the reviewed result and closes ETAS-005 as a validation work item without closing its three defects.

## 8. Technical Lead Review and Disposition

TL independently reviewed commit `c50fce3282d1f5fa9948c63ecefb28722b9c4903` and reran the canonical matrix on 2026-09-05. Script syntax and all six recorded artifact hashes matched. The runtime profile, checked-grant denial, exact-program allowlist denial, success/nonzero results, argument boundaries, explicit environment, inherited-environment clearing, stdin, and fixture cleanup passed as recorded. The independent run reproduced a 316 ms successful command under a 50 ms budget, full capture of 1 MiB on each output stream, a child PID surviving caller cancellation, and both source/CLI reachability failures.

The findings are split and classified as follows:

1. [ETAS-0005](ETAS-0005_COMMAND_RESOURCE_BOUNDS.md), `CORE-HOST`, S1: `LocalCommandClient` ignores the run-owned execution deadline and has no configured output bound. These remain one upstream record because they are the time/memory sides of the command request's resource-bounds contract; the upstream maintainer may split implementation work if needed.
2. [ETAS-0006](ETAS-0006_COMMAND_CANCELLATION_PROCESS_OWNERSHIP.md), `CORE-HOST`, S1: cancelling the request Future leaves the direct child running and the implementation establishes no owned process group or descendant cleanup. It is separate from resource bounds because correct timeout selection alone does not define cancellation ownership and reaping.
3. [ETAS-0007](ETAS-0007_COMMAND_REACHABILITY.md), `LANG-GAP / CORE-HOST`, S1: the representation-less `Command` support type has no checked source constructor and the normal CLI entry cannot inject a typed command. Route initially to `etas-core`, linking `etas-interpreter` and `etas` for internal value support and the fixed CLI entry contract.

All three block the P0 `TOOL-003` path and have no accepted workaround. ETAS-LIAISON may prepare separate public standalone reproductions, perform duplicate searches, and submit them to `etas-core`; ETAS-0007 should attribute the linked interpreter and CLI boundaries. The current evidence supports the normal bug-report path because the tested command was explicitly authorized and no cross-boundary operation or credential exposure occurred.

The ETAS-005 validation itself needs no engineering changes: it accurately proves the supported behavior and the three limitations, cleans its process, and adds no workaround. TL accepted the spike as complete with tracked blockers, and PM closed ETAS-005 as a validation work item on 2026-09-05. This closure is not command capability completion: `TOOL-003`, the P0 cancellation gate, and release admission remain blocked until approved fixes or separately authorized mitigations pass the recorded regressions. QA-REL retains independent process/container validation.

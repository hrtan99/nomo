# ETAS-002 Check, Run, Phase 1, and Diagnostics Evidence

- Work item: ETAS-002
- Status: Accepted and closed
- Owner: Agent Engineer (ENG-AGENT)
- Evidence date: 2026-09-04
- Code/test integration commit: `1085b80e7af03ef263f65c45966804bae6db51cd`
- Validation environment: canonical network-disabled Docker environment, Ubuntu 26.04, `linux/arm64`

## 1. Scope and Result

ETAS-002 validates Etas project and single-file `check`, `check --phase1`, and `run` paths; compiler, usage, and runtime failure exits; stable diagnostic identifiers and messages; runtime-profile selection; and the Console Host Service boundary. The reproducible matrix passed all 21 cases.

This work does not change P0 product behavior. It adds only test fixtures, a verification script, and evidence. Model, file, command, approval, trace, checkpoint, session, and interactive-terminal behavior remain assigned to later ETAS work items.

## 2. Recorded Environment

| Item | Recorded value |
|---|---|
| Etas CLI | `etas 0.1.0` |
| Etas source | `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca` |
| Installed CLI SHA-256 | `f4afc8c082b4b89add63dee38c4448000feba15fef56040ff95b162576ff7eb7` |
| Canonical image ID | `sha256:fd69c8a6dcf422f2509e8eb14baa04639049f685a997679fbf7499b632a0ae75` |
| Project lock SHA-256 | `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b` |
| Network during verification | Disabled by the default Compose service |

The CLI, source, binary, image, and project-lock identities match the accepted ETAS-001 baseline.

## 3. Reproduction

Run the complete matrix from the repository root:

```bash
./scripts/container-shell.sh /workspace/scripts/etas-002-verify.sh
```

The script copies the single-file fixtures to a disposable directory below container `/tmp`, runs every case, checks the expected exit and distinguishing stdout/stderr text, prints a secret-free transcript, and removes the temporary directory on exit. A successful run ends with:

```text
ETAS-002 matrix passed: 21 cases
```

## 4. Expected and Actual Matrix

All actual exits and observations matched the recorded expectations.

| Case | Command shape | Expected exit | Actual exit | Distinguishing actual result |
|---|---|---:|---:|---|
| Root project check | `etas check /workspace` | 0 | 0 | `checked 1 file`; stderr empty |
| Root project all-target check | `etas check --all /workspace` | 0 | 0 | `checked 1 file`; stderr empty |
| Root project Phase 1 | `etas check --phase1 /workspace` | 0 | 0 | `checked 1 file`; stderr empty |
| Root project run | `etas run /workspace` | 0 | 0 | returned `i32` `0`; 2 events, 0 checkpoints |
| Nested file discovery | `etas check <repo fixture>` | 1 | 1 | `analysis::InvalidEntry`; enclosing project expects `nomo.main` |
| Isolated single-file check | `etas check <tmp>/success.es` | 0 | 0 | `checked 1 file`; stderr empty |
| Isolated single-file Phase 1 | `etas check --phase1 <tmp>/success.es` | 0 | 0 | `checked 1 file`; stderr empty |
| Isolated single-file run | `etas run <tmp>/success.es` | 0 | 0 | returned `i32` `0`; 2 events, 0 checkpoints |
| Syntax failure check | `etas check <tmp>/syntax_error.es` | 1 | 1 | `syntax::InvalidExpression`, `syntax::MissingToken`, and `type::IncompleteTypeFacts` |
| Syntax failure run | `etas run <tmp>/syntax_error.es` | 1 | 1 | same diagnostics; stdout empty |
| Interpreter failure | `etas run <tmp>/runtime_failure.es --max-call-depth 32` | 3 | 3 | `analysis::UnhandledRuntimeError`; maximum call depth exceeded |
| Console single-file check | `etas check <tmp>/console.es` | 0 | 0 | `checked 1 file`; stderr empty |
| Console single-file Phase 1 | `etas check --phase1 <tmp>/console.es` | 1 | 1 | `effect::RuntimeRequiredInPhase1`; requires `{Console}` |
| Console single-file default run | `etas run <tmp>/console.es` | 0 | 0 | printed `console boundary`; stderr empty |
| Profile project check | `etas check <console-project>` | 0 | 0 | `checked 1 file`; stderr empty |
| Profile project Phase 1 | `etas check --phase1 <console-project>` | 1 | 1 | `effect::RuntimeRequiredInPhase1`; requires `{Console}` |
| Allow profile fingerprint | `etas run <console-project> --profile console-allow --allow-effects --print-runtime-profile` | 0 | 0 | profile `console-allow`; fingerprint `fnv1a64:057c43f0b22de726` |
| Deny profile fingerprint | `etas run <console-project> --profile console-deny --allow-effects --print-runtime-profile` | 0 | 0 | profile `console-deny`; fingerprint `fnv1a64:183260c9ff39649f` |
| Allow profile run | `etas run <console-project> --profile console-allow --allow-effects` | 0 | 0 | printed `profile console boundary`; stderr empty |
| Deny profile run | `etas run <console-project> --profile console-deny --allow-effects` | 3 | 3 | Console policy denied the request; stdout empty |
| Missing profile | `etas run <console-project> --profile missing` | 2 | 2 | named profile is not defined; stdout empty |

The matrix exercises the published CLI exit classes relevant to the assigned paths:

| Exit | Verified meaning in this matrix |
|---:|---|
| 0 | Successful check or execution |
| 1 | Source/check diagnostics prevent the requested path |
| 2 | CLI/runtime-profile usage or configuration error |
| 3 | Checked execution reached a runtime/Host failure |

Exit 4, reserved by the current CLI for internal compiler errors, was not deliberately induced because manufacturing an internal failure is outside this work item's approved acceptance surface.

## 5. Runtime-Profile and Console Boundary Observation

The evidence supports these factual statements:

1. Ordinary `check` accepts a Console-using program and emits no Console warning.
2. `check --phase1` reports `effect::RuntimeRequiredInPhase1`, requires `{Console}`, and exits 1 for both an isolated single file and a manifest project whose default runtime profile explicitly allows Console.
3. `run` can execute the isolated Console program with the CLI's default Host setup.
4. Runtime-profile selection is enforced during `run`: the explicit allow rule succeeds, the explicit deny rule fails closed with exit 3, and a nonexistent profile is rejected with exit 2.
5. The current `check` interface has no `--profile` option. Its Phase 1 readiness result therefore does not consume or distinguish the two named runtime profiles, while `run` resolves and enforces them.

This result is reproducible and agrees with the locked CLI's own check/run tests.

## 6. Technical Lead Review and Classification

**Classification: expected behavior of the locked Etas CLI.** It is not a Nomo project defect, a demonstrated specification gap, or a probable upstream defect.

The locked source and CLI regression tests make the boundary deliberate:

1. Frontend interpreter-support analysis emits `RuntimeRequiredInPhase1` when the entry-reachable checked HIR requires a Host Service such as Console.
2. Ordinary `check` excludes that readiness warning from blocking diagnostics, while `check --phase1` deliberately promotes it to a blocking diagnostic and exits 1.
3. `check` has no runtime-profile input. In contrast, `run` suppresses the readiness warning at normal verbosity, resolves the selected runtime profile, and enforces the Host adapter and authority at execution time.
4. The locked CLI test `check_phase1_runtime_required_exits_with_diagnostics` explicitly asserts the observed Console exit and diagnostic. Its run tests separately assert default, allow, deny, and verbose-warning behavior.

Consequently, an allow profile proves that the checked program can execute with configured Host support; it does not make the same program self-contained for the host-agnostic `check --phase1` readiness test. The observed Phase 1 check failure and successful allowed run are coherent parts of the current interface.

On 2026-09-04, TL independently ran the documented command in the canonical network-disabled container. All 21 cases passed, the verification script passed `bash -n`, all seven artifact hashes matched Section 8, and the root `etas.lock` hash remained `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b`.

No ETAS-LIAISON handoff or upstream Issue is required. As a non-blocking follow-up, `ARCH-001` and `QA-001` must distinguish host-agnostic Phase 1 readiness from profile-backed executable readiness: a future Host-backed Nomo entry must not use unconditional zero exit from `etas check --phase1` as its sole merge criterion. The gate should retain ordinary static checks, explain the readiness diagnostic, and validate each selected runtime profile with positive and fail-closed execution cases. `ETAS-006` remains responsible for the broader authority boundary.

## 7. Project Discovery Observation

A source path below a directory containing `etas.toml` is treated in the enclosing project context, even when passed as a file path. In this repository, checking the nested success fixture resolves the root `nomo.main` entry and therefore reports `analysis::InvalidEntry` for the fixture's `etas002.success` module.

The matrix deliberately preserves this case, then copies fixtures outside the manifest tree for genuine single-file checks. Future single-file regression tests must use an isolated path if they intend to exclude project discovery.

## 8. Artifact Integrity and Size

| Artifact | SHA-256 |
|---|---|
| `scripts/etas-002-verify.sh` | `c29e3f75438e04d5dedb7cb35ec1a6d26b3bed2d8cfa64fa062c8c70b2dec3e9` |
| `tests/fixtures/etas002/single/success.es` | `43d815af8b673645f526afbe8dec202e25b7132e10bc2dea5caa3513e49aea5e` |
| `tests/fixtures/etas002/single/syntax_error.es` | `c79f74dd196207491d376f26ef3b72bc4081af64416d5c95bfbd6bb91765fb68` |
| `tests/fixtures/etas002/single/runtime_failure.es` | `545f05348b4778907036f79d5fc805b78165a21993108ecd81ae9d89e431363d` |
| `tests/fixtures/etas002/single/console.es` | `79c118f78bc849d88f8745fb8520b30c1e6baebe70109cf207f48a78673772b0` |
| `tests/fixtures/etas002/console_project/etas.toml` | `abf66a3a78f741a46e662cdab26033c7fa1ce3048d7b0ac65badb7d86b6250a4` |
| `tests/fixtures/etas002/console_project/src/app/main.es` | `831a68080d8186f10447e49b6413844232b3ef98de618d52b8b2537889f763d2` |

Core product physical SLOC remains 5 because ETAS-002 changes no product source. The Etas test fixtures contain 57 nonblank, non-comment physical lines, and the verification script contains 127 nonblank, non-comment physical lines. Both are reported separately from the core product budget.

## 9. Engineering Handoff

- [x] Project and isolated single-file success/failure paths execute in the canonical container.
- [x] Expected and actual exits, stdout/stderr behavior, and distinguishing diagnostics are recorded.
- [x] Console default, allow, deny, missing-profile, and Phase 1 observations are reproducible.
- [x] Root `etas.lock` remains unchanged.
- [x] TL independently reviews the evidence and records the Console behavior classification.
- [x] ENG-AGENT commits the verification script and fixtures without adding project documents and records code/test-only commit `1085b80e7af03ef263f65c45966804bae6db51cd`.
- [x] PM synchronizes the accepted result and closes ETAS-002 on 2026-09-04.

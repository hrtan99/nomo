# ETAS-007 Checkpoint and Durable-Session Evidence

- Work item: ETAS-007
- Status: Migrated schema v18 matrix TL accepted on 2026-09-08; QA-REL validation and PM closure pending
- Owner: Agent Engineer (ENG-AGENT)
- Evidence date: 2026-09-05
- Validation environment: canonical Ubuntu 26.04 `linux/arm64` container
- Code/test commit: `8ecdeb2974b0883e9011516aafb107d66a35394d`

## Original Scope and Runtime Identity — Historical ETAS-009 Baseline

ETAS-007 measures the locked Etas checkpoint/resume implementation against Nomo's application-owned durable-session contract. It adds only validation code and does not implement a Nomo session format.

| Item | Locked value |
|---|---|
| Etas source/tree | `e8a38bc86ad9a5d9706da6f3c28735d29203e555` / `d6db6a20a35dd0130cfc9d4732da99e3469fc834` |
| etas-core source/tree | `64997eedc8436e9a9124b41e2e0de4723dafa056` / `7063d934e85499c9b74a90d4876ccdec0f31d097` |
| etas-interpreter | `a5252c9c60f96327b91cb6647ef4fc4ef8404799` |
| Etas CLI | `etas 0.1.0` |
| Checkpoint schema | `etas.cli.interpreter-checkpoint.v15` |
| Rust | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |

## Original Verification Result — Superseded by Migrated Review Below

The canonical command passed 11 black-box CLI/artifact checks and 8 selected interpreter regressions. Three capability boundaries were reproduced and are part of the expected Nomo/Etas ownership split.

```bash
docker compose run --rm --no-deps --tty=false dev \
  /workspace/scripts/etas-007-verify.sh
```

| Area | Observed result |
|---|---|
| Restart resume | Separate `etas resume` processes restore checkpoint 0 and 1 and reach the expected value; checkpoint IDs remain monotonic in the interpreter regression |
| Atomic successful persistence | `etas run` writes `checkpoint-0.json` and `checkpoint-1.json` through temporary-file rename; no temporary artifact remains |
| Persistence point | `checkpoint()` records an in-memory snapshot, but CLI files are written only after the complete `etas run` result returns; killing a later blocking read leaves no checkpoint artifact |
| Resume persistence | Resuming checkpoint 0 reports one new checkpoint in the result but does not write `checkpoint-1.json` |
| Schema and compilation compatibility | Invalid JSON, unsupported schema v999, missing files, changed checked source, and incompatible runtime profile all fail closed with exit `2` |
| Budget continuity | Artifact stores token/cost/time limits, absolute deadline, and consumed/reserved counters; interpreter regressions preserve consumed tokens/steps and cannot widen original execution limits |
| Authority | Runtime-profile equality is required and approval is revalidated under current authority; historical approval state is not part of durable Host state |
| Completed Host boundaries | Each snapshot contains only boundaries completed before that checkpoint; completed memory reads are reused only after resource-version validation, and stale data is rejected |
| Workspace | Artifact embeds absolute source paths and optional Host `workspace_root`, but has no Nomo workspace identity; resume succeeds even when invoked with an unrelated current `--workspace` |
| Corruption | Corrupt/missing artifacts and incompatible source/profile/schema state fail closed |
| Unknown outcomes | The Etas ledger models only completed `runtime` or `host` results. Interrupted work produces no durable checkpoint and no `interrupted`/unknown lifecycle record |

The ETAS-006 authority-revalidation regression passes on the same locked baseline, and TL independently accepted ETAS-006 on 2026-09-08. ETAS-007 review must use that bounded conclusion: current invocation grants may persist within the invocation, while resume uses current authority and fresh approval. ETAS-006 QA validation remains pending; any later correction must be reconciled here.

## Required Application-Owned Session Envelope

The Etas checkpoint is useful as an interpreter continuation but is not a complete Nomo durable session.

| Nomo requirement | Etas checkpoint evidence | Ownership conclusion |
|---|---|---|
| Stable local session identifier | `current_session` is adapter state and is `null` for the verified path | Nomo envelope owns the stable session ID |
| Ordered Provider-independent transcript | No application transcript or terminal-event log exists in the artifact | Nomo envelope owns the bounded, redacted transcript |
| Completed tool outcomes | Interpreter ledger stores completed Host results as of the checkpoint | Nomo envelope durably correlates user-visible/tool outcomes with its committed boundary |
| Unknown/interrupted operations | No unknown result kind or durable lifecycle marker exists | Nomo records `interrupted` and requires an explicit retry decision |
| Budget continuity | Limits, absolute deadline, counters, and execution fuel are preserved | Nomo stores/reconciles its session-level budget view without resetting the Etas snapshot |
| Workspace selection and validation | Source paths/fingerprints protect code identity but do not bind the current Nomo workspace | Nomo stores a canonical workspace identity and fails closed on mismatch |
| Authority and approvals | Current runtime profile must match and approval is revalidated; historical grants are not durable Host state | Nomo must not restore an old approval as authority for a new operation |
| Lifecycle and committed point | No application lifecycle field exists; CLI persistence happens only after run completion | Nomo owns atomic `active`/`committed`/`interrupted` state transitions |
| Schema compatibility | Interpreter schema and compilation identity are strict and fail closed | Nomo independently versions its envelope and rejects unsupported versions |

## Replay and Persistence Consequences

- Resuming checkpoint 0 after the original run prints `AFTER` a second time because that effect occurred after the saved point. Resuming checkpoint 1 does not repeat it. An older snapshot therefore cannot prove that later completed effects will be preserved without repetition.
- A Nomo committed point must atomically associate its transcript, budget, workspace, lifecycle, and completed-outcome records with the exact interpreter checkpoint selected for resume.
- Nomo must never automatically retry an operation whose outcome was not durably classified. Whole-process interruption is represented in the Nomo envelope as `interrupted`, not inferred from absence in an Etas completion ledger.
- `SESSION-001` should persist the application envelope atomically. `SESSION-002` should perform read-only selection and compatibility checks. `SESSION-003` should enforce no automatic replay for mutating operations.

No new Etas software bug was found in this spike. The three measured limitations are explicit capability/ownership boundaries rather than claims that the documented interpreter checkpoint contract is violated. No upstream Issue was prepared or submitted.

## Artifact Integrity and SLOC

| Artifact | SHA-256 |
|---|---|
| `scripts/etas-007-verify.sh` | `d35c0c31f5c3cad38293a6903b474cf1952d249d94190002b37ec9609316feac` |
| `tests/fixtures/etas007/checkpoint_probe.py` | `ce815fed44f829588dc440cabfeb3640babd58c89736ed4f01d6e4fe6c0f1b72` |
| `tests/fixtures/etas007/checkpoint_project/etas.toml` | `6bb4ff713061fbcb4fe5b2b65be22dee0da6028d8330d9e49dd0814ab2e50e6c` |
| `tests/fixtures/etas007/checkpoint_project/src/app/main.es` | `918dd5b208f28e23f6de77784d9ce75501e7508eb47caad4fe38ebc50ada3da2` |

The commit adds 504 raw physical lines: 89 nonblank, non-comment engineering-script SLOC and 345 nonblank, non-comment test/fixture SLOC. The canonical fixture directory measures 13,431 bytes. Core Product SLOC remains 5 because no product source was added.

## Engineering Handoff

- [x] Checkpoint contents and cross-process restart behavior are recorded against the application-owned session requirements.
- [x] Persistence points, schema/source/profile compatibility, budget continuity, workspace binding, authority revalidation, completed-effect tracking, corruption, and unknown outcomes are validated or bounded.
- [x] No new Etas software bug was found; evidence and SLOC are handed off without product implementation or upstream submission.
- [x] TL independently reviews the engineering evidence and durable-session boundary. Migrated schema v18 matrix accepted 2026-09-08 as bounded below.
- [ ] QA-REL independently validates the accepted matrix after appointment.
- [ ] PM closes or requeues ETAS-007.

## Independent TL Migrated Review — 2026-09-08

Accepted for QA-REL validation on ETAS-010 CLI `eb3d22b` / core `5406b4b` / interpreter `673383b` / frontend `f24b445`. [Combined TL review](ETAS-010_TL_REVIEW.md) records independently executed evidence and full identities. TL reviewed `8ecdeb2` plus the migration delta; no implementation correction is required.

- All 13 CLI/artifact checks and 8 selected interpreter tests passed. Schema v18 adds distinct occurrence identities and a saved next-Host-request counter. The full interpreter suite and ETAS-010 repeated-write/resume cases also pass.
- v15-labelled and unsupported-schema artifacts reject with exit 2: fail-closed schema selection, not conversion of old v15 files. An expired absolute deadline prevents the next `AFTER` Console effect. Token snapshot isolation and non-widening consumed fuel pass; complete session token/cost accounting is not established by those tests.
- `BLOCKING_READY` now follows `checkpoint()` and is awaited with a bounded readiness check before SIGKILL. No artifact exists: the snapshot was reached but not durably published. TL confirmed write-after-run and no-successor-write-on-resume in the CLI call chain.
- Three application-owned boundaries remain: persistence at a safe operation boundary, successor persistence on resume, and canonical workspace identity validation. Per-file rename does not prove power-loss durability or atomic multi-file commits. Interrupted/unknown outcomes, redacted transcript/tool records and stable session ID remain Nomo responsibilities.
- ETAS-006 is reconciled: grants may persist within a current invocation, but resume uses current authority and fresh approval as required. Historical/pending approvals cannot authorize a new operation. Raw checkpoint locals/results are sensitive; trace redaction is not checkpoint redaction.
- ARCH-001 drafting may proceed with a concrete source-accessible persistence mechanism and an explicitly bounded storage spike if needed. SESSION implementation, final architecture acceptance, ENV-003 and QA gates remain open.

Current script SHA-256: `5abd696074b8a8a952d5dc049c0450aa2310a962b3926fdfd4cbf0e7e536b6d5`; checkpoint probe: `fc0e4dd9ac84380e63aeb88140761b7d8d7e454d75468dad6872ab3b82d3e445`; fixture main: `df09443a1fdb8c671cf1a16ceff21c76323658e23147916deac3eb1960e3d106`. Original hashes remain historical. Review code-SLOC delta is zero; current aggregate is in the combined review. QA/PM boxes remain unchecked.

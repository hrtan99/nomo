# ETAS-008 Minimal Line Terminal Evidence

- Work item: ETAS-008
- Status: Migrated matrix TL accepted on 2026-09-08; QA-REL validation and PM closure pending
- Owner: Agent Engineer (ENG-AGENT)
- Evidence date: 2026-09-05
- Validation environment: canonical Ubuntu 26.04 `linux/arm64` container
- Code/test commit: `d75fa9d7680f69b5146fe5a71410ce7a47b8ef07`

## Original Scope and Runtime Identity — Historical ETAS-009 Baseline

ETAS-008 validates the smallest line-oriented terminal surface: line input, stdout/stderr, EOF, interruption, synchronous approval, cancellation bounds, and deterministic TTY/non-TTY behavior. It adds no product implementation.

| Item | Locked value |
|---|---|
| Etas source/tree | `e8a38bc86ad9a5d9706da6f3c28735d29203e555` / `d6db6a20a35dd0130cfc9d4732da99e3469fc834` |
| etas-core source/tree | `64997eedc8436e9a9124b41e2e0de4723dafa056` / `7063d934e85499c9b74a90d4876ccdec0f31d097` |
| etas-interpreter | `a5252c9c60f96327b91cb6647ef4fc4ef8404799` |
| Etas CLI | `etas 0.1.0` |
| Rust | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |

## Original Verification Result — Superseded by Migrated Review Below

The original canonical command recorded 7 passing behaviors, 1 bounded process-cancellation behavior, the short-`y` prompt contract difference, and 2 software bugs:

```bash
docker compose run --rm --no-deps --tty=false dev \
  /workspace/scripts/etas-008-verify.sh
```

| Case | Result |
|---|---|
| Non-TTY single-line input and separate stdout/stderr | Pass; exact byte streams are deterministic and contain no ANSI escape bytes |
| Non-TTY EOF | Pass; `read_line()` returns the empty string and execution completes deterministically |
| Non-TTY synchronous approval | Pass; fails closed with exit `3`, emits no prompt, and does not execute the guarded action |
| TTY single-line input | Pass; output markers remain ordered and plain |
| TTY literal `yes` approval | Pass; prompt precedes the guarded action |
| TTY empty/default approval | Pass; default denial exits `3` and the action does not run |
| TTY interruption | Bounded process cancellation; Ctrl-C terminates the CLI via `SIGINT`, with no child process and no structured turn result |
| TTY short `y` approval | Prompt contract difference; Etas requires literal `yes`, so Nomo's planned `y/N` surface needs its own line prompt or an upstream change |
| Repeated `read_line()` | S1 software bug; second input continuation is skipped and the process exits `0` ([ETAS-0008](ETAS-0008_REPEATED_LINE_INPUT.md)) |
| Read budget/cancellation | S1 software bug; the blocking read ignores its 100 ms budget until input arrives ([ETAS-0009](ETAS-0009_CONSOLE_INPUT_BUDGET.md)) |

The two software bugs were submitted as [`etas-interpreter#1`](https://github.com/etas-project/etas-interpreter/issues/1) and [`etas-core#6`](https://github.com/etas-project/etas-core/issues/6). ETAS-008 is complete as a feasibility investigation, but UI-001 remains blocked pending accepted fixes or a separately approved design.

## Explicitly Deferred Rich Terminal Capabilities

The locked Console Host surface contains only whole-input or line input plus stdout/stderr writes. P0 does not include raw mode, alternate-screen or full-screen layout, cursor positioning, mouse events, complex key decoding, embedded editing, rich Markdown/diff rendering, animations, or background refresh. Adding any of these requires a separately approved post-MVP scope change.

## Artifact Integrity and SLOC

| Artifact | SHA-256 |
|---|---|
| `scripts/etas-008-verify.sh` | `695dc98cf3fd7c3fbb59fcf8e3d9e2c5518b77efb6b357b442b1295b4a592cbb` |
| `tests/fixtures/etas008/terminal_probe.py` | `5cd3ce28ef05a17c06ba9c3491e006fc65902c2c917adafa962bb26156e11710` |
| `tests/fixtures/etas008/line_project/etas.toml` | `ff3bdbfc225fbdaa7181805a02eabd83d683c3bde86582b5573bf701543fdeaa` |
| `tests/fixtures/etas008/line_project/src/app/main.es` | `8df86cd72226ace651481b9f4460dc2ae6bc484657ed5317dcdc49025244f009` |
| `tests/fixtures/etas008/single_line_project/etas.toml` | `f7b60637ac3e41e4a225897b31a8768824140912e8e764aaa3c2d30b4ddbb60c` |
| `tests/fixtures/etas008/single_line_project/src/app/main.es` | `e108ea0a2a8f7721b3ec8f564c54c25a7d735ff45d611ef8a1085839d492df43` |
| `tests/fixtures/etas008/approval_project/etas.toml` | `b2af79a454efdd0786f3cefa480a964dae2b5fcfbb40b4f076de818ef4c24fa8` |
| `tests/fixtures/etas008/approval_project/src/app/main.es` | `c5b40bb9e4cd8635a7ce1628d9d0dbd635aa59727c8bfa4fe4bbb19c16561d26` |

The commit adds 525 raw physical lines: 54 nonblank, non-comment engineering-script SLOC and 393 nonblank, non-comment test/fixture SLOC. The canonical fixture directory measures 13,789 bytes. Core Product SLOC remains 5 because no product source was added.

## Engineering Handoff

- [x] Terminal and non-terminal line input/output are recorded with deterministic stream assertions.
- [x] EOF, default-deny approval, interruption, and cancellation behavior are recorded.
- [x] Unsupported rich terminal capabilities are explicitly deferred outside P0.
- [x] Both blocking software bugs are recorded and submitted upstream.
- [x] Evidence, artifact hashes, and SLOC are recorded.
- [x] TL independently reviews the code, evidence, classification, and UI-001 impact. Migrated matrix accepted 2026-09-08 as bounded below.
- [ ] QA-REL independently validates the matrix after appointment.
- [ ] PM closes or requeues ETAS-008.

## Independent TL Migrated Review — 2026-09-08

Accepted for QA-REL validation using CLI `eb3d22b`, core `5406b4b`, interpreter `673383b`, frontend `f24b445` and binary SHA-256 `b96945bbd663a36960b7b42109a32220aa450622674534c363c63d396cf73c81`. [Combined TL review](ETAS-010_TL_REVIEW.md) records independent execution, build/lock identities and source review. This covers `d75fa9d` plus the delivered ETAS-010 working-tree changes, not only the historical commit.

- Independently reran 10 passing case labels, one bounded process-cancellation observation and short-`y` denial. Pipe input executes two traced reads with exact stdout/stderr; PTY two-line input also passes. Open empty stdin returns a typed budget error at 130 ms for a 100 ms budget, without EOF, a release line or watchdog kill.
- Repeated identical writes across call sites/a loop and resume with 3/1/0 remaining writes pass in ETAS-010. ETAS-0008/0009 are `Verified`, not formally closed. Original interpreter/Host attribution remains correct; literal-`yes` input is a documented upstream prompt contract, not a newly asserted upstream software bug.
- Nomo still owes its approved `y/N` per-operation approval UI. No silent replacement with `yes` is approved. Non-TTY approval denies without prompting or executing the action; blank and short `y` deny on TTY.
- Ctrl-C still ends the Console-only process via SIGINT, without a structured active-turn result or durable cleanup event. Async input cancellation and Command process-group cleanup do not establish Nomo's application-level cancellation contract. Keep that work in ARCH-001/UI-001 and session gates.
- UI-001 no longer awaits an upstream implementation of ETAS-0008/0009 on this baseline, but remains gated by QA validation, ARCH-001 and M1 exit. Rich terminal features remain outside P0. This technical acceptance starts no product implementation.

Current script SHA-256: `4403f56fd124feafa31b414294e579c604dc492011b8ebc5b390579362c1574d`; terminal probe: `10208356faa70f1b39e4fec4036acb33ece2e9447d4a530ed51d8e1a3c6e21fb`. Original hashes above are historical. Review code-SLOC delta is zero; current aggregate is in the combined review. QA/PM boxes remain unchecked.

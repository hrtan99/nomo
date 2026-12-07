# ETAS-010 / ETAS-008 / ETAS-007 Independent TL Review

- Date: 2026-09-08
- Reviewer: Tech Lead (TL), independently reviewing ENG-AGENT's handoff
- Disposition: all three engineering results accepted for QA-REL validation
- Scope: working-tree delta from `8ecdeb2`, including untracked ETAS-010 fixtures and four fixed-mode reproduction wrappers; not a new commit
- QA-REL validation, ENV-003, PM closure and M1 exit remain open

## Runtime and Build Acceptance

Accept the identities in [migration evidence](ETAS-010_MERGED_HOST_FIX_MIGRATION.md): CLI `eb3d22b`, core `5406b4b`, interpreter `673383b`, frontend `f24b445`; Cargo lock SHA-256 `85f6b91c18e5ac5a880f1d75e622eabf75378e459a3b84b00ac4b9ff3e0bed03`. This is the TL-approved development baseline; ETAS-009 remains historical evidence and rollback provenance.

TL independently executed normal bootstrap against the existing cache (offline) and a previously absent dedicated cache volume (networked dependency service). Both ran **27 CLI unit tests and 112 integration tests**, zero failures, with **4 upstream live-model tests ignored**. Both produced `etas 0.1.0`, SHA-256 `b96945bbd663a36960b7b42109a32220aa450622674534c363c63d396cf73c81`. The separate real Qwen test below actually ran; it does not convert those four ignored tests to passes.

Source/tree identities, clean tracked state, and resolved frontend identity were checked. All four staged/unstaged drift tests passed, restoring only their own markers. The frontend change preserves generic-call substitutions and recognizes standard-spec aliases used by constructors. Registry updates, including rustls, syn and zstd, are explicitly part of the reviewed lock migration. Production bootstrap uses `--locked`; smaller isolated test workspaces may prune their seeded locks. No behavioral source patch was introduced.

## Independent Execution

Canonical Ubuntu 26.04 Linux/arm64; runtime matrices network-disabled; project read-only; test writes confined to fixture/temp/cache state.

| Matrix | TL result |
|---|---|
| ETAS-001 | Temporary package copy passes update/lock/prepare/check/check-all/Phase 1/run/effects; lock remains `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b` |
| ETAS-002 / 003 | 21 / 9 cases pass; model 500 ms timeout observed at 525 ms |
| ETAS-004 | CLI surface and 8 File Host cases pass; invalid record construction remains negative |
| ETAS-005 | CLI surface and 12 Host cases pass; 50 ms deadline observed at 52 ms; 4096-byte per-stream edges/overflow and default 1 MiB per-stream capture pass |
| ETAS-006 | 15 scripted checks plus 9 Host probes pass; included filters execute 9 interpreter tests; fingerprint `fnv1a64:2601901ef7d44909`; redacted CLI trace 4,154 bytes |
| ETAS-007 | 13 CLI/artifact checks and 8 interpreter tests pass; 3 application-owned persistence/workspace observations reproduced |
| ETAS-008 | 10 passing case labels, one bounded SIGINT observation and one short-`y` observation; 100 ms pending-input budget returns at 130 ms without EOF/release input |
| ETAS-010 | 6 source/restart cases; 10 command, 4 Console and 9 filesystem Host tests; full interpreter suite 289 tests; zero failures/ignored |
| Models | ETAS-0001 six-second response succeeds within eight-second deadline; ETAS-0002 captures `chat_template_kwargs.enable_thinking=false`; gateway tests 3/3 |
| Real Qwen | Pass; fingerprint `fnv1a64:62788df85496e69c`; Agent internal-only; upstream key absent from Agent; gateway image `sha256:f51663ef85cd8d4d14319e944ccd24fe3e59b68167e5819926c944d3516f8f1b` |

The repeated-input stream and trace checks are two case labels over one pipe execution, not two independent scenarios. Zero-match auxiliary test binaries are not counted as executed tests. Shared executions support separate feasibility dispositions without multiplying counts.

Commands: normal bootstrap; four-case identity verifier; suites `002 003 004 005 006 007 008 010`; gateway unit tests; ETAS-0001/0002 reproduction scripts; `scripts/etas-003-live-verify.sh`. Empty-cache bootstrap overrides only the Cargo volume with `nomo-etas010-tl-clean-20260908`. ETAS-001 package operations ran on a temporary copy. No privileged mode, socket mount or upstream mutation was used.

## Six Software Bug Dispositions

- ETAS-0003 / ETAS-0007: public constructors work through normal `main`. Known file bytes reach actual command stdin; exit 7, argv, explicit environment, separate output and inherited-environment clearing are asserted. Policy/program denial and write-only file authority reject before marker-command spawn. Still-invalid record literals/typed CLI entry do not negate the public constructor fix.
- ETAS-0005: supervisor races deadline, I/O and cancellation, with concurrent bounded stdout/stderr collection. Typed overflow/time errors arrive before the harness watchdog; a watchdog kill cannot satisfy the test.
- ETAS-0006: Future-drop cancellation removes the tested child and owned descendant before failure-only harness cleanup. This is not general containment for daemonization, escaped process groups or every successful background launch. Nomo must retain allowlisting, outer containment and its no-uncontrolled-background policy.
- ETAS-0008: occurrence-based ledger matching and saved `next_host_request` replace content-only replay identity. Pipe/PTY repeated input and identical writes at separate call sites/in a loop pass; three resume points emit the remaining 3/1/0 writes.
- ETAS-0009: pending Console input honors budgets; cancelled async consumers release the shared stdin broker. Core tests cover cancelled/queued reads and shared prompts; interpreter tests include pending-approval deadlines. A cancelled consumer can leave a broker-owned OS read pending for a later consumer; application turn routing and graceful Ctrl-C are not thereby established.

Move these six records to `Verified`, not `Closed`. No implementation correction or new upstream software bug was identified in this scope. ETAS-0001/0002 remain `Verified`. ETAS-0004 remains `Submitted`: static call-chain bug; no end-to-end reproducer required. Affected File Host product integration still requires ETAS-011 acceptance.

## Separate Feasibility Dispositions

**ETAS-008 accepted for QA:** migrated line I/O works as tested. Literal `yes` approves; blank and short `y` deny. Short `y` is a documented upstream prompt-contract difference, not a newly asserted upstream software bug. Nomo's approved `y/N` requirement remains unchanged and must be implemented by its per-operation approval UI. SIGINT still ends the CLI; it does not establish graceful active-turn cancellation or durable session finalization. ETAS-0008/0009 no longer await upstream implementation on this baseline; UI-001 still requires QA, ARCH-001 and M1 exit. No rich-terminal feature or product-scope waiver is approved.

**ETAS-007 accepted for QA:** v18 distinct occurrence identity and resume tests pass. Rejecting a v15-labelled artifact proves schema rejection, not conversion of old v15 files. An expired absolute deadline prevents the next Console effect. Token tests prove snapshot isolation after consumption; fuel tests prove preserved consumed steps/non-widening, not complete session token/cost restoration. The corrected marker follows `checkpoint()` and is awaited with a bounded read before SIGKILL.

The three ownership conclusions remain: files publish only after `etas run` returns; `etas resume` does not persist successor checkpoints; source/profile identity does not validate the user's current Nomo workspace. Atomic per-file rename is not fsync/power-loss or multi-file commit evidence. Raw checkpoints contain sensitive execution data. Older snapshots cannot prove later effects completed; unknown outcomes must not be automatically replayed.

Carry ETAS-006's accepted limits into ARCH-001: historical approvals convey no new authority; grants can persist within one invocation; resume evaluates current authority; lexical prefixes are not filesystem containment; action-only grants do not bind command arguments; trace redaction is not session redaction. Architecture drafting may proceed with a concrete source-accessible storage contract and an explicit bounded spike if needed. SESSION/UI implementation and final architecture acceptance are not granted here.

## SLOC and Reviewed Artifact Identity

Independent whole-workspace recount matches: product **5** (6 raw), tests **2,023** (2,256 raw), examples **572** (670 raw), scripts **1,484** (1,699 raw). Tracked pre-migration product/tests/scripts match 5/1,806/1,450; four fixed-mode wrapper blocks account for +16 reproduction SLOC. TL review changes only documentation, zero code SLOC. Counting policy still needs formal TL/QA confirmation before product implementation.

The 13 tracked changed files are bound by SHA-256 `d313210b13c93162b529a40ced970ef6a5243c2de66c3c1611a44283540a1949` for `git diff --binary 8ecdeb2 -- patches scripts tests`. These additional untracked artifacts were also reviewed and must not be omitted from eventual integration:

| Artifact | SHA-256 |
|---|---|
| `scripts/etas-010-verify.sh` | `a21363d08a94eb8d2e61c03a54f75e3cacf3fdae207657ae1127586787e342c4` |
| `tests/fixtures/etas010/source_probe.py` | `3d32fc1ed83036771c69dd3607288c85bc7013f5cc631596a92e296740e39bb5` |
| `tests/fixtures/etas010/source_project/etas.toml` | `b45a3cb0d902b999159446e06e8066aa1bc902e2ef28c476d16bfb06d9008ae5` |
| `tests/fixtures/etas010/source_project/input.txt` | `766ddbee37de7a48eb154823d3a098655f699af43ca2b14d937f77d3a8cd7d7b` |
| `tests/fixtures/etas010/source_project/src/app/main.es` | `758d4bb9b2381c19199ed8cd6f7abe2ddda5a009f7ed0f3eaff1ae5ffd757489` |
| `examples/repros/ETAS-0003/reproduce.sh` | `b08e9dfa1bd56d9cca6f3f9d7c9130c93ef5e9d0d353fff00338ebf3c656e1fd` |
| `examples/repros/ETAS-0005/reproduce.sh` | `7a4619f642781e6cb9b5cf3e066d82adbb064ed1eb04751f1b7ba3cd0bc55f95` |
| `examples/repros/ETAS-0006/reproduce.sh` | `a17d0f4befcf1d23a2fa7cecd40be91aa104c7ef808610e469df7f037edeca64` |
| `examples/repros/ETAS-0007/reproduce.sh` | `448408ad85d9cc00f35da3d5e51acbd2adce5cc453d3194e35741a748871a7dd` |

All four `reproduce.sh --verify-fixed` entry points independently passed as well; they reuse maintained Nomo fix regressions, not standalone upstream reproductions. Shell syntax and `git diff --check` pass. The dedicated clean-build volume was removed after verifying its label and lack of container users; normal caches were preserved. Source/lock/test changes are preserved without commit or remote publication. QA checkboxes and PM-owned STATUS.md are untouched by TL.

Concurrent handoff note: ENG-AGENT delivered ETAS-011 candidate artifacts during this review. The SLOC figures above describe the reviewed ETAS-010 handoff before those additional fixtures; they are not an aggregate including ETAS-011. Those candidate files and records were preserved and are not technically signed off here. ETAS-0004 still requires its separate merged-target migration and TL/QA acceptance.

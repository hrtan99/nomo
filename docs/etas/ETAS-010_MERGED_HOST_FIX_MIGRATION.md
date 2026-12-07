# ETAS-010 Merged File, Command, and Console Fix Migration

- Owner: ENG-AGENT
- Date: 2026-09-08
- Status: TL accepted on 2026-09-08; QA-REL validation and PM closure pending
- Change baseline: Nomo `8ecdeb2`; code/test/lock working-tree changes, no product implementation
- Review: [Independent TL acceptance and artifact identity](ETAS-010_TL_REVIEW.md); QA-REL validation remains a separate unchecked gate

## Resolved Runtime

The PM-supplied merged graph compiles without an upstream source patch. The ordinary CLI bootstrap and its general alias now select the merged fixes; no change to the zero-dependency Nomo `etas.toml` or `etas.lock` is required.

| Component | Resolved identity |
|---|---|
| CLI | `eb3d22b10f30fd1d5b4a376d896fec866efe964b` |
| CLI tree | `6ec029dff3d603eafbb42a062a5aee74734e329c` |
| Core | `5406b4b8af37a5000448fb5140879e953ea91a91` |
| Core tree | `7396fcb8bc1344113be39b03caadca5356abe4f4` |
| Interpreter | `673383b6dfa32704d1ccd1f5051e5344aec99c86` |
| Frontend | `f24b44550c655099c9773ab22ba231cfd8ee1fcc` |
| Cargo lock SHA-256 | `85f6b91c18e5ac5a880f1d75e622eabf75378e459a3b84b00ac4b9ff3e0bed03` |
| Installed CLI | `etas 0.1.0`; SHA-256 `b96945bbd663a36960b7b42109a32220aa450622674534c363c63d396cf73c81` |
| Nomo lock SHA-256 | `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b` (unchanged) |

Candidate resolution used isolated CLI/core checkouts before updating the normal bootstrap. The merged manifests reference Git dependencies without revisions; the reviewed Cargo lock now binds the resolved interpreter and frontend. The existing core path overrides bind the verified clean core checkout; they do not patch upstream behavior. The old accepted runtime is preserved in Git history and ETAS-009 evidence.

Cached and empty-volume builds both passed 27 CLI unit tests and 112 integration tests, with four upstream live-model tests explicitly ignored by their configuration. Both builds produced the identical binary hash above. The separate Nomo real-model test passed against the configured omlx/Qwen path; it does not turn those four upstream ignored tests into executed tests.

## Per-Software-Bug Result

| Software bug | Before | Engineering regression on merged runtime |
|---|---|---|
| ETAS-0003 | No usable source-level WorkspacePath constructor | `path<ProjectRoot>` in a normal checked `main` reads the known input file through a configured region; the exact bytes are subsequently observed as command stdin. A write-only region does not authorize this read. Existing missing-path, OS-permission, lexical escape, static symlink and atomic-failure tests remain. |
| ETAS-0005 | Command deadline ignored; output capture unbounded | 50 ms deadline stops a 5 s workload with `BudgetExceeded` (52 ms in the first run). Output caps are per stream: default 1 MiB stdout and 1 MiB stderr are preserved exactly; custom 4096-byte caps accept 0, 4095, 4096 and reject overflow. Stdout-only, stderr-only and simultaneous overflow return typed capture-limit errors before the watchdog. |
| ETAS-0006 | Future drop left the command alive | Cancelling the task terminates/reaps the child and its owned descendant before harness cleanup. Upstream Command tests also cover deadline cleanup and descendants after parent exit. Assertions record runtime cleanup before any failure-only fixture cleanup. |
| ETAS-0007 | Command support value unavailable from normal source entry | `command`, `with_env`, `with_stdin`, and `run` execute through normal `main(args: Array<string>) -> i32`; the saved synthetic result proves exit 7, exact argv/env/stdin/stdout/stderr, and cleared inherited HOME/gateway sentinel. Policy denial and a missing program allowlist reject before a marker command starts; the Host probe separately covers missing checked grants. |
| ETAS-0008 | Second input and dependent output skipped | Pipe input `alpha\nbeta` produces exact stdout `READY\nFIRST<alpha\n>\nSECOND<beta>\n` and stderr `ERR_DONE\n`, with two traced input Host calls. PTY two-line input passes. Identical writes at separate call sites and in a loop all execute; resume from three checkpoints emits only the respective 3/1/0 remaining writes. |
| ETAS-0009 | Pending read ignored a 100 ms budget until input arrived | With stdin held open and empty, the CLI returns its budget error without a release line (128 ms in the first run). Core Console tests separately cover cancellation followed by another read, queued-read deadlines, and shared broker input for Host prompts. Ctrl-C is still process cancellation, not a structured turn-cancel result. |

ETAS-0003/0007's old record literals and unsupported typed CLI entry remain negative type/ABI tests. Their continued rejection is not a failure of the new public constructors. Historical reproduction modes remain intact; `reproduce.sh --verify-fixed` in ETAS-0003/0005/0006/0007 routes to the maintained Nomo fix regression. Those wrapper modes are Nomo integration checks, not new standalone upstream reports. No upstream Issue was submitted or modified.

## Affected Baselines and Assertion Changes

- ETAS-001: isolated package copy passed update/lock/prepare, check/check-all/Phase 1/run/effects; project lock byte identity remained unchanged.
- ETAS-002: 21 cases passed after updating the two expected profile fingerprints. The merged CLI includes filesystem-region configuration in its profile identity; allow/deny fingerprints are now `fnv1a64:372d2aa76d5ab8c9` / `fnv1a64:37acab1654094bce`. Denial behavior remains asserted, not replaced with fingerprint-only evidence.
- ETAS-003: nine deterministic cases, three gateway unit tests, both model software bug regressions and the isolated live Qwen test passed. The six-second reply fits its configured eight-second deadline, and `chat_template_kwargs.enable_thinking=false` reaches the provider. Live fingerprint: `fnv1a64:62788df85496e69c`; Agent networking remains internal-only and the upstream key is absent from the Agent container.
- ETAS-004/005: negative source tests are retained alongside the new positive constructor tests; source assertions now recognize the actual supervisor rather than require the removed unbounded implementation.
- ETAS-006: 15 scripted checks plus nine Host probes passed; nine interpreter tests are included in the scripted checks. Trace-redaction and approval-revalidation assertions remain.
- ETAS-007: schema v18 preserves the existing fixture ledger keys and adds distinct occurrence identities. Thirteen CLI/artifact checks plus eight filtered interpreter regressions pass, including explicit v15 rejection and an expired absolute deadline that prevents the subsequent Console effect. The interruption marker now follows `checkpoint()` and uses a bounded readiness wait. The three application-owned persistence/workspace observations remain unchanged.
- ETAS-008: ten passing cases, one bounded process-cancel observation, and the existing short-`y` behavior. Literal `yes` and default denial remain correct; this migration does not implement Nomo terminal UX.
- ETAS-010: six normal-entry/restart cases pass; the full interpreter suite passes 289 tests. The `command` Host filter executes 10 tests, `console::local_stdio` four, and `filesystem` nine; all pass. A filter must execute at least one passing test overall, even though unrelated test binaries may report zero matches.
- Bootstrap identity: four negative checks reject staged and unstaged changes in both core and CLI. Checks begin with clean source and restore only their own harmless test marker.

## Reproduction Commands

Run from the Nomo checkout on the canonical Ubuntu 26.04 Linux/arm64 Docker environment (Rust/Cargo 1.93.1). Normal bootstrap uses the existing networked dependency service; runtime regressions use the network-disabled dev service.

```bash
bash scripts/etas-003-cli-bootstrap-container.sh
docker compose run --rm --no-deps --tty=false dev \
  bash /workspace/scripts/etas-003-bootstrap-identity-verify.sh
docker compose run --rm --no-deps --tty=false dev bash -lc '
  set -euo pipefail
  export PYTHONDONTWRITEBYTECODE=1
  for suite in 002 003 004 005 006 007 008 010; do
    bash "/workspace/scripts/etas-${suite}-verify.sh"
  done
  python3 -B -m unittest discover -s /workspace/tests -p test_etas003_gateway.py
  for bug in 0001 0002; do
    bash "/workspace/examples/repros/ETAS-${bug}/reproduce.sh"
  done
  for bug in 0003 0005 0006 0007; do
    bash "/workspace/examples/repros/ETAS-${bug}/reproduce.sh" --verify-fixed
  done'
bash scripts/etas-003-live-verify.sh
```

The actual regression runs added a read-only checkout mount. The empty-cache rebuild used the same bootstrap command with a previously absent dedicated volume mounted at `/home/nomo/.cargo`. No privileged container, host socket mount, or broader workspace/network grant was added. ETAS-001 package operations used a temporary copy to avoid modifying the mounted checkout. Host/interpreter tests archive verified source into temporary build directories and seed them from the CLI lock; Cargo may prune packages for these smaller workspaces. The production bootstrap remains `--locked`.

The final consolidated invocation exited 0 after all eight suites, gateway tests, both model regressions, and the four `--verify-fixed` reproduction entry points. In this run Console's 100 ms budget returned in 122 ms. The dedicated clean-build volume and candidate/package scratch directories were removed after verification; normal caches and the source changes remain. `bash -n`, Rust formatting, and `git diff --check` pass. No commit or remote publication was performed by this handoff.

## Scope, SLOC, and Remaining Gates

| Category | Before SLOC | Delta | After SLOC | Before/after raw lines |
|---|---:|---:|---:|---|
| Product `.es` | 5 | 0 | 5 | 6 / 6 |
| Tests/fixtures code | 1,806 | +217 | 2,023 | 2,023 / 2,256 |
| Examples/reproduction code (including existing untracked cases) | 556 | +16 | 572 | 646 / 670 |
| Engineering scripts | 1,450 | +34 | 1,484 | 1,655 / 1,699 |

These are a fresh whole-workspace count, not additions to the older PM aggregate. Count `.es`, `.rs`, `.py`, `.sh` physical lines with awk 20200816; exclude blank and comment-only `#`/`//` lines and count executable/declarative lines (including docstrings). The four existing untracked reproduction directories are included; their only code changes here are four fixed-mode dispatch blocks. No product logic is placed in tests/scripts.

Data-only configuration is excluded: the new fixture manifest is 70 lines; the Cargo lock is 2,086 lines (216 package records, +1 raw line overall). No third-party source is vendored into Nomo; third-party checkouts/build outputs remain container-cache artifacts. Rust fixture formatting used rustfmt 1.8.0. The 10,000 product-SLOC gate remains satisfied at 5; the counting-tool policy still requires TL/QA confirmation before product implementation.

ETAS-0004 remains a separately tracked static call-chain software bug; no end-to-end reproducer required, no race test added, and affected File Host product integration remains blocked. Successful path construction and static denial checks do not resolve it. The Command process-group tests establish cleanup for owned children/descendants, not a general containment claim for arbitrary daemonized programs. Console input output limits and application-level cancellation are not newly claimed.

Raw checkpoints remain sensitive execution data, not a redacted Nomo session. Write-after-run, no successor persistence on resume, workspace binding, fsync/power-loss guarantees, and session-wide token/cost reconciliation remain ARCH-001 responsibilities. Snapshot/fuel tests and the added deadline check do not prove complete session-budget restoration. Schema v15 artifacts are rejected rather than silently migrated.

The engineering handoff originally retained six software bug records at `Fix Available`. TL independently accepted the migrated dependency state and regressions on 2026-09-08, moving them to `Verified`, not `Closed`; see the separate review above. ETAS-0001/0002 retain `Verified`. QA and PM closure remain pending. This handoff does not start SESSION/UI product implementation or close M1.

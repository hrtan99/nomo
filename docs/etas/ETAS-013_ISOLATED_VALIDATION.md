# ETAS-013 — Isolated Validation Execution

- Date: 2026-09-15; owner: ENG-AGENT; independent reviewer: TL (first-package review complete in section 9; residual coverage remains).
- Authority: approved D-09, ETAS-015 exact merge mapping, revised P12/TL-6 sequence.
- Status: isolated setup and first bounded execution package delivered. **Not a full P12 pass, normal migration, ARCH-001 acceptance or MODEL-001 live acceptance.** Remaining coverage and source-contract disposition are explicit below; ETAS-013 is not checked complete.
- No product implementation, upstream source edit/publication, commit, push, live model request, normal bootstrap/cache replacement or original database migration occurred.

## 1. Implemented tooling and identity

PM synchronization, 2026-09-22: section 9 supersedes the earlier pending-review wording in the original engineering observations below. The bounded first package is reviewed, not full P12/migration acceptance. The constructor finding is now [ETAS-0012](ETAS-0012_BARE_STANDARD_CONSTRUCTOR.md); LIAISON-0012 owns local preparation. No historical execution evidence is changed.

Post-dispatch evidence update: LIAISON-0012 preparation is now PM-closed with an explicit gap. Original policy result/source/profile copies and graph identity files named in [the draft](../agent/ETAS-0012_LOCAL_FEEDBACK_DRAFT.md) are missing; PM confirmed the identity/binary and two policy result files absent. Historical references below describe the original run, not currently available verified artifacts. ETAS-013-RECOVER owns exact recovery or narrowly scoped new controls after graph verification. Do not run the old launcher assuming its guarded inputs survive, silently regenerate a new graph or discard the documentary review.

Engineering automation: `scripts/etas-013-isolated.py`, `scripts/etas-013-suites.py`, `scripts/etas-013-storage-probe.py`. Test-only files are under `tests/fixtures/etas013/`: read-only Compose overlay, deployment preflight, CLI/cache/checkpoint checks, outcome-policy source, deterministic-model adapter, validator unit tests and a bounded Rust Host fixture. None is a shipped controller.

Retained host directory: `/private/tmp/nomo-etas013.VWG0ah`, mounted as `/validation`. Cargo home is `/validation/cargo`; target is `/validation/target`. Frontend disk caches are explicitly selected with `--cache-root` under the disposable directory. **XDG_CACHE_HOME alone does not select the CLI frontend cache**; the CLI's default Auto mode without an explicit root is memory-only.

| Repository | Exact merge | Verified tree |
|---|---|---|
| core | `375a6a088eca4df2d0accf4d8c9550901721b1e3` | `3962556e64620eb569f229b2cc03f1b3df76a276` |
| frontend | `59b2115de2ca7c33b5c5743f4113fa51eb3eb69e` | `135ce04dc53d56fb9e9424457b7201c81151c275` |
| interpreter | `481ff62c895978853bc7385d76c1a799a5f780b1` | `a61f73ea4d13c8db7f80129b776d9db9cd77901b` |
| CLI | `8c156adb04812307bf34bfba9d4faa277957b3d2` | `00f2bc7cc1b58da137c898788a784e6d7a301da4` |

The CLI graph contains all 18 expected Etas packages: seven core, six frontend, one interpreter and four CLI-workspace packages. All resolve to the exact local checkout manifests, with no Git/registry Etas package or duplicate Etas name. Each upstream workspace has the appropriate transitive overrides; its full-feature resolved metadata and lock are retained separately. Frontend's unused core `etas_builtin`/`etas_host` patch warnings are recorded, not mistaken for resolved mixed origins. Index/worktree drift is refused; only each disposable Cargo.lock may differ from its checkout. The upstream core tracks a lock, and its disposable replacement is intentionally distinguished from source changes.

| Resolved lock | Packages / raw lines | SHA-256 |
|---|---|---|
| core | 187 / 1,798 | `fe0935188b452d76842bde47d2bd6cc84e464e095b061b61bf94d74138dafc1c` |
| frontend | 66 / 586 | `5bf2bcab0cf2267e9e82945e09466fb829b3fa4af63c102951787f25fb4c9da2` |
| interpreter | 201 / 1,943 | `0200f3bae71f064d0d4d39f5db317b07ddafb18ffb87938f6a82697ead787163` |
| CLI | 232 / 2,247 | `345a20b717ae6d6ca0378e709f23125090aff4d2f5dedc0a6966b8f511ea12f3` |

`identity.json`, `*-overrides.toml`, `*-metadata.json` and `*-origins.json` retain configuration hashes, complete package/source/license metadata, resolved features and dependency edges. Registry resolution was performed only for this disposable graph; it is not an accepted Nomo registry upgrade. Examples include tokio 1.53.1, rusqlite 0.32.1, landlock 0.4.7 and reqwest 0.12.28. Non-Etas multiple versions such as getrandom/syn/windows-sys remain visible in metadata. License expressions were inventoried, not granted project/legal acceptance.

The additional Host fixture uses the same core source, reuses the core lock as an offline seed and introduces no downloaded dependency. Its independently guarded disposable lock is `0fc1d372f18bb0ff7e5c7c3bf3aa8429f6747677df84d6df7916eff705580626`; its full metadata/origin inventory is `host-probe-metadata.json` / `host-probe-origins.json`.

Toolchain: rustc 1.93.1 (`01f6ddf75`, LLVM 21.1.8), cargo 1.93.1 (`083ac5135`), aarch64-unknown-linux-gnu. First build started with newly provisioned empty isolated caches and no target artifacts; offline `--locked` dev build took 1m43s. A subsequent cached build took 12.85s and produced the identical binary:

`e0cd23692ddce1d555fa1a9fe0a0f0ddb14d58b9c4d0fa882f20aec0716684e5` (`etas 0.1.0`).

CLI integration-test compilation also produced `77ab21bb53fa8393b7d689585cda2fc582d4233bade32261affb314f558ff641` in target/debug. This is a test-build variant on the same source/lock graph, not the cold/cached build identity. The final model and CLI artifact/deployment checks use the restored, hash-matching ordinary dev binary. No binary was installed into `/home/nomo/.cargo/bin`.

## 2. Actual container boundary

The unchanged base environment remains Linux/arm64, UID 10001, 4 CPUs, 4 GiB memory, PID cap 256, read-only root, capabilities dropped, no-new-privileges, seccomp and network-none for execution. Existing `dependency` service was used only for provisioning. No gateway or live credentials were involved.

Important tooling correction: the initial `docker compose run --volume ...:ro` arguments did **not** replace the inherited read-write workspace/cache mounts. Read-only inspection exposed this before the P12 suites. The dedicated Compose overlay explicitly sets `read_only: true` on both existing mounts; `/proc/self/mountinfo` then confirmed it. Initial provisioning/build commands had writable inherited mounts but wrote only the explicitly selected `/validation` paths; do not retrospectively claim OS-level read-only preservation for those early commands. Final accepted binary/source/lock/config hashes and tracked-delta checks match the initial baseline.

`platform.json` records kernel `6.10.14-linuxkit`, aarch64, CapEff=0, NoNewPrivs=1, Seccomp=2, actual mounts and interface flags. Only loopback is UP and there is no IPv4 route; inactive kernel tunnel interfaces are not treated as external connectivity. Landlock version query returned **-1 / errno 38 (ENOSYS)**. That establishes unavailability through this deployment, not whether the kernel or filtering layer is responsible. Positive Landlock confinement, runtime-file admission, command cancellation/descendant/state/FD/network isolation and native-Linux acceptance are **BLOCKED_PLATFORM / not executed**. No unconfined fallback, extra syscall allowance, privilege or wider read root was used.

## 3. Executed results by layer

Counts below are test-function/fixture assertions, not assertions hidden inside tests. Repeated runs are not added to totals; subprocess helper invocations are not separately counted.

| Layer / retained output | Result |
|---|---|
| Frontend/type/effects: `results/source-1789406785392772253/summary.json` | 200 passed, 0 failed, 1 ignored helper |
| Source/embedding storage/restore + Host storage: `results/storage-1789406981086497719/summary.json` | 264 passed, 0 failed, 1 ignored helper |
| Embedding/HTTP cancellation + actual CLI: `results/lifecycle-1789407243206395548/summary.json` | 19 passed: 11 invocation, 1 HTTP transport, 7 CLI; 0 failed/ignored |
| Added Host defaults/SQLite fixture: `host-probe-test.log` | 5 passed, 0 failed/ignored; empty doctest target is not counted |
| Deterministic Model Host: `model-copy-n8hyqxi0/verification.log` | 42 passed on the ordinary hash-matched binary; not live Qwen |
| Graph validator: `python3 tests/fixtures/etas013/test_tooling.py` | 6 passed: exact mapping, duplicate, Git origin, wrong local origin, missing package, empty graph |
| Final CLI artifacts/cache: `blackbox-artifacts-x9tyiecb/results.json` | 19 passed, 0 failed; 1 serialized metadata comparison observation, not byte-equivalence acceptance |
| Outcome policy: `blackbox-policy-73cbvvid/results.json` | Check/effects pass; bare nullary construction fails; supported invoked-constructor control passes |
| Actual Command refusals: `blackbox-deployment-sjjpmgo2/results.json` | 1 source check + 4 targeted refusals pass |

The two ignored entries are `frontend_disk_store_holder_helper` and `storage_process_cas_helper`; their enclosing tests invoke helper subprocesses. No live or Landlock ignored test was secretly enabled or counted as passing.

### P12 coverage and limits

| Case | Observed evidence / remaining boundary |
|---|---|
| P12-01 | Exact graph/locked builds; frontend/type generic bounds, imports, recursive nominal types, coverage and recursive metadata refusal. Real v2 cache copied before newer execution; fresh v3, reused v3 and recomputed v2-copy have matching effects and runtime output. Bare standard nullary construction has the source-contract software-bug observation below. No general package migration or all-cache-format equivalence is claimed. |
| P12-02 | Preserved genuine v18 generated by the accepted binary and rejected by the newer CLI, no marker/artifact mutation. It is refused at current-profile compatibility **before payload schema decoding**. Genuine v32 run/resume prints AFTER but not completed BEFORE. Schema-only v30/v31/v999 negatives are explicitly not historical artifacts. Malformed JSON and stricter current depth refuse before output. ADT tests exercise JSON and in-memory checked identity tampering, valid enum/plain/nominal record restore; checkpoint tests retain consumed fuel and completed Host ledgers. CLI stricter-depth refusal is not a successful run under a tighter profile. |
| P12-03 | Backend-issued versions, scoped/noncanonical tokens, stale/mismatched tokens, one CAS winner across separate connections/processes, cursor scope/generation and bounded values/pages. Legacy migration tests create their own synthetic TestWorkspaces; no S1 or user database is opened. |
| P12-04 | Prepared operations, wrong-target receipts, actual lost acknowledgement, new-invocation reconciliation, bounded/expired receipts, replay identity and cancellation after commit. The supported-call-form Nomo-policy test explicitly refuses Unknown/NotCommitted/Unresolved/Expired and permits only committed markers. This is a test policy, not an adopted application protocol or automatic runtime suppression of arbitrary statements. |
| P12-05 | Default value/result limits, decode/depth/node/overflow and aggregate history limits; queued/running cancellation, lost delivery, commit/rollback uncertainty; added corrupt/read-only copies and bounded busy writes. **Physical full-device/SQLITE_FULL injection is NOT RUN**; lowered configured limits or generic rollback failures do not substitute for it. No power-loss, OS-I/O termination or full resource-allocation benchmark claim. |
| P12-06 | Public history/context source routes, 101-message bounded pagination, concurrent append/stale cursor, lost context publication, retained caller context and current policy denial. Internal append/resolve receipts are tested separately; reconcile_context is not presented as append reconciliation. No automatic summarizer, latest-workspace-session selection or cross-store transaction is implemented. |
| P12-07 | Stop before poll, CPU loop, handler/retry, pending Host completion, dropped owner/observer, real execution versus join observation and fresh resume control. Local HTTP cancellation does not establish that a remote model stopped. Real isolated Command lifecycle remains platform-blocked. |
| P12-08 | Real INT/TERM exits (130/143), repeated signal/blocked output, bounded shutdown reporting, resume and cancelled approval-input/next Console line/EOF. This does not prove Nomo prompt epochs, post-cancel persistence or return to a next application turn. No full new PTY/application approval matrix is claimed. |
| P12-09 | Missing isolation and unknown selector exit 2 with exact config diagnostics. Container/WASI selectors reach Command.run then exit 3 with `requested isolation backend is unavailable on this platform`; neither command nor following marker appears. Landlock positive cases are explicitly blocked by preflight. |
| P12-10 | Returned application/deployment questions: filesystem identity scope across restart/replacement, owner exclusion, stopped-worker proof and takeover. No invented identity API, ownership controller or native-Linux proof. |
| P12-11 | Deterministic thinking=false, request deadline/attempt accounting, prior context, output bounds, token reservation, failed attempt, authority and fake credential cases pass. Restored application ledger/redaction/approval/cross-store policy and real Qwen remain separate unimplemented/unverified requirements. |

Measured Host defaults: value 1,048,576 bytes, result 4,194,304 bytes, depth 48, nodes 16,384. `StorageLimits::value_size` charges 48 bytes for the empty string representation; the exact in-memory string payload ceiling tested is 1,048,528 bytes, with +1 refused. Both default backends accept a 1 MiB−4096 synthetic string, reject 1 MiB+1 before mutation and retain the earlier value. This is not an assertion that raw JSON bytes equal value-budget bytes. Busy write refused in **124 ms**, with no key after the blocking transaction rolled back. Corrupt/read-only input originals and copies remain byte-identical.

## 4. Concrete findings for independent disposition

### Source-contract software-bug observation: bare standard nullary constructor

In `policy.es`, `Lookup.Unresolved` passes `etas check` and effects inference, then `etas run` exits 3 with `InvalidArguments: import alias does not name a runtime value`. Replacing the alias with `ReconcileResult.Unresolved` also failed in the retained canonical control (`blackbox-policy-kjipk7hq`). Therefore the initial alias-only attribution was withdrawn.

The actual public declaration is a zero-argument constructor Flow. Merged interpreter `testing/cases/storage_outcomes.rs:75–76` invokes `ReconcileResult.Unresolved()` and `Expired()`. The separate invoked-form copy, retaining aliases, passes all conservative policy branches. No upstream edit was made. TL must decide whether accepting the bare expression is a type-checking software bug or a committed-contract mismatch; no new severity/ID/duplicate attribution or upstream publication is asserted. Source-defined nullary enums accepting bare values do not by themselves settle the standard-constructor contract. Production adoption of the disputed form remains stopped.

### Cache comparison: no established functional software bug

The first ENG assertion incorrectly required every rewritten cache row to become v3 and serialized payloads to match byte-for-byte. Actual v2-copy recomputation left 3 v2 metadata entries (`artifact_manifest`, `body_artifact_reuse_index`, `signature_facts`) alongside 8 v3 entries; a fresh cache had 11 v3 entries. Common v3 fingerprints agreed, while serialized type/effect payload hashes differed. Cache/reuse bookkeeping and byte equality are not established application contracts.

The corrected test retains that comparison as an observation and additionally requires exact effects output and exact `BEFORE\nAFTER\n` runtime output agreement between the copied-old and fresh caches. Those functional comparisons pass, and the untouched original v2 cache remains unchanged. The earlier assertion failures are retained in `blackbox-artifacts-tapjgthr` / `blackbox-artifacts-s_amvgji`, not counted as upstream failures or silently rewritten. TL still reviews the residual metadata and adequacy of this bounded cache evidence before migration; no blanket cache-format acceptance is inferred.

### Necessary fixture adaptations, not product changes

- New CLI package checking attempts to lock `.etas/package-index.lock`; running the existing model harness directly on the read-only workspace failed before testing. The final wrapper uses an owned writable product copy.
- New effects include the declared output type: `Agentic.infer[nomo.provider.TextModel, string]`, from frontend `infer/semantics/requirements.rs:180–210`. The copied model harness adapts exactly one asserted action string; the original comma-split assertion could not represent the new parameter list. All model protocol/history/budget assertions remain unchanged; the original harness hash is preserved.
- Initial deployment checks only asserted nonzero exit and therefore wrongly accepted an effect-declaration error for the container/WASI cases. The corrected source is checked first and actually invokes Command.run; assertions now require the exact backend-unavailable diagnostic. The prototype `blackbox-deployment-fjrmtg7v` is superseded and is **not** positive backend evidence.
- Early setup script failures involved mixed stderr/JSON parsing and unnecessary unused-patch lock churn. They were corrected before the guarded package execution; no upstream code was patched to obtain a pass.

## 5. Reproduction and retained evidence

From the repository root, for the existing guarded graph:

```sh
ETAS013_DIR=/private/tmp/nomo-etas013.VWG0ah
etas013_dev() {
  docker compose -f compose.yaml -f tests/fixtures/etas013/compose.yaml run \
    --rm --no-deps --tty=false --volume "$ETAS013_DIR:/validation" \
    --env CARGO_HOME=/validation/cargo --env CARGO_TARGET_DIR=/validation/target \
    --env XDG_CACHE_HOME=/validation/frontend-cache --env CARGO_BUILD_JOBS=2 \
    --env PYTHONDONTWRITEBYTECODE=1 dev "$@"
}
etas013_dev python3 /workspace/scripts/etas-013-isolated.py guard
etas013_dev python3 /workspace/scripts/etas-013-isolated.py build
etas013_dev python3 /workspace/tests/fixtures/etas013/platform_probe.py
etas013_dev python3 /workspace/scripts/etas-013-suites.py source
etas013_dev python3 /workspace/scripts/etas-013-suites.py storage
etas013_dev python3 /workspace/scripts/etas-013-suites.py lifecycle
etas013_dev python3 /workspace/scripts/etas-013-storage-probe.py
etas013_dev python3 /workspace/tests/fixtures/etas013/blackbox.py artifacts
etas013_dev python3 /workspace/tests/fixtures/etas013/blackbox.py policy
etas013_dev python3 /workspace/tests/fixtures/etas013/blackbox.py deployment
etas013_dev python3 /workspace/tests/fixtures/etas013/model.py
python3 tests/fixtures/etas013/test_tooling.py
```

`policy` intentionally remains nonzero while the bare-constructor case fails; its invoked-form control is separately recorded. Do not treat a zero-test target as passing the intended selection. The ordinary binary can be restored with `build` after Cargo integration-test builds, as done for the final model/artifact runs.

New provisioning uses a fresh `mktemp -d` directory, the same Compose overlay/volume/env arguments, `--profile networked`, service `dependency`, and `python3 /workspace/scripts/etas-013-isolated.py prepare`. It never replaces an existing `identity.json`. New resolution is not automatically this recorded graph: retain/review its locks or replay the retained exact locks/sources with locked dependency fetches. Execution remains in `dev` network-none. The `logs/` directory records command, status, stdout and stderr; individual suite directories retain complete test names/counts and command arrays.

## 6. Preservation, cleanup and SLOC

Accepted binary remains `0dead4ce2fd435a2c711629a7197bc0da041ed7ad2ff241f2f4f9b3ef17fbaad`. Product hashes match the before-run inventory; original model test SHA-256 remains `640b7108522c6e74a6de7c8992570aa187e4b42a1ab6b2b6402359bf23f83294`. Root etas.toml remains `46545576bfbd11a6ea07977140aba8bc039f0796f1c7c79e4af47ccdc18766f2`; etas.lock remains `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b`; accepted Cargo.lock remains `3e8bfec4e09a57b52bcf4bb29f9e8c394eb91e23eadf1eb8287de9a2ff8e60d1`.

Original compose.yaml/Dockerfile hashes remain `e7016be9af9557bd875288186add5ef6ea76c45b6e43ec1a3b73def4bd8746c2` / `03649887c7d0c762cebb2942cbe09c1e260257287a152289cac90b98e41c0224`. Existing tracked patch/script/test delta against `8ecdeb2` remains `83600096a72d8b1766039912db0b219631672649ba60dd5b052b81c7d3732e95`. Normal bootstrap, configuration, original fixtures and original databases were not edited/opened for migration. `docs/planning/STATUS.md` was not modified.

All one-shot containers use `--rm`; their private tmpfs and scoped subprocesses end with the container. Upstream TestWorkspace and model temporary fixtures perform their own cleanup. The read-only-database test restores permissions only on its owned copy. The approximately 14 GiB disposable source/cache/build/evidence directory is **retained for TL reproduction**, not claimed deleted. There was no global cache purge, database deletion or cleanup of another agent's temporary directory. Remove only that exact retained directory after evidence retention/review; no cleanup automation is installed.

Counter: `nomo-physical-v1`, SHA-256 `23fc8aa0210bb11c3603831f975a123e2c5d6489944cb5b2dcae79aada2470d1`. Closing measurement, relative to the preserved pre-task workspace:

| Category | SLOC / raw lines | Files | Task delta SLOC / raw lines |
|---|---|---|---|
| Product (`src`) | 337 / 381 | 8 | 0 / 0 |
| Tests | 3,405 / 3,840 | 41 | +482 / +556 |
| Examples/reproductions | 581 / 681 | 16 | 0 / 0 |
| Engineering scripts | 1,886 / 2,167 | 30 | +261 / +303 |

Test/engineering increments are test-only; generated copies are not new shipped runtime code. Four upstream source trees contain **284,736 raw Rust lines** (including their tests), reported as dependency scale, not Nomo product SLOC. Resolved dependency/license/feature scale is retained in the metadata; generated locks/configuration are separate from code counts. Closing local checks passed: six graph-validator tests, parsing of all seven new Python files, and `git diff --check`. Original product/configuration/lock/harness hashes and the tracked patch/script/test delta were checked again and remained unchanged.

## 7. Handoff and remaining work

- [x] ENG establishes and verifies exact isolated sources, transitive mapping, locks, toolchain and cold/cached build identity.
- [x] ENG implements and executes the first bounded P12 package, retaining corrected fixture results, source-contract observation and platform refusal separately.
- [ ] ENG completes remaining agreed coverage/corrections, including an actual bounded full-device/SQLITE_FULL case or an explicit reviewed disposition; no limit test is substituted for it.
- [x] TL independently reviews the delivered first package, source-contract/caching observations and explicit P12 limits. September 15 disposition below accepts bounded evidence only; remaining coverage and full acceptance are not complete.
- [ ] TL reviews subsequently delivered coverage/corrections before any full ETAS-013 acceptance.
- [ ] PM closes/requeues ETAS-013 after the required owner/reviewer disposition. Normal migration, product storage/controller implementation and ARCH/ENV/QA acceptance remain separate.

This document is the local handoff. No repeated rejected task-message send, upstream Issue, external notification or public report was made. Liaison retains upstream publication ownership.

## 8. PM Receipt and Next Assignments

PM received this partial delivery and checked the three retained suite-summary totals (200/264/19 passes with the two named ignored helpers), retained platform report, current counter and preserved manifest/locks/base environment/model-harness fingerprints. These are read-only completeness checks, not independent execution or technical approval. TL's last task turn predates this handoff; no final review is claimed.

Completed owner setup/first-run subtasks are removed from the active queue with this evidence retained. ENG now covers bounded SQLITE_FULL or an explicit limitation and concrete corrections; TL reviews the delivered package now, including constructor contract, cache assertions and coverage. See [current assignments](../agent/NEXT_TASKS_2026-09-15.md). ETAS-013 remains In Progress. No full P12 acceptance, new bug/duplicate classification, normal migration, live result or broader environment authority follows. Retained review data has not been deleted.

## 9. TL Independent First-Package Review — 2026-09-15

**Accept this as a bounded partial validation delivery, not a full P12 pass or migration recommendation.** TOOL-001A on accepted ETAS-011 takes priority; SQLITE_FULL remains explicitly deferred/not run, and no storage or Command completion gate is imposed on that read-only product slice. No product change or broad rerun is requested.

TL read all three new automation scripts, the Compose overlay, all five Python fixtures, policy source and Rust Host fixture. Independent read-only checks matched all four checkout HEAD/tree identities, absence of upstream source/index changes outside the documented disposable locks, four lock hashes, override hashes, 18 distinct local Etas package origins in retained CLI metadata and the ordinary binary hash `e0cd2369...6684e5`. `binary.json` and `cached-build.json` agree. Accepted Nomo locks and base Compose/Dockerfile hashes still match the preservation record. No normal graph was rebuilt or replaced.

TL reconciled retained 200/264/19 suite summaries with selections and sampled underlying test logs, the five Host-test log, 42-model-check log, and actual artifact/policy/deployment result records. Independently reran only `PYTHONDONTWRITEBYTECODE=1 python3 tests/fixtures/etas013/test_tooling.py`: **6 passed**. The 200/264/19, 5, 42 and CLI results are **reviewed ENG executions**, not new TL runtime executions. No ignored/helper/zero-test result is promoted to an additional pass. Explicit model effect-string adaptation and writable disposable product copies preserve the original protocol assertions; early unsuccessful prototypes remain superseded evidence, not passing cases.

### Constructor disposition — concrete checked-execution software bug

The additional source inspection resolves the earlier ambiguity more narrowly than calling this an alias-only failure or merely assuming that zero-argument Flow declarations forbid bare values:

- Core merge `375a6a0`, `crates/etas_std/src/modules/memory/outcome.rs`, registers `Unresolved`/`Expired` as zero-argument enum constructor Flows.
- Frontend merge `59b2115`, `crates/etas_types/src/pipeline/body/collect/expr.rs:657–676`, **explicitly** recognizes a standard Constructor with an empty parameter list and gives its bare imported path the instantiated **output type**. This is deliberate checked-value handling, not just an unnoticed missing callable check.
- Interpreter merge `481ff62`, `crates/etas_interpreter/src/eval/const_expr.rs:195–242`, evaluates that import through `eval_std_value_alias`, which accepts `StdDecl::Value` (and special Option.None), not these constructor Flows, then returns the observed `import alias does not name a runtime value` error. Retained canonical and renamed controls show that renaming is not the cause; invoked constructors succeed.

Disposition: a **checked frontend/interpreter compatibility software bug**, primary technical route **INTERPRETER**, severity **S2** for this isolated graph: the bare checked value cannot execute, while an explicitly invoked test form works. Expected behavior is agreement between accepted checked-value semantics and execution; matching runtime construction is the direct remedy for the inspected implementation. If the language owner instead chooses to disallow bare standard constructors, the checker must reject them consistently and that contract change must be explicit. This does not assert an uninspected normative SPEC rule. It warrants a separate record, **not an inferred ETAS-0011 duplicate**; register-owner/Liaison preparation and duplicate search remain separate from this review and no public message is authorized.

Keep the bare failure as a negative observation and use `Unresolved()` / `Expired()` for this test policy. Do not mark the whole `policy` command green; only its supported control is accepted. No new product workaround/ADR or feature admission follows. Fix acceptance requires both original/canonical/renamed cases to agree with the chosen contract while retaining the invoked control and conservative outcome branches. This candidate-graph observation does not block accepted-graph TOOL-001A.

### Cache, deployment and remaining coverage

The corrected cache assertions are appropriate **for this one checkpoint fixture**: original v2 is preserved, recomputed copy and fresh v3 have matching effects and runtime output. Residual old rows/unequal serialized bytes alone do not establish a functional software bug or unsafe reuse. Final frontend `session/project.rs:1005–1009,1047–1051` rejects incompatible manifest/reuse-index metadata before loading it; these checks support the bounded interpretation, not all-cache-format equivalence. Retain the observation and separate caches; broader cache migration is not accepted.

Accept the recorded effective read-only workspace/accepted-cache overlay correction, with its explicit early writable-mount caveat; matching file hashes do not retroactively prove all early filesystem accesses were read-only. Future TOOL-001A launchers must verify effective mounts too. The retained preflight's ENOSYS/errno 38 supports **BLOCKED_PLATFORM**, not a specific kernel-versus-seccomp diagnosis. Corrected backend tests actually reach the intended refusal; no positive isolation, descendant cleanup or native-Linux result is inferred.

Real v18 CLI refusal is correctly attributed to profile compatibility before schema decoding; schema-only v30/v31 negatives are not historical artifacts. Full-device/SQLITE_FULL, remaining application identity/ownership/approval/ledger composition, production SPEC synchronization and live Qwen remain open. Do not ask ENG to complete unrelated SQLite/Command work before TOOL-001A delivery. There is no blanket correction to the delivered first package; future acceptance must resolve or explicitly transfer these residuals. TL modified documentation/checklists only; no retained evidence was deleted.

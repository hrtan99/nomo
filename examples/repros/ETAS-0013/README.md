# ETAS-0013 Memory Match constructor software bug

Standalone evidence for [the defect record](../../../docs/etas/ETAS-0013_MATCH_CONSTRUCTOR_REGISTRATION.md). This package contains no Nomo business code, database access, storage preparation or commit. The synthetic token exercises only public constructors; it is not backend-issued version or commit evidence. The profile allows Console only so success can print a marker.

Submitted on 2026-10-03 as [etas-core #16](https://github.com/etas-project/etas-core/issues/16); OPEN with exact title/body verified. Local workaround status remains Mitigated.

Follow-up at 06:45 UTC: upstream [reports a fix candidate](https://github.com/etas-project/etas-core/issues/16#issuecomment-5966451536) and macOS success for this unchanged package. It is not merged; Linux/aarch64 downstream validation is pending. Exact candidate commits and coordination requirements are in the defect record. The source pins, failing observations and hash-locked observer below intentionally remain historical affected-graph evidence.

## Reproduce

Use the identified affected CLI on Linux/aarch64. From a clean copy of this directory:

```sh
etas check --all .
etas run . --allow-effects
```

Expected: both exit 0 and the run prints `PUBLIC_CONSTRUCTOR_OK`. Observed: check exits 0; run exits 3 with `error[analysis::InvalidArguments]: import alias does not name a runtime value` at `src/app/main.es:8:21`, and no marker. No package dependencies are declared; no Etas lock is required or generated.

## Exact tested graph

| Component | Revision |
| --- | --- |
| core | `375a6a088eca4df2d0accf4d8c9550901721b1e3` |
| frontend | `59b2115de2ca7c33b5c5743f4113fa51eb3eb69e` |
| interpreter | `481ff62c895978853bc7385d76c1a799a5f780b1` |
| CLI | `8c156adb04812307bf34bfba9d4faa277957b3d2` |

CLI reports `etas 0.1.0`, SHA-256 `d132effe40b47ca023642ec1c1d09f4498bfceccd51d41e18fddd45c5fc288e2`. Build toolchain: Rust/Cargo 1.93.1. Runtime: Linux/aarch64 Docker, kernel `6.10.14-linuxkit`, glibc 2.43. Cross-repository path overrides selected the source pins above; these were fresh Cargo resolutions, not recovered old locks. Original build/lock/origin evidence is retained read-only at `/private/tmp/nomo-session-store-graph.fzpZsn`.

| Retained Cargo lock | SHA-256 |
| --- | --- |
| core | `9d0731d8ba1838cde19f3b9b6ffe465b9869ee18e26aedcff01981bddc886c48` |
| frontend | `17c75ae642a7434ad323c922e7a185a20c6a57fd8cf5a89481de50205f071133` |
| interpreter | `6d32460a735f29a3b70f3bc4fe004deacdcd4df58ee7ff4850f20a4fc91ab915` |
| CLI | `9cb5fb388cac6a061dcd8393b32dc342346ecd6323b5ec9153239d1895379b81` |

## Six constructor observations

`verify.py` writes fresh independent packages and full per-command results under its required evidence directory. It refuses a different CLI hash. Exit 0 means that the **recorded software bug** and passing controls were reproduced; this is not a general fix-regression runner. For a future admitted graph, test the public package directly and update the expected assertions through engineering review.

```sh
python3 -B verify.py /path/to/affected/etas --evidence-root /path/to/new/evidence
```

| Case | Check | Run | Marker |
| --- | ---: | ---: | --- |
| `version(...)`, assert opaque string | 0 | 0 | present |
| Imported `Missing` value | 0 | 0 | present |
| Imported `Match(observed)` | 0 | 3 | absent |
| `std.memory.Match(observed)` | 0 | 3 | absent |
| `WriteCondition.Match(observed)` | 0 | 3 | absent |
| `std.memory.WriteCondition.Match(observed)` | 0 | 3 | absent |

All four failures have the same diagnostic. These reduced controls only construct values; the original TL/ENG six-case preparation tests remain separate evidence in the defect record.

## Liaison execution on 2026-10-03

Exact invocation from the repository root, using existing image/profile with no network, read-only workspace/cache/source graph, and one new writable evidence directory:

```sh
docker compose -f compose.yaml -f tests/fixtures/etas013/compose.yaml run --rm --no-deps --tty=false --volume /private/tmp/nomo-session-store-graph.fzpZsn:/validation:ro --volume /private/tmp/nomo-etas0013-liaison.LKPJIa:/liaison --env CARGO_HOME=/validation/cargo --env XDG_CACHE_HOME=/tmp/etas0013-liaison-cache --env PYTHONDONTWRITEBYTECODE=1 dev python3 -B /workspace/examples/repros/ETAS-0013/verify.py /validation/target/debug/etas --evidence-root /liaison
```

Final observer exit: 0. All 12 command exits, four exact diagnostics and six marker expectations were asserted. Evidence directory: `/private/tmp/nomo-etas0013-liaison.LKPJIa/match-repro-0_dcy5b1`; each case retains its source and manifest. `results.json` SHA-256: `508f49f6fcf9bfe16aef1d03664cd1e2d1345f63a2082d048958ff961b610f3a`.

Initial output in `match-repro-zjb069nr` is preserved. Its six check/run results already matched the table, but the observer incorrectly omitted the diagnostic's closing bracket and returned 1. The assertion formatting software bug was corrected and all cases rerun in the new directory above; no initial output was relabelled or overwritten.

| Published input / observer | SHA-256 |
| --- | --- |
| `etas.toml` | `e75b8151fdc69064465b830122208382e2f8646a6706d2d427fec9b593498766` |
| `src/app/main.es` | `94893b7c8d357186a0321cb4ccaf2f565fa2449203f5460d9ab0201453c381b5` |
| `verify.py` | `f9fa4b9564331bb3573bd1a9224fe7d5076a343492887dd2e4bc63929d945d6b` |

The public body is [UPSTREAM_ISSUE.md](UPSTREAM_ISSUE.md). Publish that body only, not this local evidence README, the internal defect record, raw logs, or absolute paths. Submission and duplicate/fix checks are recorded in the defect record. The local workaround remains Mitigated under ADR-0012; constructor reproduction is not a storage/CAS success claim.

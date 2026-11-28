# Managed-terminal engineering handoff — 2026-11-28

Status: **incomplete; not a release candidate or binary distribution**. This
collects the implemented SDK slice, retained source, executable startup path and
remaining acceptance gates. It does not select the failing PTY patch, approve a
license, send a PM message or claim the 8/10 target has passed.

## Exact selected source and SDK

The feature branch is `feat/managed-terminals`. Product source remains the same
112-module baseline qualified by SDK commit `46821a5`; subsequent owner work is
retained as unselected patches. Evidence commit `cd1cc15` records the original
full capture and token-limit consumers, with source hashes and actual outcomes.
Use these immutable references when reviewing the results; later documentation
commits do not change the product source or installed SDK.

| Official component | Frozen revision |
| --- | --- |
| CLI 0.25.0 | `20d9324e9ceef0d92f61d05ed981a3b7a60ecffb` |
| Core / std 0.11.0 | `91492a173ccd304d27677b5992c2fe7a67066385` |
| Frontend | `dea769b6b0a0d05de998d33d8a2c6a11353a34b9` |
| Interpreter | `5826097481bfde427270718e077a4e74f9d205f8` |

The standard release binary SHA256 is
`4bf5e43372dfafa25d6dc20d097ec712e5cd3f52f3cdfd78c128d72a340817a5`,
installed at `/home/nomo/.cargo/etas-0250-release/install/bin/etas`.
[SDK receipt](managed-pty-sdk-0250-20261128.json) and
[configuration](../../config/etas-0250-official.json) retain the lock, SDK artifact,
manifest, build resource plan and previous installation identity.

## Install and use the selected baseline

Run these commands from the repository root with Docker/Compose, Git and Python
3.11+ available. They are the existing preparation/install entry, not a new
installer. The source targets the configured Linux/aarch64 Docker image.

```sh
./scripts/container-build.sh
./scripts/etas-0250-official-container.sh prepare
./scripts/etas-0250-official-container.sh build
./scripts/etas-0250-official-container.sh verify
./scripts/nomo-native-tools.sh
./scripts/nomo --help
./scripts/nomo /absolute/existing/project
```

`prepare` needs the configured networked dependency lane. The first SDK build used
one Cargo job, four CPUs and 6 GiB and took 19m46s; that is an observation, not an
installation time guarantee. Source/runtime validation stays at four CPUs, 4 GiB
and 256 PIDs. Reuse the verified installed SDK for application edits.
`nomo-native-tools.sh` installs the pinned Taplo configuration tool. Supply the
existing `MINIMAX_API_KEY` through the environment; credentials are not part of
this handoff. Normal operation still asks for native approvals.

After an application/SDK update, `/quit` old resident Hosts before using the new
code. Ctrl+P then Ctrl+Q retains a Host; it does not reload its program. No existing
user Host is terminated by these notes. Current `/spawn`/`/poll`/`/send`/`/close-input`
operate pipe jobs. `/terminal` commands from the candidate patch are unavailable
in the selected baseline. The SDK's PTY example is not Nomo's own terminal UI.

## Saved state, migration and rollback

Native history defaults to `~/.local/state/nomo/native`; `NOMO_NATIVE_STATE`
selects an exact alternative directory. Stop the old application and its jobs
before making a stopped-state backup. Keep the whole state directory together,
including SQLite companions and editor/job files. Detaching is insufficient.

The SDK-only slice does not move Nomo's stored type declarations. Earlier Nomo
source-layout and enum changes require the explicit migration in the
[current README](../../README.md): `native-string-state` means the pre-enum
112-file layout through `60dc3a9`, while `native-02413` means the pre-consolidation
layout. These identify stored data formats, not the installed compiler version.
Migration creates a fresh destination and retains its source and evidence;
select its `/state` directory only after it reports completion. Historical
migration receipts retain their original SDK scope; this PTY slice has not
rerun all migrations on 0.25.0. Unknown outcomes remain unknown and are not replayed.

The 0.24.13 binary/SDK are retained independently and their identities were
verified after installation. Rollback requires the matching prior application
source (`241b4ec0f4810faf8f4597f8a51838e391087bb7`) and its launcher/configuration,
plus a stopped-state backup from before the upgrade. Preserve the current source
and state separately; use the old source in a clean checkout and point it at that
backup. Reusing a running new Host or merely overriding `NOMO_NORMAL_GRAPH` does
not change the current launcher's explicit SDK path. Downgrade reading of a
database already written by the new SDK is **not qualified** by this slice.

## Requirement evidence and remaining gates

| Task | Actual result | Required next evidence |
| --- | --- | --- |
| 001 SDK | Passed: full official graph, 112 baseline sources, unchanged PTY example (TTY, resize, Unicode, code 7, settled requests) | Keep this identity or qualify a full replacement graph |
| 002 Ownership | Spec/data/owner source retained, not selected; checked capture facts fail | Full normal composition checks with live handles confined to resident owner |
| 003 Native PTY | Adapter draft retained; no Nomo PTY execution | Native approvals, concurrent pending read with write/resize, complete merged bytes, real Code/Signal and cleanup |
| 004 User/model entry | Command ADT/parser/tools draft retained; positive observer unexecuted | Normal user and model workflow with Unicode input, safe text pages and preserved conversation |
| 005 Continuous archive | Original 472-file consumer rechecked unchanged: fails source check, no OOM; concrete new owner check hits 4 GiB OOM | Original idle-output oracle plus sole cursor, detach/reattach, project switching, pending-read stop and fresh-Host archive without replay |
| 006 Long tasks | Original full consumer fails after two synthetic responses reporting 100,020 tokens each; no edit executes | Independent cumulative/context/output controls and supported loop compaction, with the intended long coding task passing |
| 007 Release | Current SDK/evidence/startup/migration/rollback dossier prepared | Exact usable candidate, real provider coding/TTY/history flow, 8/10 representative tasks, denial/cancellation cleanup, approved license and distribution package |

[Generic owner](candidates/managed-terminal-owner-0250.md),
[concrete owner and resource result](candidates/managed-terminal-concrete-owner-0250.md),
[unchanged original capture recheck](candidates/native-output-capture-ioc-0250.json),
and [original long-task result](limits-0250-20261128.json) contain the reviewable
sources, identities and measured limits. No passing real-provider result or
representative benchmark is inferred from synthetic replies. The benchmark draft's
budgets/repetitions are not treated as approved merely because its 8/10 threshold
is named by the goal. No provider run was added while the PTY candidate cannot check.

The current frontend's `task_owner_scope` checks lexical managed callbacks and
stops at ordinary flow boundaries. Moving `Task.start` into a named ordinary
factory is not a valid substitute for the required owner. This was established
by reading the pinned official Task source/ownership checker, not by running
another failing variant. No public cancellation method or fictional reconnect
API was introduced. [Pinned ownership check](https://github.com/etas-project/etas-frontend/blob/dea769b6b0a0d05de998d33d8a2c6a11353a34b9/crates/etas_types/src/pipeline/body/materialize/continuation.rs).

The [2026-11-29 ordinary-entry follow-up](candidates/managed-terminal-entry-0250-20261129.md)
uses the exact concrete-owner source and the original 4 GiB cap. It fails with
checked capture facts in 15.801s at 1,152,737,280 peak bytes, without OOM and
before application execution. Official checked-entry caching still requires the
candidate to compile first; this path does not produce a usable PTY candidate.

Current upstream observations:

- [Full capture/owner consumer](https://github.com/etas-project/etas-frontend/issues/103#issuecomment-7241728739). The old isolated minimum was closed; these full consumers are not accepted by that result. OOM and checked-fact failures are distinct observations with no isolated shared cause.
- [Current token-limit consumer](https://github.com/etas-project/etas-interpreter/issues/125#issuecomment-7241730895). Limits remain coupled on the frozen SDK; reducing declared usage or requesting an unrestricted output cap is not selected.

No root LICENSE/COPYING/NOTICE file is currently tracked. Product license choice
and the distribution's required notices remain open before external packaging.
Runtime credentials, private recordings, user state and local traces are excluded
from a distribution. This document is prepared for review; no PM/other-agent
message or packaged release has been sent.

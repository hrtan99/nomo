# SDK 0.27.6 and approval refusals — 2026-11-30

All entries use the official CLI 0.27.6 and std 0.12.3. This release delivers typed permission denials for atomic file replacements and foreground commands. The workbench handles these at the operation boundary. A refused model switch keeps the selected model, and a refused tool ends the current turn. The separate 0.27.6 application cache is populated on first launch.

[Upstream approval handling](https://github.com/etas-project/etas-interpreter/issues/130)

## SDK 0.27.5 and bounded input backpressure — 2026-11-29

The CLI, live TUI and demo select unmodified official Etas 0.27.5 / std 0.12.2.
The graph is pinned in `config/etas-0275-official.json`; installation and application
cache directories use `0275` and `0.27.5`. Conversation storage remains unchanged.

The 4096-slot workaround for core #74 is removed. Host backpressure preserves input
with the default 256 decoded-event slots. Live and demo work per frame is bounded to 256 events, fetching further events
after the frame. Live processes input directly with one next event, avoiding the
intermediate event array.

Ctrl+C remains Nomo's application quit key. It is distinct from an externally sent
SIGINT/SIGTERM; those request whole-process cooperative shutdown with 130/143 exit
status. See [current evidence](gui/backpressure-0275.json) and
[upstream acceptance](https://github.com/etas-project/etas-core/issues/74#issuecomment-7256803342).

# Historical SDK 0.27.3 and mouse input recovery — 2026-11-29

The CLI, live TUI and demo select official Etas 0.27.3 / std 0.12.2, pinned in
`config/etas-0273-official.json`. The unmodified SDK is installed separately at
`/home/nomo/.cargo/etas-0273-release/install`. Its 8-job, 8 CPU / 10 GiB build took
235.037 seconds without OOM. Application images and trust receipts now use the
`etas-0.27.3` cache directory; saved conversations retain their existing location.

The terminal adapter matches native Scroll variants directly and sizes its event
queue to the Host's 4096-byte read batch. Conversation layout is cached across
mouse clicks and picker navigation; content and width changes invalidate it.
[Mouse evidence](gui/mouse-0273.json) · [SDK identity](gui/sdk.json) ·
[upstream queue defect](https://github.com/etas-project/etas-core/issues/74).

# Historical SDK 0.27.1 and compiled application entries — 2026-11-29

The CLI, live TUI and demos select official CLI 0.27.1 / std 0.12.2.
`config/etas-0271-official.json` and its Cargo lock pin the unmodified official
CLI, frontend, interpreter and core graph. The SDK is installed separately at
`/home/nomo/.cargo/etas-0271-release/install`; 0.26.4 remains installed.
Building the CLI with eight Cargo jobs and 8 CPU / 10 GiB took 215.436 s,
with no OOM. Isolated application measurements use 8 CPU / 4 GiB; the actual
CLI/TUI launcher retains 4 CPU / 4 GiB.

`scripts/nomo-application` runs `etas compile /workspace --flow FLOW`, then
`etas exec` with the current runtime profile, arguments, roots and credentials.
The source/dependency/SDK fingerprint controls image reuse. The persistent
application cache holds images and local SDK trust receipts; runtime configuration
and conversation data remain separate. TUI and core still share one Host and one
execution trace. CLI resident-terminal transport continues to use the same entry.

With two saved messages, inside the same container, source-based 0.26.4 took
25.516 s to first frame and 26.517 s to ready. A matching 0.27.1 image took
1.207 s and 2.202 s. Actual `gui/run`, including Docker launch, took 1.515 s and
2.453 s. First application compilation still took 25.923 s. These are single
observations, not repeated benchmark averages. Runtime profiles confirm no
`frontend.check` during `exec`.

The actual CLI also opens and exits through `exec` (1.991 s to its prompt).
The frontend cache defaults off: preparing a second entry with the shared cache
failed with an internal handler-identity error, whereas the same source compiled
with cache off. Application-image reuse still works. This scoped observation is
reported in [frontend #109](https://github.com/etas-project/etas-frontend/issues/109).

The compiled live entry also passed two local synthetic model requests, one
native command approval, command-result feedback, input while awaiting the model
and terminal restoration. No real provider request or production state was used.
[Startup evidence](gui/startup-0271.json) · [0.27.1 SDK pin](config/etas-0271-official.json)
· [GUI verification](gui/verification.json).

# Historical SDK 0.26.4 and managed terminals — 2026-11-29

The GUI and application select the unmodified official CLI 0.26.4 / std 0.12.2.
`config/etas-0264-official.json` pins the complete official source graph;
`scripts/etas-0264-official-container.sh` installs the independent SDK at
`/home/nomo/.cargo/etas-0264-release/install`. Builds use eight Cargo jobs,
8 CPU / 10 GiB; application acceptance retains 4 CPU / 4 GiB / 256 PID.
The initial single-job build was interrupted to apply the user's parallelism
request; completed artifacts were reused. No compiler source patch is involved.

The ordinary application now includes the managed-terminal owner, user commands
and model tools. CLI 0.26.4 fixes checked model-action lookup across task program
boundaries ([interpreter #127](https://github.com/etas-project/etas-interpreter/issues/127)).
The former 0.26.2 candidate remains as historical evidence rather than a second
runtime implementation. Native start/write/resize/stop still ask for approval;
the sole collector archives output without prompting for each chunk. Existing
history and pipe-job storage identities are unchanged; terminal records are additive.
A fresh Host can read the archive but cannot reconnect or restart a saved PTY.

The GUI uses std's new alternate-screen-required default. Its demo profile uses
`probe = "vt"`, eliminating capability-query bytes and pairing alternate-screen
entry with restoration. The real conversation profile negotiates optional features
to preserve multiline paste. The upstream default timeout is now 200 ms, with
`Unconfirmed` for missing required replies before any full-screen painting.
The exact iTerm2 `ppp` rendering has not been reproduced locally; the demo sends
none of the suspected query sequences ([core #73](https://github.com/etas-project/etas-core/issues/73)).

[Current PTY acceptance](examples/native-project/managed-terminal-0264.json)
· [GUI acceptance](gui/verification.json)
· [SDK identity](gui/sdk.json).
These targeted checks do not establish the separate real-provider, representative
coding-task or token-budget release gates. Older results below retain their
original SDK/source scope; their unselected-candidate status is historical.

# Historical SDK 0.26.2 and managed terminals — 2026-11-29

The selected GUI and application now share official CLI 0.26.2 / std 0.12.1.
The locked graph and reproducible installation entry are in
`config/etas-0262-official.json` and `scripts/etas-0262-official-container.sh`.
The SDK is installed independently at `/home/nomo/.cargo/etas-0262-release/install`.

This adopts the TextBuilder UTF-8 fragment fix and the explicit native Clock grants.
The retained managed-terminal candidate corrects its pending command event name
to match completion; the operation-specific attempt label remains. Its manual
workflow passes, but model invocation inside the owner fails MissingCheckedFact
before HTTP. The baseline on the same SDK passes a local model request, so the
complete candidate remains unselected.
Native start/write/resize/stop still ask for approval. The sole background reader
is allowed to archive output without prompting between chunks. History and existing
pipe-job declarations retain their identities; new terminal records are additive.

The GUI requires alternate-screen negotiation before any full-screen painting.
Current Etas probes all modes and waits 30 ms; unknown replies can still prevent
startup. The iTerm2 `ppp` observation and this API limitation are tracked in
https://github.com/etas-project/etas-core/issues/73. Requiring the alternate screen
prevents silently clearing the caller's primary screen; it does not fix probing.

This follow-up does not claim the broader real-provider/representative-task release
gates have passed. Old evidence below retains its original source and SDK scope.

Validation: unchanged official PTY example and the full manual candidate pass;
GUI selection takes 52–57 ms through the actual launcher; the selected baseline
passes file read, command approval, saved-conversation selection, a multiline
local-model prompt and fresh-process history recovery. No external model request.
The default conversation path does not include the failing PTY owner.

[Manual PTY and model-composition receipt](examples/native-project/candidates/managed-terminal-0262.json)
· [Candidate source patch](examples/native-project/candidates/managed-terminal-0262.patch)
· [GUI/SDK receipt](gui/verification.json)
· [Remaining owner/model issue #127](https://github.com/etas-project/etas-interpreter/issues/127).

# Current SDK and managed-terminal slice, 2026-11-28

The normal selector now uses the complete unmodified official CLI 0.25.0 graph
at `20d9324`, with std 0.11.0. The SDK is installed at the independent prefix
`/home/nomo/.cargo/etas-0250-release/install`; the original 0.24.13 binary/SDK
remain unchanged and pass their original identity verification. Old resident
Hosts must be closed with `/quit` before using updated application code. Detach
retains their original program and SDK; no existing Host was terminated here.

ENG-PTY-001 passes: standard release build (one Cargo job, 4 CPU / 6 GiB,
19m46s), unchanged official managed_pty example on the installed SDK (26 paired
successful requests, 22 reads, resize to 120x40, observed code 7 and settled
cleanup), and all 112 Nomo sources (zero diagnostics in 38.369s). Native execution
and source checking retain 4 CPU / 4 GiB / 256 PID. Peak build usage was not
measured. No real provider request or source patch to the compiler is involved.

This qualifies the SDK and official consumer. Nomo's TerminalControl boundary,
live owner, model/user tools, continuous archive, long-task budget recheck and
release-candidate acceptance remain ENG-PTY-002 through ENG-DELIVERY-007.
Current Nomo process tools still use pipes. The SDK having PTY does not establish
fresh-Host reconnection or Nomo's own PTY workflow. Earlier sections below are
historical scoped evidence, including superseded module/file counts.

[Exact SDK slice evidence](examples/native-project/managed-pty-sdk-0250-20261128.json).

## Full consumer follow-up on the same SDK

The managed-terminal implementation is retained as **unselected source**. The
interface owner reports incomplete checked capture/latent-callable facts at the
public Task boundary. A concrete composition was also checked at the normal
4 GiB limit: it reached that memory limit and was killed (`oom=1`, `oom_kill=1`)
after 49.886s. No Nomo PTY runtime, approval, cancellation or retained-Host capture
is accepted. Its 14 product-file edits were preserved in an exact patch and
removed from the normal entry; current source remains the checked 112-module
baseline. The companion positive observer is unexecuted.

The **original full continuous-output consumer** was separately rechecked on
0.25.0. All 472 source hashes, four algorithm/data files and the original
2,555,904-byte/idle/cancellation/restore oracle match the retained earlier source.
It still reports missing `read` latent facts, a captured free-parameter binding
and an escaping ProcessCapture action. Check: 39.707s, peak 2,893,598,720 bytes,
no OOM. Its runtime oracle was not run because compilation failed.

The original native read/edit/check/Git/chat/restore scenario was run unchanged
through the normal entry. It again stops at cumulative Tokens(131072), after
two local synthetic responses reporting 100,020 tokens each. Both HTTP requests
advertise max_tokens=131072. Reading succeeds; editing/check/Git/resume are not
reached, and note.txt remains unchanged. All 115 native Host requests pair and
succeed; the enclosing run fails with settled local work and no cleanup errors.
This run's worker no longer exists. No real provider was called or failed effect
replayed. Installed CLI/interpreter source still couples the cumulative budget,
ContextTokens and provider output cap; in-loop compaction is not implemented.

Only ENG-PTY-001 is complete. ENG-PTY-002–005 and ENG-DELIVERY-006 remain open on
these precise results. ENG-DELIVERY-007's real coding workflow, representative
8/10 tasks and PTY lifecycle acceptance have not run on a usable PTY candidate;
this is not a release candidate or a distribution handoff.

[Concrete-owner source and check](examples/native-project/candidates/managed-terminal-concrete-owner-0250.md),
[unchanged original capture recheck](examples/native-project/candidates/native-output-capture-ioc-0250.json),
[original token-limit consumer](examples/native-project/limits-0250-20261128.json).

## Ordinary-entry follow-up, 2026-11-29

The exact concrete-owner candidate also fails the official ordinary `run`
compilation path, rather than the full-package `check` that reached 4 GiB. This
path finishes with a checked captured-binding error at `std.task.run` in 15.801s,
peak 1,152,737,280 bytes and no OOM. The application is not executed. A validated
prepared-entry cache therefore does not supply a way around the failed source
check. No memory increase or change to the candidate body was made. Its initial
Docker mountpoint correction occurred before Etas started; no effect was replayed.
[Exact ordinary-entry observation](examples/native-project/candidates/managed-terminal-entry-0250-20261129.md).

# Current development scripts, 2026-11-28

The scripts directory is reduced from 120 files to 21 top-level scripts plus one
shared lexer under lib. Ninety-nine superseded compiler wrappers, one-time
verification recipes and source-rewrite scripts are removed. Current launch,
container, compiler, native tooling, migration and used fixture helpers remain.
Only the test-shared SQL observer functions are extracted from the retired demo
verifier; they are not an executable application path. The normal test graph now
selects the same official 0.24.13 toolchain as production.

Container routing (3), graph selection (9), preparation guard (1), SLOC counter
(11), architecture and the two public help commands pass. A read-only installed
graph verification confirms the exact existing binary/lock/SDK. Current bootstrap
Python bytes and all 463 selected Etas modules remain unchanged; no compiler build
or model request is run. [Removal inventory and scope](examples/native-project/scripts-cleanup-20261128.json).

# Retired Python compatibility entry, 2026-11-28

The old bounded-session Python launch/recovery chain is removed, together with its
private registry/storage/policy helpers, old display adapter and model retry proxy.
The unused check-gate branch in the development Docker transport is removed too.
The engineering compiler verifier now execs the verified Etas CLI directly.
Retired-launcher-only probes and orphan Compose overlays are removed; native project,
history, migration and Etas contract tests remain. Earlier sections and receipts
below describe their original revisions and may name commands no longer shipped.

“Old sessions” here means obsolete application storage formats, directory indexes
and workspace bindings. It does not mean the current /history archive. Existing
saved files are untouched. The Etas history APIs, stored nominal identities and
project migration command are unchanged. Compatible native history continues to
restore through Etas; this retirement does not automatically translate every old
application format into the current conversation schema.

Post-removal acceptance restores all 22 events / 4,444 bytes exactly from the same
SQLite chunks, with zero model or Command actions. Compiler identity, the existing
SLOC counter assertions and one ordinary transport cleanup case pass. All 463
selected Etas source files are byte-identical to the accepted compile snapshot.
[Removal inventory and exact validation scope](examples/native-project/legacy-python-retirement-20261128.json).

# Default Etas entry and standard-library cleanup, 2026-11-28

`scripts/nomo` now starts the Etas application; `nomo-native` forwards to the same
launcher. The shipping Python project controller/model loop/tool catalogue/Git
adapter and their Etas action bridge are removed. Historical SQL/journal/process
producers required by migration probes are isolated under tests/fixtures/legacy_project;
legacy bounded-session compatibility/recovery launchers and the one-time read-only
SQLite source adapter remain. These legacy launchers still contain old orchestration;
the new default does not call them. Complete bounded-state migration is required
before deleting that remaining compatibility path.
The Docker client transport remains infrastructure Python. No automatic old-state
conversion is performed. NOMO_STATE_DIR selects a parent with a native subdirectory;
NOMO_NATIVE_STATE selects the exact native directory.

The entry switch is explicitly requested by the user. It does not close the full
thirteen-item goal or upstream #103/#106/#125, add PTY, prove fresh-Host live process
reconnection or finish bounded-session migration. Those limitations remain described
below; earlier statements that the default is Python describe prior revisions.

The standard-library sweep replaces manual UTF-8/control scanning with char properties
and iterator predicates, nested duplicate searches with unique/Map, hand-built array
copy/transforms with iterator/extend operations, and 4 KiB chunk assembly with TextBuilder.
All 463 selected modules pass ordinary cache-off checking with zero diagnostics.
Eight positive standard-library regressions pass, including pre-generated 1 MiB text.
The original native worker recovery probe passes through the new default entry;
the final working checkout also restores all 22 retained events (4,444 bytes)
exactly against SQLite chunks, with no model or command replay. Historical source
backup and the 11 existing SLOC counter assertions pass. [Exact scope and evidence](examples/native-project/stdlib-entry-cleanup-20261128.json).

No stored nominal data layout changes. The retired project-request-only filesystem
Region is removed together with its unused bridge and manifest; all remaining stored
identity shapes remain checked.

# Native Etas migration — in progress

The shipping `scripts/nomo` entry still uses the existing Python project controller. The opt-in `native_project` flow is the migration implementation, not a completed replacement.

## Transfer, project lifetime and capture gate, 2026-11-28

The current 468-module production source now passes the original actual transfer/project/terminal scenarios on official 0.24.13/std 0.9.0. Its source manifest is identical to the checked configuration slice below; no new product validation, alternative IO implementation or default selector is introduced.

Actual import is interrupted after durable progress, then the original source file is renamed. A new process resumes from the sealed source, completes all 300 original events, forks the requested prefix and restores the complete history in another process. The sealed raw input, event order/content and independent SHA-256 digest match. All three traces settle and pair their requests; resumed/restored invocations complete without model, command or filesystem-write actions.

Actual export is interrupted at native approval. Original target contents remain unchanged and no write dispatch occurs. A fresh Host retains the dispatching attempt; explicit inspection/resolution records closed_unknown without replay. A separately approved new export writes its exact preview once; importing it keeps the old attempt metadata historical. This covers the original pre-write approval window, not every post-write finalization window.

Project switching retains the actual Etas Host/PID for each folder and the same live job across return. Unicode input/output, EOF and saved output pass. The original startup-routing continuation also passes resident new/title/id selection, global chooser routing to another retained Host, isolated foreign-ID inspection and --open forwarding new/title/status. Across all project traces, eleven Command actions and five launch-control writes have sixteen native approval requests; no model action occurs. Same-Host retention does not establish fresh-Host live-job reconnection.

The complete continuous-capture candidate is mechanically rebased onto current typed startup, constructor composition and archived-job queries. The four capture algorithm/data modules and original oracle remain byte-for-byte identical: 2,555,904 bytes, the 20-second UI-idle interval, quit cancellation and fresh-Host 17-byte prefix. Its 472-module normal source check still fails before runtime in 39.987 s: missing latent read behavior, a captured free-parameter fact and a generic ProcessCapture.register escape, the family reported in frontend #103. The initial owned snapshot mountpoint omission is corrected before compiler execution. No collector runtime or selected-policy change is accepted, and interrupted consumer-result/cursor restoration remains separate.

These results accept the transfer/project/terminal criteria in DIP-12 on the current source. The full thirteen-item objective, continuous capture, other recorded capability gates and default native cutover remain open. [Production transfer/project evidence](examples/native-project/transfer-project-ports-02413-20261128.json); [complete unselected capture candidate and exact diagnostics](examples/native-project/candidates/native-output-capture-ioc-02413.json).

## Configuration ports and migrated cache acceptance, 2026-11-28

The configuration/instruction boundary now has current-graph functional acceptance on official 0.24.13/std 0.9.0. ConfigurationLoader consumes the existing source, codec, converter, cache and conversation-reader roles; bootstrap selects implementations. Settings/defaults and context calculations remain domain rules. Instruction policy retains root-to-leaf order and receives its filesystem operations through the application contract. No stored type, Region, configured check argv or inactive timeout behavior changes.

Three redundant digest conversions are removed: the standard Digest is already a bytes alias. Configuration/archive fingerprints return the standard SHA-256 directly, and the edit digest keeps its existing Result/hex protocol without the representation cast or impossible length branch. Configuration discovery uses iterator.any for the existing .nomo.toml scan. The exact 468-module package passes ordinary cache-off checking with zero diagnostics in 40.220 s, peak 3,111,456,768 bytes under normal 4 GiB/4 CPU/256 PID, no OOM. Architecture retains 3,508 imports and 48 identities; physical-v4 inclusive Core is 23,225 under the existing user waiver.

The existing controlled loader/cache scenario passes with real fixture SQLite and no filesystem, command or model action; a separate real rooted loader reads two synthetic guide files in the original order. The existing production configuration scenario passes five local synthetic model requests, exact TOML/jq input and configured discovery/check, summary, fresh-process cache reuse, edited configuration/defaults and all native approval audits. The original ordinary edit-entry scenario also passes exact preview, both confirmations, durable intent, actual write, successful check and worker cleanup; both preview hashes match independent SHA-256 computation.

A retained actual 0.13.5 configuration database has a populated cache. The production migration preserves all 49 rows across nine populated store paths and restores 17 complete events; the original database hash stays unchanged. A new 0.24.13 process then reuses the original digest/result-event link, with 50 paired successful requests and zero conversion commands, model or approval requests. Original cache and saved event/chunk values stay exact, as does the source TOML.

The existing controlled transfer consumer also passes application fork and sealed-source import resumption with real SQLite and the actual codec/hash. Its initial check stops before execution because the old fixture entry omits Error<BudgetExceeded>; adding that required declaration makes the same original assertions pass. This accepts controlled sequencing and the hash consumer, not actual archive filesystem operations or project switching.

The complete service-injection candidate is rechecked in isolation after the digest cleanup and still stops at the same outer-call diagnostic in frontend #106. The selected production composition remains unchanged.

These observations accept the configuration/instruction criteria in DIP-11 and this consumer of interpreter #121; they do not establish a compiler-only fix, accept every #121 reproduction, or complete the thirteen-item goal. Full native cutover and the other recorded capability gates remain open. [Exact source, runtime and old-cache evidence](examples/native-project/configuration-ports-02413-20261128.json).

## Official 0.24.13 and inference overload, 2026-11-28

The default toolchain selects official CLI e3ea414 (0.24.13), its exact official lock graph and matching std 0.9.0 SDK. All fifteen specifications match that same revision's Git blobs. Standard release compilation takes 17m26s with one Cargo job and a 6 GiB build allowance, peak 5,338,001,408 bytes, no OOM. The prior binary/SDK remain unchanged through independent-prefix acceptance and are retained under `etas-02412-release/accepted-before-02413` before global installation. The checked and global prefixes have the same binary and standard artifact; their actual per-prefix manifests are retained separately.

The selected 468-module source passes ordinary cache-off whole-package checking with zero diagnostics in 40.444 s under normal 4 GiB/4 CPU/256 PID, peak 2,946,363,392 bytes, no OOM. NativeCoding now uses `infer(data, system = Trusted(...))`; the existing tools and prior service composition stay selected. The launcher selectors, compatibility markers and existing probe defaults follow 0.24.13. Default graph identity and both launcher help commands pass.

The retained 0.24.9 history restores from a coherent SQL copy: all 36 complete events match exactly, 224 requests pair and succeed, and the original source/Events/Chunks remain unchanged. The original native batch/undo probe also passes: four local synthetic model requests, 1,932 paired successful requests, thirty commands/two replacements and thirty-two individually audited native approvals. Original text, binary bytes, directory and mode 0751 restore; pending clears and ledger.tools=2.

The complete MutationService candidate is **not selected**. Its public patch reconstructs the checked source exactly. A generic factory/capture form and a direct-construction/service-capture form each stop at the outer application call with `effect::IncompleteEffectFacts: captured callable dependency has no solution slot`. Both retain model-tool trace restrictions. No runtime was attempted for either candidate, and no compiler root cause is established by those full-consumer observations. [Candidate and exact diagnostic evidence](examples/native-project/candidates/mutation-service-injection-02413.json). Reported upstream as [frontend #106](https://github.com/etas-project/etas-frontend/issues/106); this report does not establish a compiler root cause.

Formal migration and the six-request shipping-model scenario retain their recorded 0.24.12 acceptance scope below; they were not repeated here. The full thirteen-item goal remains active, including complete service integration, independent token controls, full native coding/Git/restart acceptance, capture/Task/Clock/process capabilities, bounded-session migration, in-loop compaction and default native cutover. [Exact 0.24.13 compiler, SDK and scoped acceptance receipt](examples/native-project/compiler-02413-20261128.json).

## Official 0.24.12 and formal migrations, 2026-11-27

The default toolchain now selects official CLI e9a8417 (0.24.12), its exact official Core/Frontend/Interpreter graph and matching std 0.9.0 SDK. All fifteen specification files are saved from that same immutable CLI revision and match their Git blobs. Standard release compilation takes 20m01s with one Cargo job, a 6 GiB build-only allowance, 5,092,462,592-byte peak and no OOM. The user reported this newer release during the prior 0.24.11 build; only that owned build was stopped (143), with completed cache preserved and no SDK/runtime acceptance claimed for it. Existing 0.24.9 binary/SDK/receipt stayed unchanged through independent-prefix checks and are preserved under accepted-before-02412 before global installation.

The selected 468-module package passes normal cache-off checking in 40.191 s, zero diagnostics, peak 2,961,764,352 bytes under normal 4 GiB/4 CPU/256 PID. Architecture resolves 3,508 imports and preserves all 48 identities. Inclusive physical-v4 Core is 23,234 under the existing temporary user waiver. Final launcher updates retain the exact checked Etas source manifest. Default graph/binary/SDK identity passes. The checked prefix and global installation use the same release binary SHA and standard artifact; each retains its own actual manifest/ABI receipt.

A coherent copy of actual 0.24.9 history restores all 36 complete selected events exactly, with 224 paired successful requests and unchanged original Events/Chunks/source hash. The unchanged one-file injected-tool example from frontend #105 now checks with zero diagnostics. This removes its compile gate; it does not accept runtime injection or the still-unselected complete MutationService candidate.

The formal project JSON entry now passes on the same retained source used for the controlled typed reference: 25 source rows, all 66 resulting business rows identical, 146 paired successful migration requests and 80 for fresh history. Original source SQL remains unchanged. Before this acceptance, an owned archive-job wire defect is corrected: nullable/string JSON cannot directly supply an Etas Option through neutral Message.cast. The existing native WireExitCode/exit_code projection moves into the shared packet adapter and is reused by both formats; stored Option<i32> and all nominal identities remain unchanged. Standard std.json.parse/Message.cast stay selected, with no fallback parser or forced type anchor.

The other formal migration also passes: the actual retained 0.13.5 native image has 197 exact key/value comparisons across ten populated store paths, its referenced filesystem snapshots remain exact, and 91 complete events restore in fresh status/history. All 199 migration and 564 restore requests pair/succeed, with zero model/command actions and unchanged original source. Unpopulated store kinds retain source-check-only scope; this does not migrate older bounded sessions.

The original model batch/undo case now passes through its actual outer Handler: four synthetic-local model requests, 1,932 paired successful Host requests, thirty commands/two replacements and thirty-two individually audited native approvals. Text/binary bytes, directory restoration and mode 0751 pass; pending clears and ledger.tools=2. The original shipping Python project case also passes its six local requests, file creation/check, complete history, model compaction and process reopen. These accept the recorded #121/#123 consumer scopes without rewriting their historical failures.

The full thirteen-item goal remains active. Independent cumulative/context/provider-output controls (#125), full native read/edit/check/Git/new-process acceptance, complete service-injection integration, capture/Task/Clock/canonical-approval/process capabilities, bounded saved sessions, in-loop compaction and default native cutover remain required. Other consumers retain their own recorded graph/source scope. No real provider or additional adverse matrix ran. [Exact current compiler, SDK, source and runtime receipt](examples/native-project/compiler-02412-20261127.json). Older dated sections retain the scope of their original snapshots.

## Workspace-owned old job archives, 2026-11-27

Project packet v3 now carries original workspace-owned job metadata and retained raw merged PTY output. Application-owned query ports expose a separate read-only archive; the existing NativeJobs adapter implements them, and bootstrap keeps selecting that same implementation. The new `nomo-native-project-jobs-v1` region leaves prior live Job/JobEvent declarations and Region identities unchanged. No conversation, native handle, process liveness or completion is inferred from a PID or historical phase. Source status JSON and all original files remain retained. Output is stored in 262144-byte parts, following the shipping poll size, and paged through `next_part`.

Native `/jobs` shows these historical records under `[OLD JOB]`; `/archived-output JOB [PART]` returns exact raw bytes under `[OLD OUT]`. Conversation context includes the project's archived metadata. `archived_jobs` and `archived_job_output` are registered and source-checked model tools; their model-driven runtime is not separately accepted here.

The selected 468-module snapshot passes whole-package cache-off checking with zero diagnostics in 41.787 s, peak 2,974,461,952 bytes under normal 4 GiB/4 CPU/256 PID, no OOM. Architecture resolves 3,504 imports and preserves 48 identities. Physical-v4 inclusive Core is 23,238 under the existing temporary waiver. An initial owned assignment-arm syntax error is corrected before that successful check.

The existing migration scenario adds one real completed shipping PTY job emitting NUL and non-UTF-8 bytes. Three actual conversations, two real editor journals and that job (25 source rows) pass controlled typed-source/real-native-storage conversion with 145 paired successful requests. Fresh status/history uses 90 requests; native archive listing/reading uses 56, zero commands/models/approvals, and preserves all five raw bytes. The first driver stops at an owned observer error expecting Option.None as JSON null; its actual named enum is then checked offline against the same completed output. Only the unexecuted suffix continues: fresh native undo (9 commands/approvals, 469 requests) and idle rollback (2 commands/approvals, 216 requests). This is qualified functional completion after observer correction, not an unchanged first-driver pass. Original SQL, journals and job files remain unchanged.

Formal v3 JSON entry remains unaccepted under [#121](https://github.com/etas-project/etas-interpreter/issues/121); the known parser gate is not redundantly rerun for the added archive. A separate earlier 0.24.9 candidate moved standard parsing into a non-generic reader but still failed on the same 24-row source before any business Memory write. That candidate was withdrawn, with [exact evidence](examples/native-project/candidates/migration-json-boundary-0249.json) retained; no substitute parser is selected. Bounded legacy sessions, upstream injection/model-handler/token gates and full thirteen-item/default cutover remain open. [Exact current source, checks and scoped acceptance](examples/native-project/workspace-job-migration-ioc-20261127.json).

## Official 0.24.9 and interrupted-journal recovery, 2026-11-27

The default selects official CLI db66f2d (0.24.9), interpreter 0b79a7a, exact lock graph and matching SDK. Cache-assisted standard release build takes 7m27s, one Cargo job, 6 GiB build-only allowance, 2,933,182,464-byte peak and no OOM. Prior 0.24.7 CLI/SDK/receipt stay unchanged through independent-prefix checks and are preserved before final installation. Binary SHA and standard artifact match the tested prefix; the ordinary default identity check passes.

All 467 product sources pass the ordinary cache-off check with zero diagnostics in 40.053 s, under 4 GiB/4 CPU/256 PID; peak 2,949,349,376 bytes. Final wrappers and fixture corrections do not change the checked Etas source manifest. Architecture retains 3,478 imports and 48 identities; inclusive physical-v4 Core remains 23,107 under the existing temporary waiver. A coherent copy of actual 0.24.7 state restores all 36 complete selected events exactly with 224 paired successful requests; original Events/Chunks and source database hash stay unchanged.

The original production Harness preparation now completes its six scripted model calls, one actual read, full-context/ledger/proposal assertions and all fourteen paired successful Host requests. The first exposed fixture faults are retained: disabled networking, missing output-tool mode, a historical string-final response incorrectly sent as a typed object/prose, and an obsolete newline expectation. Final runtime succeeds; the driver then stops only at its obsolete Agentic.infer trace label. This last observer correction is verified offline against that same completed trace as six Agentic.step requests, without another model call or read. No product response contract or business assertion is relaxed. The original shipping Python project scenario also passes six local model requests, real file creation/check, full saved history, model compaction and process reopen. These accept the two consumers reported under #124, not all interpreter behavior.

The existing edit migration consumer now has two real old-editor records: a completed apply and a process terminated after its actual write, retaining applying. Controlled typed input passes the production migration application/real storage for three conversations and 24 source rows (143 paired requests), followed by fresh status/history (90). Fresh native undo passes nine commands/approvals and 469 paired requests. Fresh explicit idle rollback of the interrupted import passes two commands/approvals and 216 paired requests; the new owner points to its actual native request, pending clears, file bytes/mode 0751 restore, and original SQL/journals remain exact. This closes that interrupted-import recovery branch's runtime gap without inventing an old native pending request or step outcome.

The formal v2 JSON migration still fails at std.json.parse after one Fs.read, before business Memory; zero target business rows, source unchanged, incomplete target retained ([#121](https://github.com/etas-project/etas-interpreter/issues/121)). The original native model batch/undo also still fails on second-turn ChangeOperations.undo escaping its outer Handler ([#123](https://github.com/etas-project/etas-interpreter/issues/123)): three synthetic model requests, 1,209 paired successful Host requests, fifteen commands/two replacements with seventeen native approvals. A separate explicit terminal undo restores that same retained journal with fifteen new approvals, zero model calls and 709 paired requests; the unresolved model attempt remains dispatching. The failed model test is not accepted or replayed.

[Exact compiler, SDK, corrections and every scoped outcome](examples/native-project/compiler-0249-20261127.json). Generic JSON migration, model tool handler propagation, independent token dimensions, injected existential tools, capture/Task, Clock/canonical approval, workspace-job/bounded-state migration and the full thirteen-item native cutover remain open. No real provider or new adverse matrix runs.

## Owned project edit journals, 2026-11-27

Project packet v2 now carries owned old-editor journals alongside conversation history. The source adapter materializes their embedded before/after snapshots only in the fresh destination. Application policy writes the existing native Journal/Step/SavedPath contracts and archives each complete original journal in its actual source conversation. Archive positions preserve provenance and source latest-edit ordering; no former native attempt, pending request or approval is fabricated. Journals without a matching source session/workspace remain backed up and explicitly listed as unowned. Jobs remain workspace-owned and unimported.

The existing positive migration consumer now includes a real BatchEditor apply. Three shipping conversations and 23 source rows pass the production migration application and real SQLite storage through a controlled typed source: 136 paired successful requests, then 90 for fresh ordinary status/history. A new ordinary native process explicitly undoes the imported journal with nine commands and nine native approvals; all 469 requests pair and succeed, and authority auditing passes. File bytes, file mode 0751 and removal of the created subtree match the original state. Original SQL and journal bytes remain unchanged. This qualifies the application/storage/fresh-undo path, not JSON decoding.

The formal JSON entry is then run once against that same quiescent source image into another fresh target. On official 0.24.7 it still fails at std.json.parse with MissingCheckedFact/UnmaterializedType after one Fs.read, before business Memory or project operations. The target has zero business rows, remains incomplete, and is not retried; source database hashes match. This is recorded under [interpreter #121](https://github.com/etas-project/etas-interpreter/issues/121). The migration command is therefore still not end-to-end accepted.

Old applying journals map to interrupted records without inventing per-step outcomes. Explicit recovery while idle can establish a new native rollback request; unfinished journals block another apply/undo. These interrupted-import branches have source checking only; no extra adverse case was added. Directory modes, timestamps, links and per-step dispatch were absent from the old format and cannot be recovered from it.

Final source checking passes 467 modules with zero diagnostics in 42.283 s; architecture resolves 3,478 imports and preserves 48 identities. Physical-v4 inclusive Core is 23,107 SLOC under the existing temporary waiver. [Exact source, checks, original producer, successful undo and failed production entry](examples/native-project/project-edit-migration-ioc-20261127.json). Interrupted-import runtime acceptance, job conversion, bounded saved sessions and complete DIP-13/default native cutover remain open.


## Official 0.24.7 continuation, 2026-11-27

The default toolchain now selects the exact official CLI f677c32 graph and matching installed SDK (compiler 0.21.6, body 99, metadata 78). Standard release build takes 18m02s, one Cargo job, a 6 GiB build-only limit, 5,228,351,488-byte peak and no OOM. New CLI/SDK are first checked in an independent prefix while the complete 0.24.6 installation remains verified and unchanged; that prior installation is then preserved under accepted-before-0247. Final global installation has the same binary SHA and standard artifact hash as the tested prefix. The initial SDK observer read the build target instead of prefix/bin and raised OSError; corrected observation reads the already installed prefix binary.

All unchanged 467 product sources pass ordinary cache-off checking with zero diagnostics in 42.121 s under 4 GiB/4 CPU/256 PID, peak 2,960,183,296 bytes. One ordinary --history invocation restores all ten complete events from a coherent copy of the same state last opened by 0.24.6 (originally produced under 0.24.5): 68 paired successful requests, one normal metadata write, no model/command/project operation. All original Events/Chunks remain exact and the original database hash is unchanged; no schema reset or manual row rewrite is used.

The original production HistoryStages entry on the identical 94-source fixture still fails before any HTTP or Host action at Delegation.task with MissingCheckedFact, in 4.322 s. Its six-response/one-read assertions remain unexecuted. [0.24.7 follow-up to interpreter #124](https://github.com/etas-project/etas-interpreter/issues/124#issuecomment-7217986371). JSON migration, model-handler, injected-role/Task, Clock/canonical-approval and other prior gates retain their separately recorded scope; this upgrade does not reaccept them. Full thirteen-item acceptance and default native cutover remain open. [Exact compiler, SDK and scope receipt](examples/native-project/compiler-0247-20261127.json).

The original shipping project scenario also fails before its first HTTP request, at `action.tool`: MissingCheckedFact expects eight Action fields but receives `parts`. No project files are created; batch/check/summary/reopen assertions remain unexecuted. This additional consumer is [reported on #124](https://github.com/etas-project/etas-interpreter/issues/124#issuecomment-7218497699), without assuming a shared cause. The shipping Python entry is therefore not runtime accepted on 0.24.7.

The original full native read/edit/check/Git/chat/fresh-process scenario fails after two local synthetic responses at its cumulative token limit: two reported usages of 100020 exceed Tokens(131072). The first read executes; the edit does not, and the file remains unchanged. All 113 Host requests pair and settle successfully; the enclosing run fails and settles. The old Nomo comment had reversed Tokens and ContextTokens semantics; that comment is corrected, with executable tokens unchanged after the frozen source check. The remaining coupling of cumulative allowance, context bound and provider output cap is [reported as #125](https://github.com/etas-project/etas-interpreter/issues/125). No usage assertion is weakened, no large provider output request is selected, and neither failed scenario is replayed. The complete native scenario remains unaccepted.

## Official 0.24.6 and snapshot recovery, 2026-11-27

The preceding 0.24.6 acceptance uses the exact official graph at `9ed6827` and its matching installed SDK. Standard release build takes 19m01s with one Cargo job, a 6 GiB build-only limit, 5,388,455,936-byte peak and no OOM. Previous CLI/SDK bytes stay unchanged during build and are preserved before installation. The ordinary 4 GiB source check passes 467 modules with zero diagnostics in 66.17s; architecture retains 48 identities across 3,472 imports.

The file adapter now supplies the mutation backup namespace instead of application policy embedding `/native-state/edits`. The existing application/native-journal case passes its original apply/undo/retained-write/explicit rollback assertions with an injected `/fixture-snapshots` location, 210 paired successful requests and zero real file/command/model actions. The migration also copies the filesystem objects that native edit rows reference. The existing actual 197-row native batch/undo source has nine such references across twelve filesystem nodes; bytes, types, modes, link groups and nanosecond mtimes are preserved. The initial tar-only copy lost precision in eight timestamps; that result is retained, and copystat corrects the same normal source. The new actual migration's copied objects also match the source, but its standard JSON parse still fails after one Fs.read, before business Memory access; zero business rows remain in the incomplete target.

The original complete model batch/undo consumer on this exact source is **failed**: first-turn apply succeeds, then second-turn `ChangeOperations.undo` escapes its outer handler. Three localhost synthetic model calls and all 1,207 Host requests settle; fifteen commands/two file replacements have valid native approval evidence. A separate explicit terminal undo on that same journal restores text/binary/directories/mode 0751 with fifteen fresh approvals, zero model requests and 719 settled paired requests. Forward edits are not repeated. This does not make the model test pass or settle its unresolved second coding attempt. The observed model-context issue is not yet established as a version regression. [Upstream interpreter #123](https://github.com/etas-project/etas-interpreter/issues/123), with the [exact integration report](examples/repros/model-tool-handlers-0246/UPSTREAM_ISSUE.md).

An actual prior 0.24.5 native-state copy opens on the ordinary 0.24.6 entry and restores exact session metadata and all ten complete selected events, with 78 paired successful requests and no model/command action. The original observer incorrectly expected combined status/history flags to print both; status correctly took precedence. Only the missing history inspection was then continued on the same copy. Original data stays unchanged; no manual row/schema rewrite is performed.

[Exact toolchain and runtime scopes](examples/native-project/compiler-0246-20261127.json); [snapshot source, correction and recovery evidence](examples/native-project/snapshot-recovery-ioc-20261127.json). The default remains the shipping Python controller. Standard JSON, the model tool's outer-handler path, remaining saved-state/process capabilities and full thirteen-item cutover acceptance stay open. Physical-v4 inclusive Core is 22,964 SLOC under the existing explicit temporary user exception.

## Project database migration boundary, 2026-11-27

The migration command now has an explicit shipping-history source: `scripts/nomo-migrate-native --from project OLD_PROJECT_SQLITE NEW_DIRECTORY`. The implementation is prepared, but the production packet path is **not end-to-end accepted**. Python only makes a read-only coherent SQLite backup, preserves the registry and complete original exports, and transports exact decimal integer IDs. The Etas application owns historical conversion, catalogue selection and summary fences through ProjectStateSource/HistoricalEvents and existing native storage/publication ports. Historical text reuses the original chunked append; no duplicate chunk codec or tool execution is introduced.

Original conversation IDs stay intact. Source event IDs map to local native positions; every original ID, timestamp, parent, kind, data value and measured usage record stays in the complete source archive and backup. Native allowance accounting begins at zero for subsequent native execution. Compaction records and duplicate answer actions remain saved while matching the shipping context projection. Separate Python tool journals/processes and bounded legacy sessions are not migrated by this database operation.

The exact 467-module source check passes with zero diagnostics in 59.13 seconds; architecture preserves 48 identities across 3,472 imports. One real shipping-history fixture, generated through its existing create/append/compact/fork APIs, contains three conversations and twenty original records. The read-only source adapter matches the complete original exports. A controlled typed source then exercises the actual migration application, NativeStateWriter and historical append. Original archives, session IDs, summary boundaries, fork metadata and selection compare correctly. Ordinary fresh native status/history also pass: three completed/settled traces, 194 paired successful Host requests, no model or command actions. A subsequent observer on this same retained result confirms that all three context projections, nine messages, match the shipping history API; no producer/action is repeated.

The one actual production-packet invocation on that same source exits at standard `std.json.parse` with the existing MissingCheckedFact/UnmaterializedType family ([interpreter #121](https://github.com/etas-project/etas-interpreter/issues/121)). It performs one Fs.read, zero business Memory requests/writes, leaves zero business rows and retains an incomplete destination. The original hash is unchanged. The controlled source does not substitute for, or qualify, that failed JSON codec. [Exact implementation, source, observations and remaining scope](examples/native-project/project-state-migration-ioc-20261127.json).

The physical-v4 inventory includes the one-time SQLite adapter: 18,154 source + 4,772 runtime = 22,926 inclusive Core SLOC. The user's existing temporary code-limit exception applies. The default entry and full thirteen-item goal remain unchanged and incomplete.

## Official 0.24.5 toolchain, 2026-11-27

The checkout selects the unmodified official CLI 0.24.5 at `20a757e`, its exact locked dependency graph and the matching newly installed SDK. The standard release build takes 19m57s using one Cargo job and the separate 6 GiB build profile, with no OOM. Prior CLI/SDK hashes remain unchanged throughout the build; their exact bytes are preserved before installation, after all retained older Hosts have completed. Normal checks and application runtime keep the 4 GiB/4 CPU/256 PID profile.

The exact 463-module source snapshot passes the normal O2/cache-off check with zero diagnostics in 61.15 seconds. Architecture resolves 3,442 imports and preserves all 48 identities. The existing positive configuration consumer still exits at standard `std.json.parse` with MissingCheckedFact/UnmaterializedType; its physical-guidance continuation does not run. This is reported on [interpreter #121](https://github.com/etas-project/etas-interpreter/issues/121#issuecomment-7214683282). The migration is not redundantly rerun against the same observed standard JSON gate. No new all-row/fresh-history migration acceptance is claimed. Existing graph markers remain recognized; historical runtime receipts retain their own graph scope. [Compiler, SDK, build, source and configuration evidence](examples/native-project/compiler-0245-20261127.json).

## Complete-line prompt and startup acceptance on 0.24.5

The terminal writes its prompt as a complete line so the retained Docker log transport can replay it while idle. A fresh project now detaches before its first command and reconnects on the same Host/PID without a wakeup byte. The original full A→B→A/live-job Unicode/EOF/history/chooser case and the typed exact/all/foreign/open startup extension pass in one complete driver on the exact 463-module 0.24.5 snapshot. All eleven traces complete and settle, with 1,090 paired successful Host requests, eleven command actions, five control writes, strict native authority auditing and zero model requests. No retained-source continuation or extra adverse case is used. [Exact source, cases and traces](examples/native-project/startup-routing-0245-20261127.json).

This accepts the changed project/terminal paths. Configuration/JSON, historical migration, capture/activity and full native default cutover remain separate open work.

## Typed startup and retained selection, 2026-11-27

Project handoff now carries an application-owned resolved workspace/argv record. Startup keeps new/title/status/check/once fields across a mounted-project change; exact foreign IDs can be inspected through saved data and the all-session chooser shows project roots. A separate native Attach entry records existing-Host session selection under its endpoint lock; that Host adopts it at the next command boundary. No startup command, wakeup byte or consent is produced by the transport. One-shot work uses a separate invocation. Existing Hosts keep their original check override; replacement is explicitly unsupported. Older folder-only Hosts retain bare reconnect and are not silently replaced.

The exact 0.24.4 source check passes 463 modules with zero diagnostics in 67.39 seconds, 3,442 imports and 48 preserved identities. Original A→B→A/live-job Unicode/EOF assertions pass. Startup extension finishes on the same retained Hosts after a wrong WORKER log tag and missing offline control delivery are corrected; both initial failures remain retained. Explicit empty/status fixture input is recorded to observe the old unterminated idle prompt, whose complete-line fix is qualified separately on 0.24.5. The approved offline source handoff is consumed once and only the target is continued. All eleven traces complete/settle, 1,108 Host requests pair, eleven commands/five control writes pass native authority auditing and zero model requests occur. This is a qualified functional completion, not a clean first-driver pass or a claim of new-compiler acceptance. [Exact source, failures, continuations and remaining scope](examples/native-project/startup-routing-ioc-20261127.json).

## Canonical journal and cache contracts, 2026-11-27

Journal/SavedPath/Step and CacheReference now expose the preserved passive stored declarations instead of introducing same-field nominal copies. Native storage directly implements the existing application-owned roles. Six journal/path/step conversion functions and two cache record reconstructions are removed; actual stored declarations and Region IDs are unchanged. Full normal checking passes all 463 modules with zero diagnostics in 58.47 seconds; architecture preserves 48 identities across 3,431 imports. The initial public-import placement error is corrected and retained as an owned source failure.

The existing mutation consumer selects the actual NativeChangeJournals adapter and real SQLite history while retaining controlled file/command effects. All original durable-before-write, apply/undo, partial-write and explicitly requested rollback assertions pass, with 210 paired successful Host requests and completed/settled work. The actual native journal region retains `undone` and `rolled_back`; no project file/command/model action occurs. This qualifies that journal/application boundary, not on-disk filesystem rollback or native approvals. Cache simplification has source acceptance only; configuration JSON remains #121 and is not redundantly rerun. [Exact source, scope and results](examples/native-project/canonical-contracts-ioc-20261127.json).

## Explicit native-state migration, 2026-11-27

The one-time `scripts/nomo-migrate-native OLD_CONVERSATIONS_SQLITE NEW_DIRECTORY` implementation is prepared but **not runtime accepted** on the selected compiler. The old SQLite adapter creates a read-only coherent backup and preserves all original receipt/schema data there. It emits exact decimal integer strings and byte arrays into a migration packet. Application-owned NativeStateSource/NativeStateDestination contracts sequence typed records; the destination uses official SDK Store.insert for all fourteen native store paths and original nominal identities. A new directory is required; the live state selector is never changed. Failed state remains explicitly incomplete. Old CAS generations/receipts remain in the backup and are not fabricated as current capabilities. Saved process handles/phases remain historical facts.

The complete 463-module source check passes with zero diagnostics in 59.04 seconds under the normal 4 GiB profile. Architecture resolves 3,432 imports and preserves all 48 identities. The migration consumes an actual retained 0.13.5 image containing 49 rows across nine populated store paths, but fails standard std.json.parse with the unmaterialized applied-type diagnostic in [interpreter #121](https://github.com/etas-project/etas-interpreter/issues/121). Its only Host request is Fs.read, the trace settles, zero business Memory writes/model/command actions occur, and the source database hash remains unchanged. All-row comparison and fresh-process status/history are retained in the positive driver and do not execute after this failure. The initial launcher permission failure is also retained; the launcher now reuses established UID/group/cache settings. This is not a passed migration or default cutover.

The adapter is counted as a required one-time runtime path, rather than hidden in engineering scripts. The line-limit waiver remains explicit. Shipping Python project.sqlite3 and older workspace-bound session migration remain separate owned work. No fallback parser, private binary-encoding replacement or additional adverse matrix is introduced. [Exact source, retained failures and acceptance scope](examples/native-project/native-state-migration-20261127.json).

## Direct construction and Handler scopes, 2026-11-27

Bootstrap now constructs the terminal/conversation controllers directly with their selected dependencies; two application factory wrappers that only returned those constructors are deleted. Seven Handler factories are named in their original outer-to-inner order, then installed with the same explicit nested scope order. There is no new container, interface or dependency wrapper. The complete 457-module normal check passes with zero diagnostics in 71.06 seconds; architecture resolves 3,388 imports and preserves all 48 identities. The original six-command root-composition case passes actual SQLite project/edit/copy/job/status dispatch and settles its trace with zero model requests. [Exact scope and retained checks](examples/native-project/constructor-ioc-20261127.json).

An initial empty-constructor/provider form and documented `~>` composition are rejected. Direct constructor fields resolve the construction diagnostics. The unparenthesized `with` chain then independently yields six Handler-type errors, despite documented left associativity; explicit grouping passes. That exact separate observation is reported in [frontend #104](https://github.com/etas-project/etas-frontend/issues/104). Both failed packages remain retained. No standalone reproduction or accepted `~>` behavior is claimed, and the selected source keeps explicit grouping. Old-data migration, configuration JSON, full process/capture/startup acceptance and default cutover retain their separate open scope.

## Official 0.24.4 and old-state migration, 2026-11-27

CLI b1e9c5f and its exact official core/frontend/interpreter revisions are built with the standard release profile; the previous 0.24.3 CLI/SDK are preserved. Installed SDK compiler 0.21.4/body 99/metadata 78 is paired with the new binary. Full normal O2/cache-off checking passes all 457 modules with zero diagnostics in 56.45 seconds under the regular 4 GiB/4 CPU/256 PID profile. The original controlled summary/coding/SQLite consumer also passes unchanged expectations: 107 paired successful Host requests, completed/settled trace, no model/command request. Its Host-event interval is 72.89 seconds versus the prior scenario's 368.03 seconds; the current/older transitive packages have 39/35 files, so this is an observed scenario comparison rather than an isolated compiler benchmark.

An actual pre-refactor 0.13.5 fixture retains its original database SHA-256 and 17 complete history events. Running its copied state on 0.24.4 fails at the first recent-project read with `StorageError.schema_mismatch`: the stored codec/schema binding differs. The original file hash remains unchanged, and no Command/model/approval action is performed. This does not establish whether later conversation reads would succeed: startup stops first. Retaining stored nominal declarations alone does not qualify wire-codec compatibility. An explicit migration is still required; no persisted binding is cleared and an empty current store is not presented as restored data. [Exact toolchain, consumer and old-state result](examples/native-project/compiler-0244-20261127.json).

The unchanged positive configuration/cache consumer also fails on 0.24.4 at standard `std.json.parse`, with `MissingCheckedFact` and an unmaterialized applied type. Its physical-guidance continuation does not run. This is a follow-up to [interpreter #121](https://github.com/etas-project/etas-interpreter/issues/121), separate from the old codec binding and with no parser replacement or extra negative case.

## Edit confirmation boundary, 2026-11-27

The legacy Work controller now receives file operations and confirmation through separate application-owned roles. Filesystem adapters no longer import the terminal coordinator. Preview construction and its presenter/consent interfaces belong to application/edit; pure diff rendering belongs to domain/mutations. Existing native and application confirmation gates and the original intent-before-file / completion-after-file order are preserved. The CLI still selects the concrete legacy implementations.

The exact 440-module snapshot passes the complete official 0.24.3 O2/cache-off check with zero diagnostics in 62.70 seconds, peak 3,222,048,768 bytes and no OOM. Architecture checks 3,285 imports and all 48 compatibility identities. The existing preview fixture's import/discovery paths are updated and its project preparation succeeds; its runtime is not claimed rerun. Exact scope: [edit confirmation receipt](examples/native-project/edit-confirmation-ioc-20261127.json).

The remaining legacy edit execution sequence now also lives in application/edit/execute, using the existing file, confirmation, journal and output roles. The terminal coordinator only assembles these dependencies. Its exact 441-module final package passes the complete check with zero diagnostics in 64.43 seconds, peak 3,223,678,976 bytes and no OOM; architecture preserves all 48 identities across 3,295 imports. This is source acceptance; the legacy real-write/CAS consumer has not been rerun on that final snapshot.

## Session activity candidate and Clock readiness, 2026-11-27

A separate unselected candidate implements real creation/update metadata, recency ordering, and `--latest` independently from the selected-session binding. New metadata uses a separate Memory region, preserving original nominal records; old unknown timestamps remain unknown. Product and positive actual-clock/SQLite fixture checks pass, but the runtime cannot execute its wall-clock dependency: a standalone standard Clock.now program is rejected before execution with `MissingHostHandler: missing Phase 1 host service for Time` on the installed official 0.24.3 graph. Report: [CLI #91](https://github.com/etas-project/etas/issues/91). The selected product has no new clock dependency, and no synthetic timestamp or alternative clock bridge is installed.

The complete candidate and exact checks are retained in `examples/native-project/candidates/session-activity-0243.{patch,json}`; its full original startup/import/check/resident acceptance is still required. Configuration JSON #121 and generic Task/capture #103 remain separate gates.


## Terminal application ownership, 2026-11-27

The actual terminal workflow moves out of the CLI into application/conversation/terminal. It accepts domain startup/command requests and an injected TerminalInput, and emits typed TerminalEvent outcomes through an application output Handler. The CLI retains parsing and all existing textual/JSON rendering. Git/check policy is shared application code used by both terminal and model entry adapters. The complete official 0.24.3 O2/cache-off check passes 457 modules with zero diagnostics in 58.97 seconds, 3,181,809,664-byte peak and no OOM; architecture passes 3,389 imports and all 48 preserved identity leaves. The first check's owned enum/type-name collision is corrected and its failed snapshot remains retained.

The original resident-worker requirements now finish on the same retained Host through the explicitly recorded interruptions. Initial second-client launch failed on macOS Bash 3.2's empty-array/nounset behavior before attachment; the one-line expansion is fixed. An ignored forensic continuation then omitted an existing job variable and stopped before sending input; it is corrected at that checkpoint. Neither failure is relabelled as a clean first driver pass, and no already-completed native action is repeated. Only the launcher helper changes in the exported folder; checked Etas source stays byte-identical. The existing synthetic waiting child waits for explicit stop instead of expiring at 300 seconds under interpreter #120.

The remainder passes the original assertions: same container-init/Etas PIDs across pending-approval detach/reattach, exact Unicode input/echo, EOF, explicit stop, retained output and new-Host saved-output recovery. There are 16 actual native command actions and 16 individually audited approvals; 912 paired successful Host requests in the original Host and 178 in the fresh Host. Both traces complete with settled work; restore issues zero Command actions and zero approvals, and no model request occurs. This is functional completion after retained launcher/observer interruptions, not an isolated performance benchmark or proof of PTY, continuous capture, destroyed-Host live-child reattachment, full startup parity or default cutover. [Terminal receipt](examples/native-project/terminal-ioc-20261127.json).

The unselected continuous-capture candidate is mechanically rebased around this new terminal assembly; its four capture implementation files and complete original runtime oracle remain byte-identical. Capture and canonical-approval candidates pass current apply preflight only. Their earlier normal-check/runtime failures and upstream gates remain unchanged; they are not rerun or installed by this refactor.

## Legacy persistence ownership, 2026-11-27

Edit-journal availability, intent, completion and inspection now run in application/sessions/edit_operations over CasRows. History-work format/budget rules belong to the domain; admission, prior-history binding, claim, completion and inspection run in an application service over CasRows and PriorChatReader. Native adapters retain their original Memory stores. Five existing WorkPersistence implementations move out of four CLI roots into adapters/storage/work_persistence; no wrapper type is added.

The exact 445-module package passes the complete official 0.24.3 O2/cache-off check with zero diagnostics in 59.33 seconds, peak 3,228,413,952 bytes and no OOM. Architecture passes 3,313 imports and all 48 compatibility identities. The existing one-case edit smoke passes on the identical product source: exact preview, both current confirmations, intent-before-write, actual Unicode/CRLF/control-byte replacement, completed bound journal, unchanged read-only status and original consumed-slot refusals. Earlier observation-failed invocations remain recorded separately. The five WorkPersistence variants and history-work admission service are source-checked; they are not runtime-qualified by this edit-only case.

This functional legacy smoke does not certify the counter-based native authority audit: its unchanged legacy profile allows Fs.atomic_replace and its custom boolean Approval.request leaves approval_count=0 at the file action. The canonical standard approval candidate checks but fails native dispatch before a prompt; its exact integration report is [interpreter #122](https://github.com/etas-project/etas-interpreter/issues/122). The candidate remains unselected; a same-spelled boolean effect is not canonical approval authority. Full startup cross-project/all-session selection, historical migration and default cutover also remain open. Exact results, scopes and preserved failures: [legacy persistence receipt](examples/native-project/legacy-persistence-ioc-20261127.json).


The followup service now owns predecessor checks, admission, claim, completion and inspection through application-owned FollowupPredecessors, PriorChatReader and CasRows. NativeHistoryFollowup supplies actual rows/reads. Existing followup budget validation and recoverable work state/binding/event rules live in the domain. ProjectLaunchControl no longer exposes the filesystem control path: the selected adapter constructs it and performs the same atomic replacement. This final 448-module normal check passes with zero diagnostics in 59.28 seconds, 3,209,953,280-byte peak under 4 GiB and no OOM; architecture resolves 3,344 imports and preserves all 48 identity leaves. The only later source difference removes one trailing blank line, verified to leave tokens unchanged; no repeat compilation is added for formatting. These later changes have source acceptance; earlier runtime receipts retain their earlier exact scopes. [Followup policy receipt](examples/native-project/followup-policy-ioc-20261127.json).

Canonical approval is retained as a complete [unselected candidate](examples/native-project/candidates/standard-approval-0243.json). On official 0.24.3 its 444-module check passes, but the actual edit smoke exits with `UnhandledEffectAction` for `std.effects.Approval.request` before any approval/intent/write. A one-source program calling the published `std.runtime.approval.approve` reproduces this with the native Prompt profile and no source handler. [Reproduction and observed result](examples/repros/standard-approval-0243/README.md). The independent selected preview fixture substitutes WorkConfirmation through its actual application port and checks 71 transitive modules; it does not simulate or certify native approval authority. No boolean compatibility bridge or runtime patch is selected.

## Retained project Hosts, 2026-11-27

The existing complete A→B→A project scenario passes on the immutable 441-module IoC snapshot. The same original A Host/container/PID receives Unicode input and produces the exact echo/EOF after return; histories stay separate. A new startup chooser reconnects the original B Host/PID. Five attachments use three real Etas invocations, with eleven command actions, three launch-control writes and fourteen individually audited native approvals. No model request is used. Exact source identities, results and completed/settled traces: [project lifetime receipt](examples/native-project/project-lifetime-ioc-20261127.json).

This qualifies retained-project switching and chooser reattachment through the native IoC assembly. It does not qualify Ctrl+P/Ctrl+Q hotkeys on this snapshot, live-child reconnection after Host destruction, PTY, capture, timestamp/--latest semantics or legacy import. Later legacy-persistence edits have their separate source/runtime scope; default cutover remains open.

## Process capability ports and capture gate, 2026-11-27

`ProcessControl<Live>.start` now returns the actual transient capability; a separate pure `reference` method produces its saved ID. `HostProcessControl` returns `CommandHandle`, and application sequencing explicitly selects the reference for its unchanged stored job record. The existing controlled process fixture uses a distinct `Token`, preserving exact input, output and history requirements. Its old ledger assertion incorrectly expected five tools for five commands plus one job_output observation; the expectation is corrected to six. The initial invocation retains its original assertion and failed result separately. Its prompt-independent observer deadline is 1,800 seconds to collect the known slow source-runtime execution; no functional assertion is weakened.

The exact 438-module package passes the complete official 0.24.3 O2/cache-off check with zero diagnostics in 62.38 seconds, peak 3,224,969,216 bytes and no OOM. Architecture passes for 3,271 imports and 48 unchanged identity leaves. The initial controlled process run reaches the existing exact-input/raw-output assertions, then exits 3 at its old tools==5 fixture assertion. The retained database has six logical tools, empty pending state, five completed attempts, two saved output events and a stopped job; its 221 Host requests pair and succeed. This initial driver remains failed. The corrected case passes on the final canonical-contract snapshot: 28 transitive sources, 223 paired successful Host requests, completed trace and settled work. It verifies exact input/raw observations, two saved output events, five completed attempts, empty pending and six logical tool uses. These are controlled Token capabilities with real SQLite; real Host operations and approvals are not accepted by that case. A later two-file cleanup re-exports the preserved nominal Job/JobEvent contracts, removing duplicate views and four identical-field conversion functions. Its complete 438-module source check also passes with zero diagnostics in 61.96 seconds, peak 3,222,097,920 bytes and no OOM; architecture preserves all 48 identity leaves. The initial controlled runtime snapshot predates that later cleanup. Exact snapshots and qualification: [process-port receipt](examples/native-project/process-ports-20261127.json).

The existing real Host process scenario now also passes on its immutable 438-module canonical-contract snapshot: exact Unicode input/output bytes, EOF, explicit stop, next turn and fresh-Host saved output. All 14 native per-operation approvals pass the strict authority audit; 12 localhost synthetic model requests are used. Both traces complete with settled work and 1,469 paired successful Host requests. The new Host restores metadata/output with zero Command actions and zero approvals. This does not establish live-child reconnection after Host destruction, PTY, continuous capture or retained-project switching. Later legacy-edit source changes have their separate full source check and are not claimed exercised by this native process case.

The initial invocation spans 2,080.36 seconds between first and last Host events, with only 0.496 seconds of summed recorded Host durations; the restore invocation spans 466.47 seconds with 0.094 seconds of Host durations. The large gaps remain an interpreter performance concern, reported with exact measurements in [#120](https://github.com/etas-project/etas-interpreter/issues/120#issuecomment-7209890879). No automatic rerun was started. Exact results and trace hashes are in the process-port receipt.

The retained original capture algorithm was migrated to the current application ports, keeping its append-before-head publication, saved stream cursor, scoped collector and typed UI-exit cancellation. Its complete 442-module normal check fails before runtime: the Task callback lacks the checked latent `read` summary; a captured free-parameter fact and declared registration-effect escapes are also reported. A standalone positive module reproduces the missing latent fact and generic effect admission diagnostics, without Nomo or external operations. These observations are reported without a shared-cause claim in [frontend #103](https://github.com/etas-project/etas-frontend/issues/103).

The candidate is preserved in `examples/native-project/candidates/native-output-capture-ioc-0243.patch` with exact failed-check metadata; it applies to the independently selected Live/reference split. The candidate's original 2,555,904-byte payload, 20-second idle window, exact-byte, quit-cancellation and fresh-process 17-byte-prefix assertions remain. Only the prompt observer, pinned Memory-format observation and scoped read-approval audit are adapted. The actual capture consumer has not run on this candidate, and interrupted-read/lifetime/default-cutover acceptance remains open. No alternate callback, compiler patch, type anchor or guard override replaces the failed path.

## Workspace observation ports, 2026-11-27

File reads, project instructions, directory metadata and selected-file searches now use the same application-owned observation service from model tools and CLI. The service consumes `ConversationWriter`, `ProjectFileSource` and the existing `InstructionReader`; it records a request before IO and a result only after return, preserving read-only access while a mutation awaits recovery. Concrete `ProjectFiles` implements rooted reads/list/stat. Recursive discovery constructs the existing ripgrep command requests in the application. The file adapters no longer call conversation storage or model tools. The superseded `ProjectInstructions` forwarding effect/Handler and storage observation helpers are removed.

The exact **438-module** snapshot passes the complete official 0.24.3 O2/cache-off check with zero diagnostics in 60.96 s, peak 3,303,723,008 bytes under 4 GiB and no OOM event. Architecture passes for 3,271 imports and 48 preserved compatibility leaves. The existing native navigation positive scenario also passes on that checked snapshot: six local synthetic model requests, three exact command approvals, and 352 paired successful Host requests with settled work and a completed trace. Its original assertions cover recursive discovery, glob/regex command output, root-to-leaf instructions and file read; it does not execute list_directory, stat_file or selected-file search. The updated configuration/instruction fixture type-checks all 38 transitive files without reexecuting the known JSON failure. Exact identities and scope: [workspace IoC receipt](examples/native-project/workspace-ioc-20261127.json). Configuration JSON #121 and the remaining process/capture/startup/default-cutover acceptance gates stay open.

## IoC composition continuation, 2026-11-27

Conversation orchestration now belongs to the application layer and injects both its configuration reader and output sink. Configuration directly consumes four ports; eight forwarding actions are removed, and the session is explicit at the converter boundary. Six generic runtime Handler factories live in the application layer and use only ports. Bootstrap selects external implementations, sharing history, attempts, jobs, guidance and output across consumers. NativeHistory directly supplies copy/mutation roles, with mutation reads reusing ConversationReader. ConsoleLines supplies three output roles. CLI project/copy/process/recovery routing consumes application effects directly; redundant forwarding modules and test-only production execution shims are removed.

The final **435-module** package passes the complete default O2 check with zero diagnostics in 56.97 s, peak 3,260,416,000 bytes under 4 GiB and no OOM events. Architecture passes with 3,258 imports and 48 unchanged compatibility leaves. The updated receipt fixture type-checks 26 transitive files without executing its recovery cases. Stored nominal declarations, resource IDs and filesystem Region identities are preserved.

The application-controller stage passes the existing native read/approved-edit scenario (three local synthetic model requests and a completed trace). After moving all generic Handler factories, a focused positive composition case also passes readonly project/edit/copy/job dispatch with real isolated state, 64 paired successful Host requests and no model request. These are distinct snapshots; the high-impact final Handler assembly and full process/transfer lifetimes are not claimed requalified by the readonly case. Earlier 0.24.3 production persistence acceptance below predates these source changes.

The controlled configuration-cache fixture type-checks after explicit effect acknowledgements, but execution fails in its unchanged standard JSON decoder with an unmaterialized applied-type checked fact. A separate synthetic standard parse/cast program fails with a missing prepared generic witness. Both are recorded in [etas-interpreter #121](https://github.com/etas-project/etas-interpreter/issues/121), without asserting a shared root cause. No type anchor, forced specialization, fallback parser or compiler workaround is added. Cache/physical-guidance runtime acceptance and default cutover remain incomplete. Exact source hashes, snapshots and scope: [IoC receipt](examples/native-project/ioc-20261127.json).

## Current compiler: 0.24.3, 2026-11-27

The selected official CLI is **0.24.3** at `dd5768dc871b99fb4cc06c4532c772e257d2f64b`, with locked core `377875e8afb201a782e054b313fe7e529bcaa485`, frontend `bfe255314bc142fdd79a7c5d3d7f0cc77988574e` and interpreter `5dfc2a121efb326107d461e08e66b31499db143b`. The standard release build took 10m 12s using the existing cache/target, with two Cargo jobs and an 8 GiB limit for that build container only. Application checking and runtime remain at 4 GiB. Source/tree/lock/registry and matching SDK verification passed (SDK compiler 0.21.3, body 98, metadata 78). Previous CLI and SDK bytes are preserved. No compiler patch, source override or custom Rust flags were used.

The unchanged 441-module application source passes the complete O2/cache-off check with zero diagnostics in 69.74 s, peak 3,312,017,408 bytes and no max/OOM/OOM-kill event. Architecture checks pass for 3,303 imports and 48 compatibility leaves. The original independent JSON conversion reproduction passes, and native production entry preparation reaches its first prompt and Host operations. See the scoped upstream follow-ups for [interpreter #119](https://github.com/etas-project/etas-interpreter/issues/119#issuecomment-7207022235) and [frontend #102](https://github.com/etas-project/etas-frontend/issues/102#issuecomment-7207154694).

That first production run then exposed a Nomo configuration omission: its model-enabled profiles did not allow the `agentic` boundary. The 19 existing model-enabled profiles now declare `agentic=allow`, following the official positive agent fixtures. Existing tool/filesystem/command approval rules remain in force. The corrected production scenario dispatches to its local synthetic model; full persistence acceptance is recorded separately below.

The original production persistence scenario also passes on the exact 441-source package after that policy fix: read `note.txt`, review and approve the native mutation, write `before new`, publish a saved summary, exit, start a fresh process, and continue from the original request, complete tool history and summary. All existing assertions remain unchanged; five model requests go only to the local synthetic server. Both process traces complete with settled work. The first process has 636 paired Host requests; the restored process has 296. This qualifies the opt-in read/edit/summary/fresh-process path. It does not accept the shipping startup migration, Git/check and required process/capture lifetimes, real provider operation, or default cutover.

The controlled SQLite conversation completes summary publication followed by coding publication, with 107 paired successful Host requests, settled work, empty stderr and no OOM. Its original outer driver expired at 300 seconds; the same invocation continued and was collected through Docker logs without reexecution. All original functional, trace and resource assertions were then evaluated unchanged and passed. The observer deadline is now 600 seconds for future runs. This is a functional pass with an explicit original driver timeout, rather than a claim that the old 300-second driver passed.

Performance remains a limitation: the conversation's Host span is 368.03 s, while the 107 Host actions together account for about 60 ms (largest 2.2 ms). Gaps between requests have median 1.52 s, p95 11.94 s and maximum 22.57 s. These measurements do not establish whether application or runtime work causes the delay; the diagnostic is reported as [etas-interpreter #120](https://github.com/etas-project/etas-interpreter/issues/120). No real model endpoint or credentials were used and no negative matrix was added. Exact identities, observations and acceptance scope are in the [0.24.3 receipt](examples/native-project/compiler-0243-20261127.json). The shipping Python project entry remains selected; full native cutover is not accepted.

## Previous compiler and source fixes: 0.24.2, 2026-11-27

The selected official CLI is **0.24.2** at `e692939c4c22fab5260cfc8ffbcac4ea9e139f93`, with locked core `44a25f003d996dd89230295f111e617c0a2a3783`, frontend `c0c87cf3acdcfd2cfdd77d13e6bd3a905bc55fd7` and interpreter `420c6ca133de802d1deb4fffaf755f35b988318f`. The standard Cargo release build took 25m 02s using the existing cache/target. Only that build container temporarily used 6 GiB; application checks and runtime retain 4 GiB. Official source/tree/lock/registry and matching SDK receipt verification passed (SDK compiler 0.21.2, body schema 97, metadata schema 78). No compiler patches, source overrides or custom Rust flags were used. Earlier binaries and SDKs are preserved.

The original unchanged six-file witness reproduction now passes ([#100 follow-up](https://github.com/etas-project/etas-frontend/issues/100#issuecomment-7198066650)). The newer compiler then exposed real Nomo source errors: bounded operations omitted `Error<BudgetExceeded>`, durable writes lacked explicit effect declarations, and abstract callbacks exposed implementation context effects. Those contracts are corrected through the consumer ports and their callers without changing execution limits. Configuration takes the session explicitly; the native model binds session/settings per call; outer session Handlers cover configuration/mutation implementation arms. Context bounds select their actual `current` action.

The corrected **441-module complete source check passes**, default O2, cache off, zero diagnostics, in 61.76 s. Peak memory is 3,312,713,728 bytes under 4 GiB, with no max/OOM/OOM-kill event. The exact review package passes architecture checks with 3,303 imports and 48 preserved compatibility leaves. Changed Python and shell syntax checks pass. Optional untracked v4 prototypes are excluded from the review package; stored nominal and Region identities remain unchanged.

The existing SQLite conversation fixture compiles and executes but fails while serializing context: `MissingCheckedFact: field slots expects 4 record fields, received [entries, length]`. Its trace settles local work; memory peaks at 586,821,632 bytes without OOM. An independent 15-line `Message.new(record).cast<JsonValue>()`/`stringify` reproduction, with no Nomo imports, Memory operations or Host requests, produces the same failure in its trace. It is reported as [etas-interpreter #119](https://github.com/etas-project/etas-interpreter/issues/119), with [retained synthetic source and result](examples/repros/message-json-map-0242/README.md). Ordinary Memory paging and record read/write succeeded while isolating this boundary; the failure is not evidence of a SQLite layout problem.

The existing production persistence scenario was also run on the exact committed 441-module package, excluding untracked prototypes. Entry preparation fails before its first prompt or local synthetic model request with `consumer type/spec closure: checked definition projection failed: Limit { resource: "edges", limit: 262144 }`. The synthetic note remains unchanged and no runtime trace is emitted. This is reported as an integration diagnostic, not a minimal reproduction or a proven root cause: [etas-frontend #102](https://github.com/etas-project/etas-frontend/issues/102). The standalone source check pass does not qualify SDK preparation or the production persistence chain.

The prior dev-build conversation was interrupted because it was slow; it is neither an OOM reproduction nor an accepted runtime result. Full native conversation, production read/edit/check/Git/new-process acceptance, process lifetimes and default cutover remain incomplete. No real model endpoint or credentials were used and no negative matrix was added. Exact graph, SDK, source digest, check results and runtime trace summary are in the [0.24.2 receipt](examples/native-project/compiler-0242-20261127.json).

## Previous compiler recheck: 0.24.0, 2026-11-26

The selected official CLI is **0.24.0**, commit `3443967bf6f728241d6940e7c18f9a878819c622`, with the exact locked frontend `2bf2e31bbc0231a5cd05e2fd93772f7e45649bf2`, core `44a25f003d996dd89230295f111e617c0a2a3783` and interpreter `5564633b2e4a0f27f4bcbd06d25e2177af204a83`. The dev build completed in 4m 27s using the existing cache volume. Official source/tree/lock/registry verification and installation of the matching SDK passed; SDK compiler 0.21.0, body schema 94, metadata schema 78. Previous CLI/SDK bytes are retained under the 0.23.2 cache directory.

The existing six-file process snapshot and the exact same 450-file project source package both still exit 4 with `native invocation has no checked implementation witness`, without a source location ([upstream follow-up](https://github.com/etas-project/etas-frontend/issues/100#issuecomment-7191995196)). Their memory peaks are approximately 80 MiB and 540 MiB, respectively, with no OOM events. This compiler failure is distinct from the earlier conversation probe's 4 GiB OOM. Equal error text does not identify the triggering invocation or establish a common root cause.

The launcher and focused native probe overlays now select 0.24.0; historical session graph markers retain their original identity. No application source change, new negative case, real model request or conversation probe rerun was needed for this requested compiler recheck. The conversation OOM was last observed on 0.23.2 and remains unqualified on 0.24.0. Full compiler/runtime acceptance and native default cutover remain incomplete. Exact compiler, SDK, unchanged source digest and check/resource records: [0.24.0 receipt](examples/native-project/compiler-0240-20261126.json).

## Previous IoC composition and toolchain: 0.23.2, 2026-11-26

The selected graph is official CLI **0.23.2** at `25dcf8f884fca261c9018ab178f8bc82b1b7c9b1`, frontend `08120a4170793477a14f87e0f65896633e8040c2`, with its exact locked core/interpreter and matching installed SDK. Official source/tree/lock/registry and installed SDK verification passed. The standard dev build reuses the existing Cargo target, registry and native tools; no new cache volume or compiler source patch was introduced. The later upstream main commit `5b5ff9e` changes injection documentation and retains the same dependency revisions.

The CLI now consumes `ConversationService` and constructs `TerminalApplication` through four `@inject` fields. The model adapter implements that consumer-owned service using injected history, attempts, instructions, saved jobs, coding/summary models and context projection. Bootstrap selects dependencies and shares the same history with configuration loading. The three `ConversationRequests` forwarding actions are removed. Constructor injection is kept separate from per-call session/settings scopes and the six remaining runtime operation Handlers. Their nesting order is preserved.

The SDK migration uses `WriteCondition.Match`, `StorageDurability.Durable`, explicit `PromptEncode` at the model boundary, literal-only `Trusted` prompt factories, and bound callable-stage wrappers. No stored nominal declaration or Region identity was renamed. `Durable` is the current API spelling, not independent proof of a SQLite WAL durability configuration.

Handler tails retain the 203 implicit resumptions from the previous migration. That migration removed some required blocks incorrectly: this change restores 12 production and four fixture match blocks, 59 statement-if blocks, and four early-return error branches. Single-expression arms still omit optional braces. The older 0.23.1 receipt's brace/lambda counts are historical and do not establish semantic equivalence.

Acceptance remains incomplete:

- The previous effect-identity projection failure (#101) is no longer observed; its [upstream follow-up](https://github.com/etas-project/etas-frontend/issues/101#issuecomment-7188521016) records that scope.
- The normal complete source check reaches `native invocation has no checked implementation witness` and exits 4 without a source location. The unchanged six-file process-adapter snapshot also reproduces this diagnostic on 0.23.2; the triggering call and common root cause remain unknown. The [#100 follow-up](https://github.com/etas-project/etas-frontend/issues/100#issuecomment-7188512836) includes exact compiler/SDK identities.
- The existing positive conversation probe invokes `etas run` with real fixture SQLite and controlled model effects. It exits -9 at the unchanged 4 GiB limit, with `oom=1` and `oom_kill=1`. No model request was made. There is no trace proving whether compilation or interpretation exhausted memory, so this is not a conversation, injection-lifecycle or durability pass.
- Architecture checks pass for the working tree and the exact committed package without optional local v4 prototypes (450 modules, 3,344 imports and 48 compatibility leaves). They do not replace compiler/runtime acceptance. Native read/edit/check/Git/new-process acceptance and default cutover remain unfinished.

No new negative matrix, real model request or repeated conversation run was added. Exact evidence: [official compiler receipt](examples/native-project/compiler-0232-20261126.json) and [IoC scope](examples/native-project/ioc-0232-20261126.json). Earlier results below are historical and do not qualify the current source.

## Previous 0.23.0 layer migration, 2026-11-26

The working source now contains the combined implementation and its layer migration, rather than only a prepared patch. The selected graph is official CLI **0.23.0** at `f904fa0d`, with the exact core/frontend/interpreter revisions from its Cargo.lock and a matching installed SDK. The existing pinned taplo 0.10.0 binary was copied byte-for-byte into this graph's cache; jq comes from the existing container image.

The source layout and ownership rules are in [ARCHITECTURE.md](ARCHITECTURE.md). Application interfaces belong to their consumers. Concrete model, storage, process, filesystem and CLI implementations live in adapters. Bootstrap constructs dependencies and installs Handlers; concrete impl bodies and mutation dispatch policy have moved out. Legacy module paths retain identity-only declarations where required for stored nominal types, Memory resources and filesystem Regions.

The dependency check resolves named public imports, rejects reverse layer dependencies and import cycles, and verifies preserved declaration fingerprints and Region markers. The current working tree passes with 458 modules, 3,351 imports and 51 compatibility leaves. Existing untracked v4 prototypes remain optional local source and are not production composition.

Acceptance is still incomplete:

- Normal full-source checks on the adopted 0.23.0 graph exit 4 with `checked effect tag has conflicting package identities`, both for the complete working tree and the exact review package (448 modules, excluding local untracked prototypes). It provides no source position or conflicting keys; the diagnostic limitation is reported as [frontend #101](https://github.com/etas-project/etas-frontend/issues/101). No minimal reproduction is claimed.
- The existing positive injected-conversation scenario invokes `etas run` with real fixture SQLite and controlled model effects. Its process was killed at the unchanged 4 GiB limit (`oom_kill=1`, exit -9). Current evidence does not distinguish frontend compilation from interpreter execution. This is not a passing conversation or durability result.
- Consequently the native read/edit/check/Git/new-process scenario and default cutover are not accepted. No real model request or additional historical test matrix was run for this migration.

Earlier preparation and baseline results below are retained as historical evidence; they do not describe the currently selected source or establish current runtime acceptance.

The graph, SDK, declaration fingerprints, exact scope and failed acceptance observations are recorded in [the 0.23.0 migration receipt](examples/native-project/layers-0230-20261126.json).

## Dependency-inversion and runtime inventory, 2026-11-26

The combined proposal is
[`dip-composition-0224-20261126.patch`](examples/native-project/candidates/dip-composition-0224-20261126.patch),
with its scope and acceptance limits recorded in the
[candidate notes](examples/native-project/candidates/README.md).
It is not selected for production. The prepared official 0.22.4 graph still
rejects documented scoped-loop limits; full target checking and production
consumers remain required before default cutover.

`python3 -B scripts/count-sloc.py` now uses `nomo-physical-v4`. It counts all
currently supported runtime paths: the shipping project controller, legacy
session/work commands, shared model/terminal code, opt-in native transport,
optional gateway and tryout/demo launchers. The former v3 inventory omitted 15
live files totaling 2,108 SLOC. This is a correction to the inventory; these
runtime files have not changed in this slice.

The current checkout contains 17,017 source SLOC and 4,518 handwritten runtime
SLOC across 27 runtime files, totaling **21,535 SLOC**. This includes local source
prototypes present in the checkout. The user's explicit temporary line-limit
exception remains applicable. Exact file hashes, grouped counts, 82 observed
local import/helper references and the passing existing counter test result are
recorded in
[`runtime-inventory-20261126.json`](examples/native-project/runtime-inventory-20261126.json).

The seven Python project modules own 1,256 SLOC of application/model/context,
history, workspace/tool and PTY job behavior. Retire them after the actual
default-entry workflow and required process lifetimes pass through Etas. Native
interactive commands alone do not cover the shipping startup flags for offline
history/status, import/export, conversation/project selection and check
overrides. `SqliteHistory.import_legacy` also still executes `nomo --legacy
--status --events`; its historical export/migration route must remain explicit
before that dispatch chain can be removed.

The shared `nomo_model_transport.py` is not solely a byte relay: it adjusts a
project output allowance, supplies selected-model reasoning settings and retries
explicit provider throttling. These policies need an explicit application/Host
owner or retirement during cutover. The native Docker attach transport owns
endpoint identity, terminal bytes and native-selected mount requests; it does
not own conversation selection or model/tool policy. DIP-13 remains incomplete.

## Current 0.13.5 acceptance

The current official graph is ETAS 0.13.5 (`config/etas-latest-main.json`), with no source overrides. The frozen 0.13.4 installation verifies after this upgrade. The unchanged computed-key follow-up package now writes its two child log entries while the owner waits for input, with no scope serialization. The actual native read/edit/check/Git/chat/fresh-process workflow and separate default-entry compatibility scenario both pass on 0.13.5. Exact source/compiler/trace identities: `examples/native-project/compiler-0135-20261112.json` and `task-memory-log-0135-20261112.json`. Full product capture remains a separate acceptance scope.

The unchanged capture candidate was subsequently executed on 0.13.5 and still fails: zero saved bytes/events out of 2,555,904 intended bytes during a 20-second UI wait, zero `Command.read` requests and two root `unresolved_resource_selector` events. Normal `/quit` returns 0. The later restoration/partial-read checks were not reached. `examples/native-project/capture-consumer-0135-20261112.json` records this distinct consumer scope. The product was restored byte-for-byte to the accepted 0.13.5 source; capture and default cutover remain unaccepted.

The earlier 0.13.3 real-entry capture implementation remains unaccepted: an approved producer starts, but its reader never dispatches while the UI waits for input. A minimal valid source with two independent Memory regions reproduces the scheduling order; [etas-interpreter#108](https://github.com/etas-project/etas-interpreter/issues/108) records the public report. The failed candidate and its positive scenario are preserved in `examples/native-project/candidates/native-output-capture-0133.patch`; the product files were restored byte-for-byte to the accepted source. Official 0.13.4 now fixes the original constant-selector reproduction; the full capture candidate still needs its separate product acceptance. Exact evidence: `examples/native-project/task-memory-owner-0133-20261112.json`. No resource guard or compiler override is installed.

That same candidate has now failed its actual-entry capture scenario on 0.13.4: zero output events and zero native reads during the input wait. A reduced case with computed log keys reproduces the remaining conservative serialization despite independent regions. This is a [consumer follow-up](https://github.com/etas-project/etas-interpreter/issues/108#issuecomment-6815750299) rather than a claim that the original constant-selector fix failed. Exact evidence: `examples/native-project/task-memory-log-0134-20261112.json`. The product files are restored byte-for-byte to the accepted 0.13.4 source; complete native capture and default cutover remain unaccepted.

Earlier accepted scopes remain recorded below. ETAS #79 and interpreter #101/#102 were accepted on 0.13.0; 0.13.1 adds #104's raw-response fix, and 0.13.2 fixes frontend #84's escaped-backslash decoding:

- The unchanged console-only string reproduction now returns bytes `[92, 110]`. The unchanged task-drain source now archives all 2,555,904 intended bytes, including the previously missing newlines. Its 98 native file writes complete while console input is pending. These are source/task primitive results, not an implemented Nomo continuous-output collector.
- The actual `scripts/nomo-native` entry again passes read, approved edit, check, all Git operations, a second conversation turn, shutdown and fresh-Host restore on 0.13.2. Configuration/check/summary/cross-process cache and the separate existing-default compatibility scenario also pass. Current compiler and executed evidence are in `examples/native-project/compiler-0132-20261112.json` and `string-escape-0132-20261112.json`.

- The unchanged full read/edit/check/all-Git/chat/exit/new-process workflow passes, including the strict command approval authority audit. Fifteen local synthetic model requests.
- The original 2,400,000-byte historical message imports completely and triggers automatic native summarization on 0.13.0; the full original remains readable. Two local synthetic requests. This proves this text/history scope, not an actual 1M-token provider capacity or compression inside one running inference.
- Configuration conversion/checks/summary/fresh-process cache pass in the recorded 0.13.0 scope and the current 0.13.2 repetition. The shipping Python-controller entry passes its existing compatibility scenario again with 0.13.2; that compatibility result is not native migration evidence.
- Native process tools pass start/read/exact Unicode input/EOF/exit/stop and saved-output restoration. The new resident-worker scenario passes with 16 individually approved native process actions and zero model requests.
- **Terminal-client detach/reconnect now retains live jobs.** The launcher keeps the actual Etas process and its Host alive. A new client sends Unicode input, reads output, closes input and stops existing jobs. The container identity, PID and start time remain unchanged. Python handles container/terminal transport only; Etas still owns the process tools and recovery decisions.
- **Project switching now retains each project's Host and live jobs.** A→B→A uses the original A container and Etas PID; its original job still accepts Unicode input and returns real output/EOF. The startup chooser also reconnects the original B Host. Five project attachments use three actual Etas invocations (A, B and the later chooser); 11 command operations plus three native control writes pass all 14 approvals.
- **A fresh Host still cannot reconnect to old jobs; native command children still have no PTY.** `/quit`, a fatal runtime error or container loss ends that Host. Client detach and project switching retain it. Raw response decoding now works, but public response access/message construction or a round-level context hook is still required for in-loop compaction. Dynamic model limits and retained terminal timing also remain incomplete.

Earlier 0.13.1 source/artifact identities and exact scopes: `examples/native-project/compiler-0131-20261111.json` and `worker-0131-20261111.json`. The prior `regressions-0130-20261111.json`, `processes-0130-20261111.json` and failed `process-reconnect-0130-20261111.json` retain their historical compiler, source and lifecycle scope. The latter exercises actual Host shutdown, not the new client detach path.

`examples/native-project/project-lifetime-0131-20261112.json` records the retained-project acceptance and a clean invocation of the existing client detach/reconnect probe after the transport change. Both use zero model requests. This supersedes the earlier project-remount lifetime limitation without claiming Host crash survival.

The concrete remaining standard-library/runtime/Host contracts and Nomo ownership are in `examples/native-project/UPSTREAM_CAPABILITIES.md`. Missing public capabilities are distinguished from confirmed compiler bugs and from work Nomo can perform itself.

The earlier 0.13.1 structured-task investigation confirms 98 native output-file writes while console input remains pending, archiving more than 1 MiB. On that compiler, exact intended payload comparison fails: source literal `"\\n"` is decoded to bytes `[92, 10]` instead of `[92, 110]`. A dependency-free, console-only valid source reproduces it and exits 0. This was reported as [etas-frontend#84](https://github.com/etas-project/etas-frontend/issues/84), with exact source and observations in `examples/repros/string-escape-0.13.1` and `examples/native-project/string-escape-0131-20261112.json`. Primitive interleaving evidence and the failed 0.13.1 byte comparison are retained separately in `task-drain-0131-20261112.json`. The unchanged-source 0.13.2 results above supersede the literal failure; neither primitive probe is Nomo continuous-capture acceptance. No compiler patch or payload rewrite is installed.

An independent valid cancellation case uses no escaped-backslash literal: `race` selects a successful console-input branch and requests cancellation of a blocked native command read. The read's Host operation nevertheless remains pending, keeping the invocation alive. The same container/processes were confirmed live after the observation timeout; no retry was started. Explicitly terminating only the synthetic producer for test cleanup released the read after 138.9 seconds and allowed exit 0. That forced release is failed cancellation acceptance, not a passing fallback. The backend issue is reported as [etas-core#65](https://github.com/etas-project/etas-core/issues/65); exact source, direct trace facts and cleanup provenance are in `examples/repros/command-read-cancellation-0.13.1` and `examples/native-project/command-read-cancellation-0131-20261112.json`. This was a blocker on the recorded 0.13.1/0.13.2 graphs. Official 0.13.3 fixes it, as accepted above. The product collector still needs implementation and its own lifecycle acceptance; no local cancellation patch is installed.

## Launch the native entry

With the existing Docker image and official 0.24.3 toolchain installed, set `MINIMAX_API_KEY` in your shell and run:

```sh
./scripts/nomo-native ~/Projects/nomo-test
./scripts/nomo-native --open
./scripts/nomo-native ~/Projects/nomo-test --new
./scripts/nomo-native ~/Projects/nomo-test --resume native-0
./scripts/nomo-native ~/Projects/nomo-test --once 'List the project files.'
```

The project defaults to the invoking directory when omitted. Install the configuration codec once with `./scripts/nomo-native-tools.sh`. A fresh toolchain installation uses `./scripts/etas-0243-official-container.sh prepare` followed by `build`. The build command selects the dedicated 8 GiB/two-job compiler overlay; normal application runs retain 4 GiB.

Press **Ctrl+P, then Ctrl+Q** to detach the terminal while keeping the Etas worker and its live jobs. Run the same project command without startup options to reconnect. Retained terminal bytes are replayed before live output; replayed prompts do not grant approval and the transport never generates task/consent input. Startup options apply when creating an execution endpoint; use native `/new` or `/resume` after reconnecting to an existing endpoint. `/quit` shuts down the endpoint and its Host; it is not detach. Noninteractive `--once` waits for its real result even with stdin closed. One terminal client can attach to each project/state endpoint at a time.

The launcher canonicalizes the project path, prepares private state/trace directories, binds the project as `/project` and executes `etas run /workspace --flow native_project --profile nomo-native --allow-effects` in a resident container. It forwards initial product arguments to Etas. The generic Python transport identifies the container from repository/project/state bindings and forwards bytes over Docker's attach protocol; its lock and labels contain environment identity, not conversation state. It never reads the business database or interprets model actions. After Etas selects another folder and writes its reviewed launch request, the transport consumes that private control file and the shell transports its path to the selected endpoint. The current Etas loop keeps waiting for input; the selected endpoint is attached if already running or starts against its own project mount. A consumed request is moved outside the worker's control region, so reattaching that worker does not repeat the project switch. Terminal/model output is never used as control. Native inference permits 256 tool rounds through the supported `--max-tool-rounds` option; `NOMO_NATIVE_MAX_TOOL_ROUNDS` selects another CLI-supported value (1–4096). Etas owns session selection, commands, model/tool dispatch, history and recovery. The process runs as the invoking uid/gid, with read access to the existing tool-cache group; compiler/cache mounts stay read-only. State and each run's separate trace directory are created under umask `077`, without relaxing private host directory permissions.

Native state defaults to `${XDG_STATE_HOME:-~/.local/state}/nomo/native`; `NOMO_NATIVE_STATE` selects another location. `NOMO_NATIVE_TRACE_ROOT` selects the parent of the unique per-run trace directories, otherwise `STATE/traces` is used. The launch output prints both paths. This separate native database does not replace Python-era history; use the explicit export/import path below. Inside Nomo, `/help`, `/sessions`, `/resume ID`, `/history`, `/config`, `/check` and `/quit` are native commands. Use `/projects` and `/open [FOLDER_OR_NUMBER]` to select another project. Etas saves recent projects and makes the selection; the launcher canonicalizes/mounts the chosen path and Etas restores that folder's selected conversation. `--open` starts with the native recent-project chooser. Control files are unique to each invocation, so an earlier mount request is not replayed after an unrelated restart.

## Current native path

`NativeCoding` registers real Etas `tool` declarations through `@tools`. Etas dispatches each tool body, calls its native Host boundary, and continues inference with the tool result. The native probe invokes the Etas binary directly; Python supplies only a local synthetic HTTP model, terminal transport and fixture setup/assertions.

| Tool | Parameters / return | Native authority | Approval |
|---|---|---|---|
| `git_status` | no arguments; `CommandOutput {exit_code, stdout, stderr}` | `Command.run<DefaultCommandSandbox>`; `/usr/bin/git` with region-bound cwd | Host command approval; actual result reaches subsequent native inference on 0.12.1 |
| `git_diff` | `staged: bool`, `paths: Array<string>`; `CommandOutput` | Same native command boundary | Actual staged and unstaged results returned to inference on 0.12.1; strict command approval audit passes on 0.13.0 |
| `git_log` | `count: i32`; `CommandOutput` | Same native command boundary | Actual latest commit returned to inference; strict command approval audit passes on 0.13.0 |
| `git_branches` | no arguments; `CommandOutput` | Same native command boundary | Actual local branch list returned to inference; strict command approval audit passes on 0.13.0 |
| `git_init` | no arguments; `CommandOutput` | Same native command boundary | Actual repository reinitialization accepted on 0.12.1 |
| `git_branch`, `git_switch` | `name: string`; `CommandOutput` | Same native command boundary | Actual creation and switching accepted on 0.12.1 |
| `git_commit` | `message: string`, `paths: Array<string>`; `CommandOutput` | Same native command boundary; optional staging then commit | Actual selected-path staging and commit executed after separate approvals; actual commit returned to inference; strict approval audit passes on 0.13.0; a denied commit does not undo completed staging |
| `run_command` | `program: string`, `arguments: Array<string>`; `CommandOutput` | Native `Command.run<DefaultCommandSandbox>` with project cwd; configured allowlist for Git, Python, shell and the file/snapshot utilities listed in `etas.toml` | Exact argv preview and Host approval; foreground Python file check accepted on 0.12.1 |
| `run_command_input` | `program`, `arguments`, `input: string`; `CommandOutput` | Same native Command Host plus `with_stdin(utf8_encode(input))` | Complete argv/stdin preview and native approval; actual result and exact request are saved under the command's durable attempt |
| `check_project` | no arguments; `{configured: bool, output: Array<CommandOutput>}` | Native settings effect supplies check argv; native Command Host executes it | Exact argv approval; empty configuration returns no fabricated process result |
| `apply_changes` | `changes: Array<{operation, path, target, text}>`; `ChangeOutcome {edit, status, completed, message}` | Etas journal/state machine; native Memory, filesystem and Command Hosts | Batch request plus each actual native operation preview/approval; partial results retain a pending recovery ticket |
| `create_file`, `write_file` | `pathname`, `content`; `ChangeOutcome` | Same shared native journal | Creates missing parents; creation refuses an existing target; writes use native atomic replacement |
| `make_directory`, `delete_path` | `pathname`; `ChangeOutcome` | Native `/bin/mkdir` or `/bin/rm` through the Command Host, with retained snapshots | Every actual command is approved |
| `move_path` | `source`, `destination`; `ChangeOutcome` | Native `/bin/mv` through the same journal; destination must be absent | Actual argv approved; snapshots retain before/after state |
| `undo_changes` | `edit: string` (empty selects latest applied); `ChangeOutcome` | Native journal selects/reverses completed steps and checks saved after contents | New approvals for comparison/removal/restoration; earlier approvals are not reused |
| `rollback_changes` | `edit: string`; `ChangeOutcome` | Native journal restores unfinished steps from before snapshots | Explicit recovery decision, fresh approvals, no forward-task replay |
| `list_changes` | no arguments; `Array<Journal>` | Native Memory, scoped to the selected conversation | Read-only inspection remains available while recovery is pending |
| `read_file` | `pathname: string`; `FileContent {path, text, instructions}` | `Fs.read<ProjectRoot>`, `Fs.list<ProjectRoot>` | Read allowed by native policy; includes applicable ancestor guidance |
| `project_instructions` | `pathname: string`; `Array<{scope, path, text}>` | Native filesystem read/list and Memory observation | Reads root-to-leaf AGENTS.md files applying to an existing or proposed file; guidance does not grant execution permission |
| `list_directory` | `pathname: string`; `Array<PathInfo {path, is_file, is_dir, bytes}>` | `Fs.list<ProjectRoot>`, `Fs.stat<ProjectRoot>` | Read allowed by native policy |
| `stat_file` | `pathname: string`; `PathInfo` | `Fs.stat<ProjectRoot>` | Read allowed by native policy |
| `search_files` | `paths: Array<string>`, `literal: string`; `Array<MatchLine {path, line, text}>` | `Fs.read<ProjectRoot>` | Read allowed by native policy; explicit selected files, matching lines numbered from one |
| `find_files` | `pathname`, `glob`, `depth: i32`; `CommandOutput` | Actual `/usr/bin/rg` through native `Command.run`; normalized project-relative search root | Exact argv preview and native Host approval; depth zero is unlimited |
| `search_project` | `pathname`, `pattern`, `regex: bool`; `CommandOutput` | Same native ripgrep boundary; recursive literal or regular-expression matching with file/line output | Exact argv preview and native Host approval; exit one means no matches |
| `edit_file` | `pathname`, `target`, `replacement`; `FileOutcome` | Native text count/replace, `Fs.read<ProjectRoot>`, `Fs.atomic_replace<ProjectRoot>` | Requires a unique target, uses the shared edit journal, archives full computed change, complete JSON preview and native Host approval |
| `replace_file` | `change: {path, before, after}`; `FileOutcome {path, status, edit}` | Shared native edit journal, filesystem reads/listing/atomic replacement, Command and Memory | Exact original check, complete write preview and separate native Host approvals for snapshots/write |

The `ScopedReplace` trace spec permits reads, listing, atomic replacement and the native command actions needed by the shared journal; it forbids `Fs.write<ProjectRoot>`. The runtime requires human approval for every atomic replacement and command. Snapshots, directory operations and restoration use trusted-unconfined Unix utilities through the checked Command Host, not a Python dispatcher or an unapproved filesystem helper. Each command's actual argv is previewed before its runtime approval. This is not a filesystem compare-and-swap guarantee against external writers.

The earlier 0.12.1 approval gate failed for these command paths; the current 0.13.0 full-workflow and process probes pass the same strict audit. The executed positive flow prompted separately for every command, but its actual CommandRequest/trace omitted the just-obtained approval from the authority snapshot. This was the observed consistency bug etas-interpreter#102, now fixed upstream; it was not evidence of a prompt bypass. The tests retain a fresh-approval audit, comparing the dispatch snapshot with its own preceding approval rather than assuming a global count of one.

File discovery and recursive search execute ripgrep through the existing native Command Host. They use its ignore/glob/regex semantics instead of a Python scanner or a replacement pattern engine. Ordinary discovery honors ignore files, including outside a Git repository; an explicit positive glob has ripgrep's usual override precedence. `.git` and `.nomo` are always excluded. Arguments and patterns are passed as separate argv data. Read-only search and Git status/diff/log/branch listing record observations, so inspecting an unfinished edit does not replace its pending request; native command approval still applies.

Foreground commands can receive one complete UTF-8 stdin value through `run_command_input`. The exact input is archived with argv before dispatch and appears in the full native approval preview. Actual output reaches the next native inference; command/inference attempt completion clears only the matching pending request. This call waits for the process result. The new process tools below add pipe-based background I/O and stopping in the live Host. Durable cross-Host processes and PTYs remain upstream dependencies.

`/tree [PATH]`, `/glob PATTERN` and `/search REGEX` call these same native tools. `/tree` displays files through depth three, omitting empty directories; the agent's `find_files` can select any depth or zero for unlimited traversal. The current Command Host's collected-output bound remains in force.

## Native file journals

All file mutation entry points, including the earlier `replace_file` and `edit_file`, now delegate to `mutations.apply_plan`. Etas owns path checks, missing-parent steps, snapshots, ordered application, result publication, journal selection, undo and explicit rollback. Journal metadata uses a separate native Memory region. Native `cp -a` snapshots live under `/native-state/edits/EDIT/`; binary contents, directory trees and Unix file modes are retained. Conversation export preserves the logical operation history, but does not transfer or activate these local undo backups.

A step's recovery material is stored before project mutation, and its phase changes to `applying` immediately before dispatch. Incomplete/failed work keeps the original conversation's pending request; internal commands record operation/result events under that owner rather than replacing it. A new mutating tool cannot overwrite the pending ticket, and completion must match its owner. Read-only file/navigation inspection records observations without clearing the ticket.

`/edits`, `/read FILE`, `/undo [EDIT]` and `/rollback EDIT` are Etas commands. Rollback walks unfinished steps backward after fresh native approval and never replays the original forward request. A completed batch and undo restored text, binary files, a directory tree and mode `0751`. A separate real Ctrl-C run stopped after a file was published and before its after-snapshot copy was approved; a new Etas process listed the journal, read the actual file without losing the pending ticket, and rolled back the partial batch. That recovery used no additional model request.

`/recover EDIT` and the native `reconcile_changes` tool settle a completed journal without replaying project operations. A previously published complete result is retained when its pending slot is cleared; result publication is idempotent across process restart. Versioned file plans interrupted before journal insertion can be classified as undispatched. Older complete, unjournalled requests retain an unknown outcome. Interrupted undo before journal ownership changes leaves the original edit applied; unfinished claimed journals still require explicit rollback. The reconciliation tool has only native Memory effects.

These are process-restart observations, not proof of every interruption window. Native attempt recovery is described below; remaining interruption windows and retained terminal jobs are not fully accepted. A batch has per-operation approvals and a retained partial state; it does not have a single atomic filesystem commit. The original 0.12.1 authority audit failed on #102; the current 0.13.x acceptance supersedes that failure after the upstream fix.

## Native execution attempts

`nomo.native.lifecycle` owns durable attempts for coding inference, summaries, foreground commands, command-based read-only observations and exports. Its separate Memory region retains `prepared`, `dispatching`, `returned`, `completed` and `closed_unknown` stages, input/result event references and a reference to the full archived recovery note. Existing conversation records keep their schema. A stage recorded before a Host boundary does not establish that the Host ran; missing completion does not establish a live process or its termination.

Startup reports unresolved attempts. `/runs` lists them; `/resolve-run ID [NOTE]` is an interactive user command and is not registered as a model tool. If a complete result is already saved, reconciliation keeps that exact event, adopts a saved summary or clears the matching command's pending slot, then finishes metadata without duplicate history or Host calls. If no complete result is saved, a user inspection note is required and the attempt becomes `closed_unknown`. The command's original request stays in history with a separate recovery record; no synthetic success/exit code/tool result is created. File-journal pending requests remain owned by their existing undo/rollback/reconciliation paths.

A new inference requires the prior unresolved inference to be reconciled. Interactive mode explains that the new prompt was not submitted and stays available for inspection/recovery commands. `--once` returns a nonzero status when its prompt cannot be submitted. The program does not automatically resume an interrupted inference, retry a command or infer background-process state. Native runtime errors can still terminate the current process; source-owned records permit an explicit decision in a new process. Native pipe-process output, input, EOF and stop are accepted below; PTY and stronger Host crash lifetime remain separate missing capabilities.

The executed positive flow approved one exact foreground command, observed its synthetic file marker, interrupted it with Ctrl-C, then opened a new Etas process. Native file inspection retained the command's pending ticket. User resolution closed command and inference attempts with unknown outcomes, a new user turn completed, and recovery dispatched no command. Two-process metadata fixtures separately retained saved coding/summary/command results and finalized their pointers/pending slots without duplicating events. This does not establish every interruption window, concurrent recovery or automatic inference continuation. Its original 0.12.1 command audit failed on #102; the 0.13.0 repeat passes as recorded in `commands-and-recovery-0130-20261111.json`.

`tests/native_export_recovery_probe.py` exercises the actual native entry and filesystem: request an export to an existing synthetic target, interrupt its real approval with Ctrl-C (exit 130), then start a fresh Host. The target remains unchanged; the export attempt restores as `dispatching`, without a result or replay. The user inspects it and closes the unknown outcome with a retained note. A new export to a different path then performs exactly one approved atomic replacement; its real bytes equal the complete preview and its new attempt is completed. Reimport preserves the old recovery record as history without activating an attempt. Zero model or command requests; native approval audits pass. Exact scope and direct evidence: `examples/native-project/export-recovery-0131-20261112.json`. This covers the before-approval interruption window, not arbitrary post-write crashes.

## Native conversations and context

`ConversationStore` / `NativeHistory` use the Etas Memory Host with SQLite at `/native-state/conversations.sqlite3`. Etas owns session creation, selection, listing, renaming, user/assistant messages, tool requests/results, summaries and the ledger. A source `SessionContext` effect binds tool logging to the selected conversation; the entry handles it inside the model call. There is no Python conversation or SQLite adapter in this path.

Events are append-only records with separate content chunks. The 65,536-scalar chunk width keeps individual Memory values below the upstream storage limit; it is not a task, message or conversation length limit. The initial large-event run was blocked by string-slice continuation issue #101; the official 0.13.0 fix permits the accepted 2,400,000-byte import/automatic-compaction scope above. No slicing workaround is used. Event indexes are reserved before publication. An interrupted archive write appears as an explicit incomplete record, and a tool is not dispatched until its request record is saved. Pending requests survive process exit and are shown on startup; complete interruption/recovery handling remains a separate unfinished gate.

`RollingContext` keeps the original request, a model-generated summary and recent original events. After summarization, the recent suffix uses configured `keep_messages` (default 12), subject to 393,216 text bytes and available context; larger events remain in the archive and are represented by the summary. The current 0.13.0 large-event import/automatic-compaction scenario passes; the old #101 failure remains in historical evidence. The automatic trigger uses a text estimate of three UTF-8 bytes per token at 75% of the configured 1,048,576-token window. `/compact` uses the native summary agent; it never deletes original events. The ledger records attempted agent turns, tool requests, compactions, configured generation allowances and estimated context bytes. These counters are not measured provider token usage or billing.

Each native turn loads the current root `AGENTS.md` through native filesystem APIs. `project_instructions(FILE)` discovers applicable guides from root to the file's parent; missing future directories leave existing ancestor guidance available. `read_file` includes those guides with the actual file content. The coding agent is instructed to obtain scoped guidance before preparing changes to an uninspected path, including move destinations. Guide contents and historical approval records do not grant Host permission. The native project configuration layer below loads `.nomo.toml`; arbitrary per-call runtime limits and retained terminal timing remain unfinished.

The native entry requires `--workspace PATH` identifying the folder mounted at `/project`. It resumes the last selected native conversation for that folder. Optional `--new`, `--resume ID` and `--once REQUEST` select startup behavior. Interactive commands include `/new [TITLE]`, `/sessions`, `/resume ID`, `/rename TITLE`, `/history [TEXT]`, `/page EVENT`, `/fork [EVENT]`, `/compact`, `/status`, `/export FILE`, `/import FILE` and `/quit`. The native Compose overlay also requires an existing `NOMO_NATIVE_STATE` directory, alongside the workspace and evidence directories.

For existing Python-era `project.sqlite3` history, use the previous Nomo entry's `/export FILE` to produce `nomo-conversation-1` JSON, then import that file from inside the selected project with the native `/import FILE`. Etas reads the old format directly, copies its messages into a new native conversation and retains the exact original export text as an archive record. The old JSON and SQLite database are not modified. Source IDs, metadata, timestamps and earlier usage remain available in the retained source package. Native imports receive new local event IDs and fresh native-run ledger counters; historical requests and approvals are data, not active permissions.

`/export FILE` writes a `nomo-native-conversation-1` snapshot to a project-relative path after a complete export preview and native Host approval. Both export and import use Etas filesystem/JSON APIs. New exports retain conversation, attempt and copy metadata in the versioned `nomo-native-metadata-1` JSON string inside the existing portable format. Import preserves that exact source package as historical data; earlier attempts and approvals are not activated in the new conversation. Import writes events incrementally into an unselected conversation copy. A durable native copy job is saved before its session, and the existing selected conversation remains active until the entire copy is published. The retained source package is bound to a native SHA-256 digest; once sealed, recovery reads that saved package even when its original filename is gone. If archiving the package itself was interrupted, resume repairs its deterministic historical slot using the matching original file. No project tool or old approval is replayed. A source already complete before its phase update can also be recovered from the saved package. The transfer probe uses the old Python store only to generate an authentic old-format fixture, not to implement the native transfer path.

`/history TEXT` searches event content and names without altering the archive. `/page EVENT` reads up to 50 events from that index and reports the next page; the page size is a display choice, not a storage limit. `/fork [EVENT]` creates a separate conversation containing logical events through the selected source event (all events by default), with fresh native-run counters. Retained original import packages stay complete historical attachments and are excluded from model projection. Forks use the same durable copy cursor and publish-after-completion mechanism. Source records through the chosen boundary must be complete; new source events are outside the captured boundary. Normal fork execution and new-process restoration are accepted; a separate fork Ctrl-C run has not been performed.

`/copies` lists native import/fork jobs with their phase and progress. Startup reports unfinished jobs without selecting them. `/resume-copy ID` continues the same copy, filling an incomplete reserved historical slot or skipping an already complete one; `/discard-copy ID` marks an unfinished copy discarded while retaining its original and copied records. Incomplete or discarded copies cannot be selected for ordinary dialogue. The live conversation archive still exposes interrupted reservations rather than replaying them; deterministic repair is confined to unpublished copy jobs. These jobs use a separate Memory region, preserving the existing conversation schema. This protocol does not automatically classify or repair partial imports created before copy journalling existed.

## Native project configuration

Run `./scripts/nomo-native-tools.sh` once to install fixed Taplo 0.10.0 in an isolated tool directory; the existing Nomo image already supplies jq. `configuration.es` reads `.nomo.toml` through native filesystem APIs. Generic native Command Host calls convert exact stdin from TOML to JSON, then into typed key/value-entry arrays. The codecs contain no Nomo keys or policy. Etas selects fields, applies defaults, validates values and owns all resulting behavior. Optional `[project]`, omitted fields, unrelated keys, multiline strings and Unicode are retained. This uses the supported data representation; no compiler patch or weakened record validation is introduced.

The parsed cache binds a native SHA-256 of the actual input to its complete archived codec result. Unchanged content, including after a fresh process, repeats no decoder process or approval. Changed content is decoded again. Configuration instructions accompany scoped project guidance; native recursive discovery/search apply extra ignore globs; `check_project` and `/check` execute the configured argv with actual Host approval. Common `python3`, `git` and `sh` program aliases resolve to their configured absolute allowlisted programs.

`context_window` and `compact_ratio` govern text-estimate projection/admission; `keep_messages` controls the recent suffix subject to available bytes. `/config` distinguishes the estimated per-request context window from the cumulative inference token allowance and per-request output cap. The coding inference allowance is 536,870,912 input-plus-output tokens; its output cap remains 131,072 per HTTP request. The summary inference allowance is 1,048,576 tokens with a 32,768 output cap. Arbitrary requested `max_output_tokens` values still need a native per-call API; the current coding entry explicitly does not submit a model request for a different output allowance. `command_timeout` is retained but reported inactive; the current source does not apply it as a per-command timer. These are partial runtime configuration capabilities, not full acceptance of every setting. Contract and dependencies: `examples/native-project/CONFIGURATION_DEPENDENCIES.md`.

## Evidence

- Current official ETAS 0.12.1 graph and binary: `config/etas-latest-main.json`; build and current-entry compatibility evidence: `examples/native-project/compiler-0121-20261111.json`. The previous 0.12.0 graph is preserved in `config/etas-0120-official.json`; earlier evidence files include their own historical compiler identity.
- Recorded compiler/source identities, native Host request order and actual model tool observations: `examples/native-project/file-roundtrip-20261111.json`.
- `python3 -B tests/native_project_probe.py --scenario files`: passed on 2026-11-11. Three local synthetic model requests: native read, native replacement, final answer. The terminal driver answered `yes` only after the complete synthetic preview matched exactly.
- `python3 -B tests/native_project_probe.py --scenario chat`: passed on 2026-11-11. Etas printed `nomo>`, ran the approved edit, accepted a second user request with the first request/answer in model context, displayed `/history`, and exited on `/quit`. Four local synthetic model requests; no Python conversation controller was involved.
- `examples/native-project/chat-roundtrip-20261111.json` records the latest native chat/tool catalogue run. That historical run registered all eight Git tools but was blocked by #62 on 0.12.0. The current 0.12.1 integration below supersedes its command execution status.
- `python3 -B tests/native_project_probe.py --scenario persist`: native read/approved edit, durable complete tool history, native model summary, exit and a new Etas process restoring the same conversation passed. Five local synthetic model requests. Model-free native create/list/rename/select and persisted ledger checks also passed.
- `python3 -B tests/native_project_probe.py --scenario transfer`: old-format import, reviewed native export and native reimport passed with zero model requests; the old SQLite and JSON bytes stayed unchanged.
- `examples/native-project/persistence-20261111.json` preserves trace hashes, observed restored model context, ledger and transfer results. The positive `auto` scenario imported a synthetic 2,400,000-byte message but hung in native slicing before any model request. It was interrupted; automatic large-context compaction is not accepted. A dependency-free positive reproduction prints `SLICE_START` but never `SLICE_BYTES 70001` before a 30-second external deadline: `examples/repros/char-slice-resume-0.12.0`, https://github.com/etas-project/etas-interpreter/issues/101.
- `python3 -B tests/native_history_commands_probe.py`: native search, a 50-event page and a branch through a selected source event passed without model requests. Evidence: `examples/native-project/history-commands-20261111.json`.
- Native trace records approval request `10000013` before `Fs.atomic_replace` request `12`; the write authority contains one approval. The edited file contains `before new\n`, and the next model request contains the actual `applied` tool result.
- `python3 -B tests/native_project_probe.py --scenario catalogue`: passed with four local synthetic model requests. Actual named directory entries/metadata and matching line content returned to the model, then native `edit_file` computed the complete replacement and wrote it only after Host approval. Evidence: `examples/native-project/catalogue-20261111.json`.
- `examples/native-project/file-journals-20261111.json` records the new file engine, shared single-file persistence/summary/restore and actual Ctrl-C/new-process rollback. Functional assertions passed in the recorded scopes, but the probes return failure at their approval audit because of #102. The early mixed batch/undo run predates the final API unification; this source distinction is preserved in the evidence. Public report and reduced recipe: `examples/repros/command-approval-authority-0.12.1`, https://github.com/etas-project/etas-interpreter/issues/102.
- `python3 -B tests/native_receipt_probe.py`: two native processes persisted a result, then cleared its pending slot without duplicating or replacing it. A separate model-free full-product startup reopened an existing SQLite conversation/journal and verified no-pending reconciliation. Evidence and limitations: `examples/native-project/reconciliation-20261111.json`.
- `python3 -B tests/native_navigation_probe.py`: native recursive discovery, glob, regex, exact file read and final answer passed functionally with five synthetic model requests and three individually reviewed native command approvals. The strict approval audit still fails on #102; the probe exits one. Evidence: `examples/native-project/navigation-20261111.json`.
- The extended `tests/native_navigation_probe.py` also accepted current root guidance in the first inference input, actual native root-to-leaf instruction lookup and scoped guidance included in file-read results. Six synthetic requests and three native command approvals; functionality passed while the approval audit still failed on #102. Exact source/artifact identities: `examples/native-project/instructions-20261111.json`.
- `python3 -B tests/native_copy_recovery_probe.py`: actual import Ctrl-C, new-process resumption from the sealed original package after its filename was removed, exact ordered comparison of all 300 recovered messages, normal fork and another fresh-process restore passed with zero model requests or project writes. Existing legacy import/reviewed export/reimport and two-process result-finalization probes also passed against the changed archive engine. Evidence and precise interruption scope: `examples/native-project/copy-lifecycle-20261111.json`.
- `python3 -B tests/native_attempt_recovery_probe.py`: foreground native command approval, actual marker creation and Ctrl-C, new-process inspection, explicit unknown-outcome resolution and a new completed chat passed functionally with two local synthetic HTTP requests, one original command and zero recovery commands. The probe still exits one at the strict #102 approval audit. The extended two-process receipt probe passed coding/summary/command finalization; legacy transfer with lifecycle metadata passed, and normal summary/new-process restoration passed functionally while its command approval audit still failed. Source/artifact identities and limits: `examples/native-project/attempt-lifecycle-20261111.json`.
- `python3 -B tests/native_stdin_probe.py`: exact multiline Unicode stdin, a separately reviewed native command, its actual output in subsequent inference, complete request/history retention and completed attempts passed functionally with two synthetic HTTP requests and one command. The unchanged #102 audit still fails. Evidence: `examples/native-project/stdin-20261111.json`.
- `python3 -B tests/native_configuration_probe.py`: configuration instructions, actual ignored-file discovery and configured check, recent-message selection after summary, fresh-process cached configuration, and changed partial root settings/defaults passed functionally with five synthetic HTTP requests. The fresh unchanged process dispatched zero codec commands; the changed file dispatched two. The strict command approval audit still fails on #102. Source/artifact/tool identities: `examples/native-project/configuration-20261111.json`. The JSON representation observation is recorded separately in `examples/native-project/json-object-access-20261111.json`; it is not reported as a compiler bug.
- `python3 -B tests/native_git_probe.py`: the public native launcher opened a private synthetic project whose path contains spaces and Unicode. Staged diff, selected-path staging/commit, log and branch listing returned actual results to native inference. A second user turn and a new process restored the same conversation without new commands. Seven synthetic HTTP requests and five separately reviewed native commands; private state and unique trace directories remained `0700`. Functionality passed, while the unchanged #102 approval audit failed and the probe exited one. Evidence: `examples/native-project/git-and-launcher-20261111.json`. This prepared-index tool-coverage task does not replace or subdivide the complete workflow acceptance below.
- Current full positive acceptance attempt: `python3 -B tests/native_end_to_end_probe.py`, recorded in `examples/native-project/end-to-end-0121-20261111.json`. Actual native read, approved file edit, successful foreground check, Git status/diff/init/branch/switch all returned results to native inference. The complete scenario **failed** at the runtime tool-round cap after nine local synthetic model requests and seven approvals. Commit/log/branch listing, final task answer, next user turn, normal exit and new-process restoration were not reached in this scenario. No task splitting or replacement dispatcher is used.
- Minimal reproduction and published upstream report: `examples/repros/command-root-cwd-0.12.0`, https://github.com/etas-project/etas-core/issues/62. The fix is included in official 0.12.1 and actual region-root commands now execute. No cwd substitution, Python dispatch or local Host/compiler patch is used.

## Remaining scope

1. The original full workflow and all eight Git tools now pass on 0.13.0. #79/#101/#102 no longer block the executed scopes; historical failures stay in their original evidence files.
2. Native job state and complete saved output are durable, and actual process I/O/stop pass within one live Host. Client restart and project switching now retain that Host, including a pending real approval across client detach. Live background processes cannot yet be reconnected after destruction of the Etas Host. The upstream implementation keeps its registry in memory; start/read/write/stop use pipes, with no PTY request parameter. `COMMAND_LIFECYCLE_DEPENDENCY.md` distinguishes accepted client/project lifetime from the failed fresh-Host scope.
3. The native entry now owns project selection, recent projects, conversation/navigation/configuration/check commands, terminal commands and Git shortcuts. The shipping Python controller is still the default pending the remaining lifetime and acceptance gates; default cutover is not claimed.
4. The positive client-detach scenario now pauses at a real native command approval, reconnects the same Host and lets the user approve that unchanged request, then completes original-job I/O and stop. Real export interruption before write approval, fresh-Host unknown-outcome resolution, an explicitly approved new export and historical-only metadata import also pass. Prior file rollback, import resumption and saved-result finalization evidence remains scoped to its actual executed windows; these results do not prove every post-write/crash window. Historical jobs/imports/approvals never become active authority simply by importing a conversation.
5. Runtime model token annotations remain static, so arbitrary per-call output limits are still an upstream API dependency. `command_timeout` remains retained configuration rather than an enforced per-command timer. Context admission and the ledger report configured allowances/text estimates, not measured provider billing. The new large-history acceptance is not an actual 1M-token provider test.
   Automatic source compaction currently runs before entering an inference. Context growth inside one long native tool loop does not yet trigger source re-projection. Complete that behavior before default cutover; the larger cumulative allowance does not increase the provider's context window.
6. Switch the default entry only when the complete native product can replace the existing workflow. The opt-in environment launcher already executes Etas directly; Python remains outside its business state machine. Do not substitute the old Python job manager for the missing durable native Host and then declare migration complete.

## Native background processes

`processes.es` owns saved job metadata, per-conversation ownership, exact operation previews, command attempts, result publication and native output storage. The registered tools are:

| Tool | Parameters / return | Native effect / approval |
|---|---|---|
| `start_job` | `program`, `arguments`; `Job {id, session, program, arguments, handle, phase}` | `Command.start<DefaultCommandSandbox>`; exact argv and native approval |
| `read_job` | `job`, `max_bytes: usize`; `JobEvent` | Fresh `Command.reconnect` and `Command.read` approvals; waits for output or termination |
| `write_job` | `job`, `input`; `{job, operation, status}` | Fresh reconnect and `Command.write` approvals; exact UTF-8 input, no added newline |
| `close_job_input` | `job`; `{job, operation, status}` | Fresh reconnect and `Command.write` approvals; closes stdin |
| `stop_job` | `job`; `JobEvent` | Fresh reconnect and `Command.stop` approvals; actual Host terminal event |
| `list_jobs` | no arguments; `Array<Job>` | Native Memory; phases are last observations, not current liveness |
| `job_output` | `job`; `Array<JobEvent>` | Native Memory/history; reads saved events without consuming Host output |

`JobEvent` contains the job ID, input-event reference, phase (`output`, `exited`, `stopped`), `Option<i32>` exit status, display stdout/stderr and original byte arrays. Original bytes remain intact even if a bounded read splits a UTF-8 sequence; display text uses replacement decoding. Output is saved in the native process Memory region and conversation archive. Imports preserve historical event data without activating old process handles. An interrupted Host/read publication may have an uncertain result; metadata does not manufacture completion and the request is not replayed.

The native command loop also supports:

```text
/exec ["/usr/bin/git","status","--short"]
/spawn ["/usr/bin/python3","-u","-c","import sys; print('ready',flush=True); print(sys.stdin.readline(),flush=True)"]
/jobs
/poll JOB 65536
/send JOB "hello\n"
/close-input JOB
/stop JOB
/job-output JOB
```

`/exec` and `/spawn` take JSON argv arrays rather than interpreting a shell command line; `/send` takes a JSON string and adds no newline. `/poll` consumes the next Host output event and waits if no output or terminal status is available. Use `/job-output` to revisit retained output. Native Host unread-output limits still apply. A stopped job has no invented exit code. Saved output restores after exit; live process reconnection across a fresh Host is explicitly not accepted.

## Native project selection evidence

`projects.es` owns the native recent-project store, folder/number input and next-project choice. It writes only the chosen mount path into the worker's `LaunchRoot` control directory after a complete path preview and native filesystem approval. For interactive `/open`, the source loop continues waiting in the same project. The transport consumes the explicit mount request and detaches that terminal; the shell checks/canonicalizes the folder and attaches its existing endpoint or starts a new one. All conversation selection remains in Etas. No Python controller, model-action parser or external business-store reader takes part. The startup-only `--open` chooser returns normally after selection; it has no live tool jobs to retain.

`python3 -B tests/native_projects_probe.py` passed two distinct project mounts (spaces and Unicode), file reads proving the actual root changed, native recent-project numeric selection, restoration of each project's separate title/history, and `--open` startup selection. Five actual Etas Host invocations, three reviewed native control-file writes, zero command dispatches and zero model requests. File contents stayed unchanged. Current identities and a repeat of the original complete workflow after the new mount control are in `examples/native-project/projects-0130-20261111.json`.

## Native Git commands and foreground recovery

The `/git` command route calls the same typed native Git tools as model inference, using the selected conversation's history and per-command Host approval. No shell lexer or Python dispatcher selects its operation. Native forms are `/git status`, `/git diff [--staged] [JSON_PATHS]`, `/git log [COUNT]`, `/git branches`, `/git init`, `/git branch NAME`, `/git switch NAME`, and `/git commit {"message":"...","paths":["file"]}`. Omitted diff paths mean the whole diff; an empty commit path array uses the already staged index.

A positive native CLI task inspected a staged diff, committed the selected path, inspected its actual log/branches, and verified the real clean repository with two commits: six individually approved commands and zero model requests. The existing real Ctrl-C/new-process foreground-recovery scenario also passes the formerly failing approval audit on 0.13.0: one original command, two synthetic model requests, zero replay/recovery command dispatches and explicit unknown-outcome reconciliation. These scopes are recorded in `examples/native-project/commands-and-recovery-0130-20261111.json`.

## Cumulative inference allowance

Upstream `ContextTokens` sets the run-owned token budget, and the driver settles each model response's input plus output usage against it. It is not the provider's per-request context window. Nomo now gives the complete coding inference/tool loop 536,870,912 cumulative tokens while preserving `Tokens(131072)` as the per-request output cap. The estimated context projection remains at most 1,048,576 tokens. Raising the tool-round setting does not raise this separate static cumulative allowance.

`/config` exposes `inference_token_allowance`, `summary_token_allowance`, `runtime_output_tokens` and the estimated effective window. The historical ledger schema stays unchanged: `generation_allowance` sums the root coding/summary output caps when attempts begin. It is neither measured output nor a sum of every HTTP request's cap. Provider usage is charged by the runtime but is not currently exposed as a native source billing ledger.

The original full-workflow scenario passes with simulated provider usage of 100,000 input plus 20 output tokens per response. The first coding inference uses 13 HTTP responses and reports 1,300,260 cumulative tokens, exceeding the old 1,048,576 allowance. All 15 HTTP requests, including the later conversation turn and fresh-process restore, still specify `max_tokens=131072`. Configuration and cross-process cache checks pass with the new status fields. This is synthetic accounting evidence, not actual provider capacity or billing. Exact sources/artifacts: `examples/native-project/inference-budget-0130-20261111.json`.

The current [native runtime model loop](https://github.com/etas-project/etas-interpreter/blob/7422fb134d2606cc28b7af9c69e98668ba5411c0/crates/etas_interpreter/src/eval/machine/model.rs) appends assistant/tool messages and yields its pending request again. Nomo's `RollingContext` is invoked by `entry.ask` before `NativeCoding.run`; it does not replace that running frame's messages. The passed large-history test covers before-inference compaction. It does not establish compaction within a long inference. Finishing this needs supported round-level projection or an Etas-owned model/tool loop preserving typed calls, call IDs, authority and durable attempt ownership; automatic replay after an error is not a substitute.

## Source raw-response blocker for round-level control

Official 0.13.1 now fixes #104. The same positive source probe makes one synthetic model request and returns the builtin response, then prints `RAW_RESPONSE_NOT_JSON_PROJECTABLE`: its optional public `Message.cast<JsonValue>` returns `None`. The pinned `std.agent.schema` module declares an opaque response without source field accessors, and the interpreter's public Host projection does not encode that runtime value. This observation is an API limitation, not a claim that unsupported JSON projection is a compiler bug. No private checkpoint/debug decoder is substituted. A round-level context hook, or a complete public raw-response/tool-dispatch/message-construction contract, is still needed for in-loop compaction through this route.

The installed official 0.13.1 graph, preserved 0.13.0 verification, positive raw-response probe and repeat of the complete native read/edit/check/Git/chat/fresh-process restore are recorded in `examples/native-project/compiler-0131-20261111.json`. The default-entry compatibility run is explicitly separate from native migration evidence. The following paragraph records the original 0.13.0 failure historically.

A standalone 0.13.0 source probe declares a worker returning the builtin `std.agent.schema.ModelResponse` with one registered pure tool. It fails before any model Host request: the nominal standard response is sent to typed host-schema lowering and rejected for having no representation. The interpreter's raw-response classifier only checks `Type::Named`, while the actual error comes from the `Type::Nominal` branch. This is reported as [etas-interpreter#104](https://github.com/etas-project/etas-interpreter/issues/104); the suspected classification cause is distinguished from the directly observed failed source run.

The executed dependency-free reproduction and public payload are in `examples/repros/model-response-0.13.0/`, with binary/source/trace identity in `examples/native-project/model-response-0130-20261111.json`. Zero model requests were sent. The trailing optional JSON projection was never reached and is not claimed to work. No custom type alias, broad raw-decode override, local compiler patch or replacement Python controller is installed. A supported raw response contract is needed before pursuing an Etas-owned per-round loop through this route; fixing this classifier alone will not establish complete in-loop compaction.


## Mutation-service injection candidate, 2026-11-27

The complete candidate replaces outward ChangeOperations forwarding with a consumer-owned MutationService, shares one implementation between terminal and model, and preserves the existing edit/undo/recovery policy, approval path, trace restrictions and ordinary tool arguments. It is **unselected**: normal official 0.24.6 checking rejects Inject selectors and reports captured callable facts. Field/member-tool alternatives also lack complete checked method/capture evidence. These observations are retained separately; no shared root cause is established.

A standalone positive program with only the official standard library independently reproduces UnknownEffectTag at Inject<? ~ Changes> and escaped std.effects.Inject.get despite a matching provider. Source check only, exit 1 in 0.155 s; no inference or other runtime action executed. Report: [frontend #105](https://github.com/etas-project/etas-frontend/issues/105). This does not certify the candidate or close the older JSON #121, model-tool Handler #123, generic capture #103, migration or default-entry gates. The selected product source remains byte-identical to the previously accepted 0.24.6 revision. The candidate passes apply preflight against that baseline.

[Complete candidate and diagnostics](examples/native-project/candidates/mutation-service-injection-0246.json); [independent positive reproduction](examples/repros/injected-tools-0246/src/app/main.es).


## Harness preparation acceptance continuation, 2026-11-27

The existing preparation fixture now consumes application WorkRequest and prepare_with directly, observes HarnessWorkStage in the test Handler, and uses the current finite-array loop/implicit arm result syntax. Its original context, child outcome, original-file observation, edit precharge and pending-proposal assertions remain. The original positive_prepare entry passes on official 0.24.6: all 94 transitive sources check in 3.277 s, runtime completes in 6.154 s with nine paired successful Console requests and no model, filesystem, Memory, command or approval action. No negative cases run.

The identical 94 sources with the existing production HistoryStages entry fail entry preparation in 4.996 s: MissingCheckedFact, checked record slot 0 does not hold field task, at history_native_stages.es:103. There are zero HTTP and Host requests; planned six synthetic responses/one read are unexecuted. The production probe retains its original assertions and fails visibly. Two initial owned profile/entry-selector launch mistakes stopped with zero HTTP and are retained separately. This compiler observation is reported as [interpreter #124](https://github.com/etas-project/etas-interpreter/issues/124); no shared cause with prior issues is established. DIP-07 production acceptance and the full default cutover remain open.

[Exact controlled/production scopes and source hashes](examples/native-project/harness-prepare-ioc-0246-20261127.json). The shipping/native product sources and their selected toolchain are unchanged in this continuation.


## Shipping edit/job source preservation, 2026-11-27

Project-database migration now also retains the shipping `edits/` and `jobs/` trees in the destination `input/`, alongside the SQL and project registry backups. This includes embedded before/after edit snapshots, original job status, raw binary output and diagnostics. The filesystem transfer reuses the native-snapshot copier, preserving modes, nanosecond timestamps and link topology. `input/project-files.json` identifies copied files by size/hash and explicitly records that no native journal/job import occurred. The migration receipt and completion text distinguish conversation/catalogue conversion from this source backup.

The source must be quiescent: finish or stop old background jobs as well as the old Nomo before migration. Python jobs are workspace-owned, whereas editor journals carry a session; this change retains those original facts and supplies no native handles or invented session ownership. Native undo/job restoration and older bounded-session migration remain required before default cutover.

One positive source-adapter scenario uses the actual shipping BatchEditor and a completed ProcessService job, including a NUL/non-UTF-8 PTY output byte. All four files (1,143 bytes) are preserved exactly; modes/nanosecond mtimes/link groups match, and source SQL/registry/auxiliary trees/project files remain unchanged. The standard project packet shape is unchanged. No native JSON migration retry, compiler build, real model call or negative matrix runs. [Exact source-backup scope](examples/native-project/project-files-backup-20261127.json). This is prerequisite data preservation, not accepted native journal/job migration or full DIP-13 completion.

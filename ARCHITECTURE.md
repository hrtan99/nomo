# Source boundaries

The default `scripts/nomo` launcher runs the Etas application. `nomo-native` is
an alias for that entry. Python supplies Docker/terminal transport, compiler
tooling, test fixtures and explicit old-state extraction; it does not run the
current conversation, model loop, project tools or file-edit workflow.

This document describes the selected 112-module source tree. Dated receipts
under `examples/native-project/` describe their own historical revisions.

```text
src/nomo/
  domain/         Business values, enums, validation and pure transitions
  application/    Use cases and consumer-owned spec/effect contracts
  adapters/       CLI, model, storage, filesystem and process implementations
  bootstrap/      Concrete selection, construction and Handler composition
  main.es         Fixed flow entry points and OS-failure boundary
```

There are 29 domain, 29 application, 50 adapter, three bootstrap modules and one
fixed entry, including seven retained v4 prototype modules. Harness application
flows occupy `ports/read/chat/text/work.es`; CLI has 17 files, model adapters
seven, and bootstrap `main/harness/work.es`.

## Dependency direction

Application modules import domain values and application contracts; they do not
import adapters or bootstrap. Domain modules do not import application, adapters
or bootstrap, perform effects, or define concrete Memory regions. Adapters
implement their consumers' contracts. Bootstrap selects implementations.

`config/architecture.json` and `scripts/check-architecture.py` enforce module/path
agreement, imports, cycles, domain purity, layer direction and the explicit
strategy bindings allowed in the two older Harness assembly modules. The native
`bootstrap/main.es` constructs dependencies and installs Handlers; concrete
storage, model and IO implementations remain in adapters.

| Capability | Consumer contract and use case | Implementation and assembly |
| --- | --- | --- |
| Conversation/history | `application/conversation/ports.es`, `session.es`, `interactive.es` | `adapters/storage/conversations.es`, `bootstrap/main.es` |
| Configuration/files/instructions | `application/workspace/ports.es`, `service.es` | `adapters/filesystem/workspace.es`, `adapters/codec.es`, process configuration adapter |
| Commands and pipe jobs | `application/execution/ports.es`, `commands.es`, `jobs.es` | `adapters/process/`, `adapters/storage/jobs.es` |
| Reviewed mutations | `application/editing/ports.es`, `changes.es`, `workflow.es` | Filesystem editing, storage journals and CLI output adapters |
| Transfer/migration | `application/transfer/ports.es`, `service.es`, `migration.es` | Filesystem migration and storage migration adapters |

## Construction and effects

`ConversationService` lives in `application/conversation/ports.es`.
`TerminalApplication` in `interactive.es` consumes it; `Conversation` in
`session.es` supplies the orchestration. History, attempts, instructions, saved
jobs, models, context projection, configuration and output are constructed by
`bootstrap/main.es`. One `NativeHistory` supplies its distinct storage roles.
`NativeJobs` directly implements `SavedJobsReader`; no forwarding context record
is needed. `SessionContext` and `SettingsContext` live in `application/scope.es`.

`ConfigurationLoader` in `application/workspace/service.es` consumes source,
codec, converter and cache specs. `ProjectInstructionFiles` supplies both rooted
instruction files and the context reader. `ConsoleLines` supplies conversation,
mutation and process-preview output roles. Pure record construction stays at its
call site; factories remain where they resolve injection or execution scopes.

`spec` declares the capabilities of a dependency. An effect declares an operation
requested during execution. A Handler interprets that request through selected
implementations. Injection supplies dependency values; it does not remove the
runtime boundaries for Memory, model calls, filesystem or process effects.
Application command/process/mutation/workspace Handlers preserve those boundaries.

## Persistence and wire values

Stored records now belong to their domain modules; concrete Memory schemas and
bindings belong to storage adapters. Region markers are collected in
`application/resources.es`, and `etas.toml` selects their filesystem roots.
The 52 old compatibility identity files and `architecture-compatibility.json`
are removed. There are no old-path forwarding leaves in the selected layout.

Internal execution, editing, conversation and Harness discriminants use domain
enums or payload variants. Boundary codecs preserve existing JSON spellings;
open event-role labels remain strings. Moving stored nominal declarations or
changing stored field types changes schema identity, so old data uses explicit
migration into a fresh directory. See [current migration instructions](README.md)
and the [consolidation](examples/native-project/compatibility-removal-20261128.json)
and [string-state](examples/native-project/string-state-refactor-20261128.json)
receipts. Saved records alone do not establish a live handle or reinstate historical approval.

## Process ownership and the managed-terminal candidate

The Host is the running Etas execution with its configured model, filesystem,
command and storage backends. Its process registry is live Host state. The
resident Docker transport retains that Etas process across terminal detach and
project switching; attaching to the same container is different from starting a
fresh Etas process and reading saved history.

Selected jobs use `ProcessControl<Live>` with the native `CommandHandle` adapter,
pipe stdout/stderr and explicit stdin closing. Saved metadata records historical
observations; a fresh Host does not regain the prior Host's live capabilities.

The selected SDK is official CLI 0.25.0 / std 0.11.0. Its unchanged managed-PTY
example passes. Nomo's `TerminalControl`, sole-cursor collector, merged-byte
archive and user/model terminal routes exist only in the retained **unselected**
[candidate](examples/native-project/candidates/managed-terminal-concrete-owner-0250.md).
They have not passed Nomo runtime acceptance. The original full capture consumer
still fails source checking; concrete owner composition also reached the 4 GiB
compilation limit. These are distinct observations, with no isolated shared cause.

The verified PTY API has no `id`, `reconnect` or `close_stdin`. A future selected
adapter must retain handles in its live owner scope, preserve merged raw bytes
and Code/Signal exits, and expose archived history after owner loss without
claiming reconnection. Model/user readers must not compete with the native cursor.

The original long coding consumer also still fails the coupled cumulative/context/
provider-output token limits. Pre-inference compaction exists; in-tool-loop
compaction is not implemented. SDK availability and compilation of the selected
baseline do not establish PTY or release acceptance. [Delivery status and exact
next gates](examples/native-project/managed-terminal-delivery-20261128.md).

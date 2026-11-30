# Nomo

Nomo is a project coding agent implemented in [Etas](https://github.com/etas-project/etas).
The default entry runs the Etas application: conversation selection, history,
context projection, model tools, reviewed edits, Git and process operations are
owned by Etas modules. `scripts/nomo-native` is an alias for the same entry.

The [Etas Nocturne TUI](gui/README.md) opens real project conversations:
`./gui/run ~/Projects/nomo-test`. The left rail switches projects and sessions, and the conversation opens
with its saved user and assistant turns. Ctrl+O opens projects, Ctrl+S opens
sessions, Ctrl+N starts a chat and Tab opens the agent topology. Mouse clicks select
projects, sessions and models. Scroll replies with the wheel or trackpad. Drag across
text and release to copy it. A Thinking
indicator and elapsed duration show progress while a turn runs.
`./gui/run --demo` previews the same workbench with sample conversations.
The GUI and application use the same official Etas 0.27.5 / std 0.12.2 SDK.
Both compile an application image once and use `etas exec` on subsequent launches.

## Start a project

Use the existing Docker image and installed official **Etas 0.27.5 / std 0.12.2**.
After upgrading, `/quit` any old resident Host before starting the updated
application; detaching keeps its old code and SDK alive. Earlier SDKs remain
installed. Managed PTY commands are part of the ordinary entry; the SDK fixes
model invocation inside the task owner.
[Current SDK and terminal status](NATIVE_MIGRATION.md).

Set `MINIMAX_API_KEY` in your shell, then open an existing project directory:

```sh
mkdir -p ~/Projects/nomo-test
./scripts/nomo ~/Projects/nomo-test
./scripts/nomo --open                 # recent-project chooser
./scripts/nomo --sessions --all       # saved conversations
./scripts/nomo ~/Projects/nomo-test --resume
./scripts/nomo ~/Projects/nomo-test --id native-0 --history
./scripts/nomo --help
```

Custom providers use `NOMO_MODEL_API_KEY_FILE` or `NOMO_MODEL_API_KEY` together
with `NOMO_MODEL_BASE_URL` and `NOMO_MODEL_NAME`. The same configuration works
in the CLI and TUI. See the [Ark Coding Plan example](gui/README.md).

For example, enter:

> 在这个项目中新建 index.html，制作一个鹈鹕骑自行车的响应式网页。HTML、CSS、JS 放在同一个文件，使用内联 SVG，车轮和脚踏板运动，有暂停/继续按钮，不使用外部依赖。完成后做必要检查。

Review the displayed changes or commands and answer the approval prompts.
`/undo` restores an applied batch. `/help` lists current commands.

## Conversations and tools

Project selection: `/open [FOLDER]`, `/projects`, `/new [TITLE]`, `/sessions [all]`,
`/resume [ID]`. Files: `/tree [PATH]`, `/glob PATTERN`, `/search REGEX`, `/read FILE`.
The model can also create/edit files and apply multi-file batches after approval.

History: `/history [TEXT]`, `/page EVENT`, `/rename TITLE`, `/fork [EVENT]`,
`/export FILE`, `/import FILE`. Complete history remains in SQLite; `/compact`
creates a separate model-context summary. `/runs` lists recorded operations;
`/resolve-run ID NOTE` explicitly records resolution of an unknown result.

Commands use JSON arrays, preserving argument boundaries:

```text
/exec ["/usr/bin/git", "status", "--short"]
/spawn ["/bin/sh", "-c", "printf 'ready\n'; read reply; printf '%s\n' \"$reply\""]
/jobs
/poll JOB_ID 65536
/send JOB_ID "hello\n"
/close-input JOB_ID
/stop JOB_ID
/job-output JOB_ID
```

Git: `/git status`, `/git diff`, `/git log`, `/git branches`, `/git init`,
`/git branch NAME`, `/git switch NAME`. `/help` documents commit arguments.
`/spawn` remains a pipe job. Use `/terminal` for programs requiring a TTY:

```text
/terminal start ["/bin/sh", "-c", "printf 'ready\n'; read reply; printf '%s\n' \"$reply\""]
/terminal list
/terminal read TERMINAL_ID
/terminal write TERMINAL_ID "hello\n"
/terminal resize TERMINAL_ID 120 40
/terminal stop TERMINAL_ID
/terminal output TERMINAL_ID
```

Each terminal has one background collector and a durable merged output stream.
Start, input, resize and stop retain native approval; reading saved output does
not consume a live cursor. Models have equivalent terminal tools.
[Current PTY evidence](examples/native-project/managed-terminal-0264.json).

Ctrl+O then Ctrl+Q detaches the terminal while the project's Etas Host stays
running. Run the same project command without startup options to reconnect.
`/open FOLDER` retains the previous project's Host; `/quit` shuts down the current
Host. Reopening a fresh Host restores recorded process facts, but cannot reconnect
the old Host's live process handles. Managed terminals continuously archive
observed output while the Host lives. After exit, the archive remains readable;
a fresh Host does not reconnect or restart the old terminal.

## Configuration and saved state

Root and nested `AGENTS.md` files supply scoped project instructions. Optional
`.nomo.toml`:

```toml
[project]
context_window = 1000000
max_output_tokens = 131072
compact_ratio = 0.75
keep_messages = 12
command_timeout = 600
ignore = ["generated/**"]
instructions = ["Keep changes focused and use the existing project style."]
check = ["python3", "-m", "unittest"]
```

`/config` shows selected settings; `/check` runs the configured command. Context
compaction runs before model inference; compaction within an active tool loop is
not implemented. Independent cumulative/context/provider-output token controls
remain an [upstream limitation](https://github.com/etas-project/etas-interpreter/issues/125),
reproduced by the [unchanged full scenario on 0.25.0](examples/native-project/limits-0250-20261128.json).
A configured context window does not establish actual 1M-token capacity.

Native state defaults to `~/.local/state/nomo/native/conversations.sqlite3`.
`NOMO_NATIVE_STATE` selects an exact native state directory. `NOMO_STATE_DIR`
selects its parent (`$NOMO_STATE_DIR/native`); `XDG_STATE_HOME` is also supported.
`NOMO_NATIVE_TRACE_ROOT` selects the trace directory. Existing Python project
SQLite files and bounded-session files remain untouched; the new entry does not
open or silently convert those formats.

Use the explicit migration command for an old project database:

```sh
./scripts/nomo-migrate-native --from project /absolute/old/project.sqlite3 /absolute/new-directory
# After migration reports completion:
NOMO_NATIVE_STATE=/absolute/new-directory/state ./scripts/nomo /absolute/project
```

The migration preserves source backups and historical facts. Earlier bounded-session
formats are separate from current native history and are not automatically converted.
Their old Python entry/recovery scripts have been removed; existing data files remain.
See [migration evidence and remaining work](NATIVE_MIGRATION.md).
The default switch does not mean all thirteen architecture tasks are accepted.

Source modules now follow capability boundaries within `domain`, `application`,
`adapters` and `bootstrap`: Harness controllers occupy five files, CLI families
seventeen, model adapters seven, and assembly three. The completed layout has
112 files, including seven retained v4 prototype
modules. The 52 old compatibility files and their pinned manifest are removed;
resource markers live in `application/resources.es`. Prototypes remain outside
`nomo.main`'s import graph. `config/architecture.json` enforces the current layers,
import resolution, cycles and assembly policy.

Execution, editing, conversation and Harness state now use domain-owned enums
and payload variants. Parsed requests and check results carry typed values through
ports and handlers; JSON codecs preserve the existing external spellings. Check
failure codes are numeric internally. Native/imported event roles remain open
labels and are retained verbatim.

Changing stored field types changes their official Memory schema identity. Stop
the old Nomo and its background jobs, then migrate into a new directory. For the
112-file version before this enum/ADT change (through `60dc3a9`), use:

```sh
./scripts/nomo-migrate-native --from native-string-state /absolute/old/conversations.sqlite3 /absolute/new-directory
# After migration reports completion:
NOMO_NATIVE_STATE=/absolute/new-directory/state ./scripts/nomo /absolute/project
```

For the earlier version before directory consolidation, use `--from native-02413`
instead. These format names identify Nomo's stored type layout, not the installed
compiler version.

The migration reads with the original types, converts directly to the new types,
and uses the official new codec and Memory writes. It retains all records,
budgets, reservations, unknown outcomes and linked IDs, plus the original database
and receipts. Editor/job filesystem objects are copied with their metadata.
Historical binding and opaque version strings stay historical; fresh destination
versions are observed through new writes. Pending work requires fresh root/version
observations and approval rather than replaying an old approval or command.
The original live state and selectors remain unchanged until you select the new
state directory yourself. The frozen old reader is an explicit one-time migration
entry under `tests/fixtures/state_relocation`, outside the product graph.

See the [consolidation receipt](examples/native-project/file-consolidation-20261128.json),
[compatibility removal receipt](examples/native-project/compatibility-removal-20261128.json),
[string-state refactor receipt](examples/native-project/string-state-refactor-20261128.json),
and [old-writer/new-reader probe](tests/string_state_probe.py).

## Development

Docker with Compose, Git and Python 3.11+ are needed for the local Docker-terminal
transport, compiler tooling, tests and one-time SQLite migration. Python no longer
runs the default project's model, conversation, tool, file-edit or Git controller.
The old bounded-session Python launch/recovery chain and its model retry proxy are
removed. Etas owns current history persistence and recovery. Historical format producers used only by migration probes live in
[tests/fixtures/legacy_project](tests/fixtures/legacy_project/README.md).

```sh
./scripts/container-build.sh
./scripts/etas-0275-official-container.sh prepare
./scripts/etas-0275-official-container.sh build
./scripts/etas-0275-official-container.sh verify
python3 -B scripts/check-architecture.py
python3 -B tests/file_consolidation_probe.py
python3 -B tests/native_worker_probe.py
```

`scripts/` keeps the current entry and tooling:

- `nomo`, `nomo-native`: the single application entry and its alias.
- `nomo-application`: shared `compile` / `exec` launcher for CLI, TUI and previews.
- `container-{build,shell,smoke}.sh`, `nomo-native-tools.sh`: environment setup.
- `etas-*official*`: current SDK preparation/verification and retained migration SDKs.
- `nomo-migrate-native`, `nomo_migration.py`: explicit saved-state migration.
- `check-architecture.py`, `count-sloc.py`, `lib/etas_source.py`: code checks.
- The remaining transport, gateway and fixture helpers serve the current entry or development probes.

After a toolchain upgrade is accepted, retire its superseded wrappers instead of
accumulating another version matrix. Historical verification scripts are available
in Git history.

Runtime credentials, saved databases and generated evidence are excluded from releases.

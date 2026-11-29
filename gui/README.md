# Nomo GUI — Nocturne

Nocturne is an independent Etas terminal interface for real Nomo conversations.
It opens a project, sends prompts, displays the application's output and forwards
manual answers to its existing approval and conversation-selection prompts.
Conversation state remains in Nomo's existing native SQLite store.

Startup retains Etas compilation artifacts across launches, project switches and
model switches. Both the frontend cache and the SDK's checked-run cache live in
`${XDG_CACHE_HOME:-~/.cache}/nomo/etas-0.26.4`; set `NOMO_GUI_CACHE_DIR` to relocate
them. The SDK validates source and toolchain identities before reuse. The first
launch after a source/toolchain change still prepares the interface. Etas 0.26.4
can reuse the GUI's checked program, but excludes reachable frozen agent calls
from its full run-entry cache. The native engine therefore still repeats its
compiler preparation; this is separate from reading conversation history.
This remaining limitation is tracked in [etas-frontend#107](https://github.com/etas-project/etas-frontend/issues/107).
These artifacts are separate from conversation state. For diagnostics,
`NOMO_GUI_COMPILE_CACHE=off` disables reuse.

![Nomo project and session workbench](workspace-preview.png)

## Start

From the repository root, with Docker running, `jq` available and model credentials configured:

```sh
./gui/run ~/Projects/nomo-test
./gui/run ~/Projects/nomo-test --resume
./gui/run ~/Projects/nomo-test --id native-0
```

`MINIMAX_API_KEY` selects the existing default route. A custom OpenAI-compatible
service uses `NOMO_MODEL_API_KEY_FILE` or `NOMO_MODEL_API_KEY`, plus
`NOMO_MODEL_BASE_URL` and `NOMO_MODEL_NAME`. The key file contains the key itself.
For the verified Ark Coding Plan setup, use the selected model and service URL
with a local key file.

```sh
NOMO_MODEL_API_KEY_FILE="$HOME/API/ark" \
NOMO_MODEL_BASE_URL=https://ark.cn-beijing.volces.com/api/coding/v3 \
NOMO_MODEL_NAME=doubao-seed-2.1-lite \
./gui/run ~/Projects/nomo-test
```

The [official Ark configuration guide](https://docs.volcengine.com/docs/ark/coding-plan-personal-ai-other-tools?lang=en)
documents the Coding Plan OpenAI-compatible URL.

The workspace opens with the current project, its sessions and the selected conversation.
It fits **64 columns × 18 rows**. At 100 columns the navigation rail expands.
Tab opens the topology, which uses a compact layout in smaller windows.
The interface fills the terminal grid: header and footer meet the first and last
rows, and panel dividers and input use the available width. Spacing is inside
panels, without an outer frame margin. Resizing updates both the interface and
the child PTY.

Both the demo and real sessions use automatic colors. The canvas inherits the
terminal profile’s background, including when the window is transparent. Nomo
reads the background color with OSC 11 and picks light or dark text, card
surfaces and animated link colors. A responding terminal is queried again while
open, so changing its profile also updates the interface. Until a reply arrives,
Nomo uses terminal palette colors and reverse video for selection. Snapshots and
frame exports use that same fallback without querying the terminal.

The conversation shows saved **You** and **Nomo** turns when you open or resume
a session. Type a prompt in the bottom composer. Native approval prompts open
in the activity pane and wait for your answer. Model replies appear after the
turn completes.

The left rail shows the current **Model**. Press **Ctrl+P** to see the configured
service URL and choose a model, or enter another model ID enabled for that key.
Switching restarts the native application inside the same interface and restores
the current conversation and unsent draft. It sends no model request. The choice
applies until this GUI closes; the next launch uses `NOMO_MODEL_NAME` again.
Finish live background jobs and terminals before switching: native live handles
belong to the application Host being replaced; saved job records remain available.
Changing provider or API key is still configured with the launch environment.
Optionally set a comma-separated `NOMO_MODEL_CHOICES` list to populate the picker;
this is your configured list, not a claim that the provider enables those models.

Replies display their body with real line breaks and lists. Known nested text
envelopes from compatible providers are unwrapped, including when displaying
older saved replies. The original stored history remains unchanged on display.

Enter a prompt directly, for example:

```text
请查看这个项目，制作一个鹈鹕骑自行车的 HTML 网页，加入流畅的动画和响应式布局。先说明计划，需要修改文件时给我预览。
```

Nomo's existing slash commands work in the same input field:

```text
/help
/sessions
/resume
/history
/new
/rename 鹈鹕网页
/open
/quit
```

`/resume` opens the native conversation selector; enter its number or ID.
`/open` uses Nomo's project picker and restarts the interface in the chosen folder.
Read each approval in the activity pane, scroll back if necessary, and enter
its requested answer. The GUI never generates approval answers.

| Key | Action |
| --- | --- |
| Ctrl+O | Choose a recent project with ↑/↓ and Enter, or choose “Open folder by path” |
| Ctrl+S | Choose a saved conversation in this project. Esc cancels either picker |
| Ctrl+N | Start a new conversation in this project |
| Ctrl+P | Choose a model for the configured service; keep the conversation and draft |
| Ctrl+L | Toggle run activity, including command results and tool output |
| Ctrl+R | Inspect an unfinished model turn and explicitly close its record; the draft stays unsent |
| Enter | Send prompt or answer the current native input request |
| Shift+Enter | Insert a newline, when supported by the terminal's keyboard protocol |
| Bracketed paste | Keep multiline text as one draft when the terminal supplies paste markers; Enter submits it |
| Left / Right, Home / End | Move the draft caret; Unicode grapheme boundaries are preserved |
| Backspace / Delete, Ctrl+U | Edit the draft or clear it |
| Tab | Switch between conversation and topology |
| PageUp / PageDown | Scroll the conversation panel |
| Ctrl+C | Send an interrupt to the Nomo child process |
| Ctrl+Q | Quit; while work is running, interrupt the child and wait for it to exit |

A draft entered while Nomo is working stays in the input field; submit it after
`READY` appears. Long drafts scroll to keep the caret visible. Closing the GUI
ends this child Host; the launcher also stops its container on HUP/INT/TERM.
Reopening restores saved conversations, not a detached
running process. The existing CLI's detach/reconnect transport is separate.

If a previous model turn has no recorded completion, the status reads
`RECOVERY REQUIRED`. Ctrl+R shows the run ID and phase. Inspect `/runs` and the
activity pane before closing the record. Closing preserves its history and
unknown outcome. Your next prompt is submitted only when you press Enter again.
After a provider failure, the activity pane includes the HTTP status read from
the child process's native trace.

The real entry currently displays **one Nomo coding agent**. Its state follows
observed application input, approval and process completion. It does not invent
additional agents, dependencies, token rates or context usage. The topology
renderer accepts actual agents and links through `Dashboard` / `Event`; the
five-role graph below is explicitly a design demo.

## Animated demo and export

No model credentials are needed for the demo:

```sh
./gui/run --demo
./gui/run --demo --agent review
./gui/run --snapshot --columns 132 --rows 48
./gui/run --export-frames --frames 64 > /tmp/nomo-gui.frames
```

The offline demo opens sample projects and conversations. Ctrl+O and Ctrl+S use
the same pickers as the real session. Tab opens the graph, where arrows / j / k
select an agent and 1–9 jump to a node.
Space pauses, `?` shows help, and q / Esc / Ctrl+C exits. Keyboard input, animation,
window resizing and terminal restoration use the native Terminal API.

![Design demo rendered from Etas output](preview.gif)

This GIF contains 64 exported synthetic frames at an illustrative 80 ms interval.
It illustrates the design; native interaction is tested separately.

## Design and implementation

Nocturne uses copper for focus and jade for completion in both light and dark palettes.
The workbench rail shows the current folder and conversations. The main pane
shows the transcript or run activity. The topology view has its own agent index
and selected-agent details.
Working links carry short light trails, and working nodes breathe. Waiting and
complete nodes stay still. Motion never changes task facts or invents progress.

- `workspace.es`: project and session pickers, workspace frames and transcript state.
- `failure.es`: provider HTTP diagnostics from the current child's read-only native trace.
- `demo.es`: offline sample projects and conversations.
- `state.es`: typed presentation state and event updates.
- `theme.es`: terminal background detection and shared palettes.
- `view.es`: layout, Unicode column clipping, conversation wrapping and animation.
- `main.es`: native interactive demo and deterministic frame export.
- `live.es`: Terminal input and a single native PTY collector for Nomo output.

The renderer uses std 0.12 Unicode display-width and grapheme APIs. Animation ticks
come from `Terminal.read_event` timeouts, so no separate Clock handler is needed.
Input bursts are drained before rendering; the conversation view does not compute
an unused topology. Typing, caret movement, deletion and folder-path editing
repaint their input line. Conversation output, navigation, resizing and theme
changes repaint the relevant view. Demo selection reuses a neutral canvas and routed graph;
`select(scene, state, size, id)` is for selection-only updates, while changed data
or window size requires `compose`. PTY reads are never raced against timer cancellation.
`resource.scope` owns terminal/PTY cleanup; normal exit drains the collector.

The GUI and Nomo child use the same official **Etas 0.26.4 / std 0.12.2** SDK.
Exact revisions and binary/std fingerprints are in [sdk.json](sdk.json). Install
or verify the pinned SDK with:

```sh
./scripts/etas-0264-official-container.sh prepare
./scripts/etas-0264-official-container.sh build
./scripts/etas-0264-official-container.sh verify
```

The Docker volume retains earlier SDKs. The current binary is
`/home/nomo/.cargo/etas-0264-release/install/bin/etas`.

`gui/run`, `scripts/nomo` and `scripts/gui-terminal-transport` only launch and
configure processes. All interface and application behavior is Etas. Since native
PTY children start with an empty environment, the transport passes the selected
model environment through a mode-0600 file in the container's private `/tmp`
tmpfs for this GUI's lifetime, and keeps credentials out of argv,
Etas values, traces and persistent state. Model calls use the existing application
profile and approvals. The GUI host itself has no model configuration. Animation/input traces are disabled
by default; set `NOMO_GUI_TRACE=1` only when diagnosing the interface. The child
application retains its normal execution trace. Model switches archive the
previous child trace before starting a new native Host.

## Verification

[verification.json](verification.json) records the executed checks. Reproduce the
positive workflow with the installed SDKs and Docker image:

```sh
python3 tests/gui_terminal_probe.py demo
python3 tests/gui_terminal_probe.py live
python3 tests/gui_terminal_probe.py recovery  # provider HTTP 402 and explicit recovery
python3 tests/gui_terminal_probe.py models    # model switching and readable text envelopes
python3 tests/gui_terminal_probe.py startup   # uncached/cold/warm launch with two saved messages
python3 tests/gui_terminal_probe.py launcher   # /open approval and folder handoff
python3 tests/gui_terminal_probe.py interrupt  # launcher termination cleanup
```

The test driver uses real terminal handles. Both entries run without any mode
or keyboard capability replies. Demo mode exercises light and dark background
replies. Live mode checks themed conversation and topology views, and supplies
bracketed paste markers to verify decoding. `live` opens a synthetic project, reads a Unicode file, answers a native
command approval, selects a saved conversation, submits a multiline prompt to a
local synthetic HTTP provider, exits, and starts a new process to read the saved
history. Docker networking is disabled; no real provider credentials are read.
Python is test tooling, not a GUI runtime dependency.

See [the API integration status](UPSTREAM_TERMINAL_API.md) for terminal capability
negotiation and the retained managed-PTY evidence.

### Rendering performance

Live input previously redrew the full conversation after every key. In the same
80 × 24 launcher workflow, eight keys took 144–158 ms each and caused eight
screen clears. Updating only the input line reduced latency to 13–19 ms, with
zero screen clears. The bytes written for those keys fell from 12,653 to 640.
With about 12,000 characters of saved conversation at 132 × 48, typing measured
12–17 ms per key. A 1,205-character draft measured 110 ms for an additional key.
These are local PTY measurements through the launcher and
installed Etas runtime. The typing check also exercises cursor movement,
deletion and Unicode grapheme boundaries.

The original demo took 3.88–3.91 seconds to switch agents. In std 0.12,
`TextBuilder.build()` decodes every fragment into scalar values and reconstructs
the entire string; that accounted for about 2.81 seconds of one frame. A minimal
positive comparison produced identical 15,616-byte output in 2,019.50 ms with the
builder versus 1.28 ms with the runtime's string `+` operation. These are local
single-run evaluation timings, excluding compilation.

std 0.12.1 fixes the builder by sharing UTF-8 string fragments. Frames now use
`TextBuilder` again and keep the cached graph layout. The pre-upgrade layout fix
measured 74–87 ms through `gui/run --demo`; the 0.26.2 SDK measured **52–57 ms**
using the fixed builder. On 0.26.4, the native terminal workflow measures
**47–53 ms** and confirmed zero demo keyboard or mode probes in that run. Complete results are recorded
in [verification.json](verification.json). No mouse navigation was added.
[Upstream performance report](https://github.com/etas-project/etas-core/issues/72).

### Previous-screen restoration

Interactive mode requires the terminal's alternate screen. `q` in the demo and
Ctrl+Q in the real entry reset colors and close the native terminal, restoring
the caller's screen and terminal modes. Clear-screen operations occur only in
the alternate buffer; exported snapshots intentionally remain ordinary output.

Both entries use the official profile setting `probe = "vt"`: they send no DECRQM
or keyboard capability queries and pairs alternate-screen entry with restoration.
This targets terminals such as iTerm2 that support DEC 1049, starting on the
primary screen with a visible cursor. It removes the query bytes suspected in
the reported `ppp`; the exact iTerm2 rendering was not reproduced locally.

Etas 0.26.4 leaves optional bracketed-paste, focus and extended-keyboard modes
unconfirmed with this profile. Automatic enabling of those modes still needs
upstream support for terminals that omit query replies. The existing decoder
accepts bracketed paste and extended keys when supplied by the terminal.
Both profiles require the alternate screen before painting. The screen ownership
behavior is documented in
[upstream issue #73](https://github.com/etas-project/etas-core/issues/73).

The native launcher mounts the installed SDK volume as external. GUI containers
use Compose project `nomo-gui`; resident CLI workers use `nomo-native`. The two
entries share saved state and the SDK without treating each other's containers
as orphans.

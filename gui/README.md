# Nomo GUI — Nocturne

Nocturne is the TUI adapter of Nomo's application. One Etas program and one
Host run both the interface and the core. It opens projects and conversations,
sends prompts and displays saved replies. Conversation state remains in the
existing native SQLite store.

CLI, live TUI and demo entries use `scripts/nomo-application`: `etas compile`
validates the source, dependency and SDK fingerprint, then `etas exec` loads the
compiled image without frontend checking. Unchanged launches, project switches
and model switches reuse that image. Source or SDK changes rebuild it.

Images, compiler caches and the SDK's local trust receipts live in
`${XDG_CACHE_HOME:-~/.cache}/nomo/etas-0.27.6`. Set `NOMO_APPLICATION_CACHE_DIR`
to relocate this directory; `NOMO_GUI_CACHE_DIR` remains accepted. Runtime model
credentials, project bindings and approval settings are supplied to `exec`,
separately from the image. Conversation state stays in its existing directory.
Each live launch saves `compile.log`, `compile.profile.json`,
`exec.profile.json`, `runtime.stderr.log` and `trace.json` under the native trace directory.
Frontend caching defaults to `off`: 0.27.1's shared frontend cache failed when
preparing the CLI after the TUI, while a source check passed. Matching application
images still reuse without a frontend check; remove an entry's
`artifacts/FLOW.artifact` to rebuild it. `NOMO_GUI_COMPILE_CACHE` can override the
frontend cache setting for compiler diagnostics. The observation is reported in
[frontend #109](https://github.com/etas-project/etas-frontend/issues/109).

On the local ARM64 Docker setup, with the same two saved messages (isolated
container: 8 CPU / 4 GiB; actual launcher: 4 CPU / 4 GiB):

| Launch | First frame | Ready for input |
| --- | ---: | ---: |
| 0.26.4 source entry, inside container | 25.516 s | 26.517 s |
| 0.27.1 first compile + exec, inside container | 26.558 s | 30.162 s |
| 0.27.1 matching image, inside container | 1.207 s | 2.202 s |
| Actual `gui/run`, matching image, including Docker launch | 1.515 s | 2.453 s |

These are historical 0.27.1 observations, not measurements of the current SDK or averages. Initial compilation took
25.923 s; the matching-image check took 0.604 s and image loading took 0.219 s.
Neither `exec` run entered `frontend.check`. See [startup-0271.json](startup-0271.json)
for the retained evidence and exact scope. The image is about 16.65 MiB.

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

On the Beijing Coding Plan endpoint the picker includes all 13 model names
listed on November 28, 2026, plus the `glm-latest` alias and `ark-code-latest`
for the model selected in the Ark console. The Beijing platform endpoint
(`/api/v3`) has its own list of 18 text models with function calling. The
picker uses the configured endpoint's catalog locally. Access depends on
the key and service. [Coding Plan model names](https://console.volcengine.com/ark/region%3Acn-beijing/docs/coding-plan-personal-ai-other-tools)
and [platform model capabilities](https://console.volcengine.com/ark/region%3Acn-beijing/docs/model-list).

The workspace opens with the current project, its sessions and the selected conversation.
It fits **64 columns × 18 rows**. At 100 columns the navigation rail expands.
Tab opens the topology, which uses a compact layout in smaller windows.
The interface fills the terminal grid: header and footer meet the first and last
rows, and panel dividers and input use the available width. Spacing is inside
panels, without an outer frame margin. Resizing updates the interface in place.

Both the demo and real sessions use automatic colors. The canvas inherits the
terminal profile’s background, including when the window is transparent. Nomo
reads the background color with OSC 11 and picks light or dark text, card
surfaces and animated link colors. A responding terminal is queried again while
open, so changing its profile also updates the interface. Until a reply arrives,
Nomo uses terminal palette colors and reverse video for selection. Snapshots and
frame exports use that same fallback without querying the terminal.

The conversation shows saved **You** and **Nomo** turns when you open or resume
a session. Type a prompt in the bottom composer. An operation that requires approval opens
an **Approval requested** panel above the answer field. The operation, policy reason and instructions stay above the cursor. Review the operation, then type
`yes` or `no` and press Enter at the native prompt. Long previews use Enter or Page Down
to advance, Page Up to go back and Esc to jump to the answer. Etas reads the answer directly.
Declining a model switch, foreground command, atomic file write or export shows **Approval declined** in the conversation. A session or project question also has its own answer field. Answering restores the message draft and caret.

The **Model** button above the prompt shows this conversation’s model. Click it, press **Ctrl+P**, or type
`/model` to open the picker. Type part of a name to filter, then press **Enter**
or click a row to select it. For a private endpoint or a new model, type the
full ID and choose **Enter another model ID** to confirm it.
The launcher reserves Ctrl+P for Nomo by setting Docker's detach key to Ctrl+]
for this launch; it leaves your global Docker configuration unchanged.
Switching closes the current application and relaunches the same unified entry,
restoring the conversation and unsent draft. This controlled restart uses the
native launch approval. Nomo saves the choice for this conversation and service.
Other conversations keep their own selections. Opening a conversation that uses
a different model also switches the Host before accepting a prompt. Conversations
without a selection use the project's previous preference or `NOMO_MODEL_NAME`.
Pass `--model MODEL_ID` to override the first conversation for one launch. On Coding Plan the fallback is
`ark-code-latest`, and on the Beijing platform it is `doubao-seed-evolving`.
Finish live background jobs and terminals before switching: native live handles
belong to the application Host being replaced; saved job records remain available.
Changing provider or API key is still configured with the launch environment.
Set a comma-separated `NOMO_MODEL_CHOICES` list to add your own IDs or inference
endpoints. The picker merges repeated IDs into one row.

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
Read the operation preview in the conversation, then enter your decision at the native prompt.

| Input | Action |
| --- | --- |
| Ctrl+O | Choose a recent project with ↑/↓ and Enter, or choose “Open folder by path” |
| Ctrl+S | Choose a saved conversation in this project. Esc cancels either picker |
| Ctrl+N | Start a new conversation in this project |
| Ctrl+P | Choose a model for the current conversation and keep its draft |
| ↑ / ↓ | Recall sent prompts from this conversation. Move past the newest prompt to restore the original draft and caret |
| / and Tab | Type a command prefix, choose with ↑ / ↓, then Tab to complete. Enter runs the completed command |
| Ctrl+F or Tab after @ | Browse project files. Filter by name, open directories, and select a relative path to insert at the caret |
| /diff | Review working-tree changes in Activity. Use `/diff --staged` for staged changes |
| Ctrl+L | Toggle run activity, including command results and tool output |
| Ctrl+R | Inspect an unfinished model turn and explicitly close its record; the draft stays unsent |
| Enter | Send prompt or answer the current native input request |
| Shift+Enter | Insert a newline, when supported by the terminal's keyboard protocol |
| ⌘V in iTerm2, or the terminal’s Paste action | Insert text or code at the caret, preserving indentation and newlines. Enter sends the complete draft |
| Left / Right, Home / End | Move the draft caret; Unicode grapheme boundaries are preserved |
| Ctrl+A, Ctrl+C, Ctrl+X | Select the whole draft, copy a highlighted range, or cut the highlighted part of the draft. Ctrl+Z restores the cut |
| Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y | Undo or redo a draft edit, including paste and cut. Shift+Z requires a terminal that reports modified keys |
| Backspace / Delete, Ctrl+U | Edit the draft or clear it |
| Tab or the Conversation / Agents tabs | Switch views within the current project and session |
| PageUp / PageDown | Page through an overflowing draft, otherwise scroll the conversation |
| Left click | Open the project/session/model picker, choose an item, create a conversation or switch panels |
| Mouse wheel / trackpad | Scroll the draft when pointing at the input box, scroll history over the conversation, or move the highlight inside a picker |
| Copy text (or Ctrl+G), then drag and ⌘C in macOS Terminal | Copy visible text using Terminal's native selection. Press Esc to resume Nomo, then ⌘V to paste |
| Cut, Paste cut, Undo | Edit the current draft with the mouse. Cut takes the highlighted range. Paste cut inserts the most recent cut from this conversation at the caret |
| Option-drag, then ⌘C in iTerm2 | Select and copy visible message text with iTerm2's standard Copy command |
| Left drag | Highlight text in a Nomo panel. On release, Nomo asks the terminal to copy it. Click or press Esc to clear |
| Ctrl+Y with nothing to redo | Use the terminal’s own selection. Drag, use the terminal's Copy command, then press Esc to return. |
| Click a demo topology card or an agent in the compact list | Select the agent; wheel moves between agents |
| Click the back hint in the topology footer | Return to the conversation |
| Esc or Ctrl+C during generation | Stop the current turn and continue chatting. Completed tool actions remain in Activity |
| Ctrl+C at the prompt without a selection | Clear a nonempty draft. With an empty draft, quit |
| Ctrl+Q | Quit; cancel and settle owned work before restoring the terminal |

Each **You**, **Nomo** and **Model error** heading shows the date and time of
the message, using the terminal’s UTC offset at launch. Timestamps are saved with
the conversation. Messages saved without a timestamp show `Time unavailable`.

Sending a prompt immediately displays an animated `Thinking…` indicator and a
live elapsed time. When the model requests a tool, the indicator shows its name and relevant path or executable. It switches back to thinking when the tool batch has returned. The conversation also shows recorded tool requests and returns, including after reopening a session. Activity contains detailed output. Commands display `Working…`. After completion, the status and
assistant heading also show the turn’s duration, including tool and approval waits.
This elapsed timer uses the monotonic clock and lasts for the current interface instance.

**Copy a message in the macOS Terminal app.** Click **Copy text** above the
draft or press **Ctrl+G**. Once the footer reads **Select text**, drag across the message
and use **⌘C**. Press **Esc** to return to the draft and **⌘V** to paste.
Terminal owns the selection during this gesture. [Apple Terminal keyboard shortcuts](https://support.apple.com/guide/terminal/trmlshtcts/mac)

**Cut or undo a draft edit.** In the normal editor, drag across part of the draft
and click **Cut**. **Undo** restores the text and caret. **Paste cut** inserts
the cut text from Nomo's temporary buffer, even when the terminal declines its
clipboard write request. **⌘V** uses the macOS clipboard. The keyboard equivalents
for the three editor buttons are **Control+X**, **Control+Z** and **Control+V**.
The buttons share the guide row with slash-command completions and the queued
prompt preview.

**Copy a message in iTerm2.** In the default profile, hold **Option (⌥)** while
dragging across the text, release the mouse, then press **⌘C**. Option gives
iTerm2 the drag for this gesture. Nomo normally handles the mouse so you can
click sessions and scroll individual panels. [iTerm2 mouse gestures](https://iterm2.com/documentation-general-usage.html)

**Optional app-managed selection.** An ordinary drag selects text in a Nomo
panel. On release, Nomo asks iTerm2 to copy it using OSC 52. This path uses
**Settings → General → Selection → Applications in terminal may access
clipboard**. A selection inside the draft preserves its original tabs and
newlines and can be cut with **Ctrl+X**. [iTerm2 clipboard settings](https://iterm2.com/documentation-preferences-general.html)

To bind **⌘C / ⌘X** to Nomo's own selections, use a dedicated iTerm2 profile and import
[Nomo.itermkeymap](Nomo.itermkeymap) under **Settings → Profiles → Keys → Key
Mappings → Presets → Import**. Open the profile and start Nomo. The two bindings
forward the Command keys to the workbench.
[iTerm2 key mappings](https://iterm2.com/documentation-preferences-profiles-keys.html)

Mouse input uses the existing Etas `TerminalEvent.Mouse` decoder. The VT adapter
enables SGR drag reporting directly, without capability-query delays, and releases
it for native approvals and on close. The launchers clear button, drag, motion and SGR modes at startup and before
waiting for container shutdown, then reap the Docker client and clear them again.
Repeated interrupts do not interrupt that cleanup. Terminal close flushes mouse
disable sequences before restoring the ordinary screen. The supported starting state is a normal shell
terminal with mouse reporting off. Etas 0.27.3 fixes the imported named variant
pattern from [frontend #110](https://github.com/etas-project/etas-frontend/issues/110);
`terminal.es` matches `MouseKind.Scroll` directly. On 0.27.6 the adapter uses the
standard **256 pending events**. The Host pauses decoding at capacity, retaining
unconsumed input bytes until the application takes events. Live and demo process
at most 256 events before a frame update. The live loop processes events directly,
retaining only the current event and one next event.
[core #74 acceptance](https://github.com/etas-project/etas-core/issues/74#issuecomment-7256803342)
records the backpressure fix. Queue capacity is not a cancellation policy.

Input is processed in bounded batches before painting; a long trackpad gesture
can span multiple frames rather than delaying every frame until input stops.
Opening a conversation reads the latest two visible messages and fills the
viewport. Scrolling upward fetches earlier messages in pages. When you return
to the preceding session, its cached transcript appears while the workbench
loads the saved state. READY means you can submit a message. Enter paints the
message and Thinking indicator before dispatching the request.
Drag selection reads text and styles from the painted rows.
While the button is held, consecutive motion events share a highlight update.
Release copies once. Selected conversation rows follow their messages when the
viewport scrolls. Click or press Esc to clear the highlight. Both the demo and
the live workbench use the Etas `Selection` API in
[`selection.es`](../src/nomo/adapters/tui/selection.es). Its separation of
mouse release from selection clearing follows the
[xterm.js selection service](https://github.com/xtermjs/xterm.js/blob/master/src/browser/services/SelectionService.ts).
The earlier capacity workaround is recorded in [mouse-0273.json](mouse-0273.json);
current default-capacity delivery and latency evidence is in
[backpressure-0275.json](backpressure-0275.json).

The worker publishes workspace frames to a Handler on the task waiting for
`task_run`. The interface handles its own queue operations inside `interact`.
Both use the same queues. Keeping the two Handlers active at these scopes lets
the worker publish the first frame while the interface reads terminal input.
The previous shared Handler could lose a UI poll or a worker publication.
See [interpreter #128](https://github.com/etas-project/etas-interpreter/issues/128).

`python3 tests/gui_session_switch_probe.py` starts the real launcher, sends
wheel input during opening, switches saved sessions, and checks typing and
clean shutdown after a scroll burst and idle interval. The result includes the
image digest reported by that launch.

Raw Ctrl+C is an application key event. During generation it interrupts the turn.
Ctrl+Q exits the workbench. External SIGINT/SIGTERM requests process-level cooperative shutdown and returns
130/143. Acceptance records identify key events and external signals separately.

Runtime stderr is retained privately in `runtime.stderr.log`. The conversation shows
native approvals and request errors. Forced cancellation keeps its full
structured report in the diagnostic files and displays a short `[STOP]` message.
The CLI behavior is reported in [etas #92](https://github.com/etas-project/etas/issues/92).
If an older process left mouse reporting active in the shell, press Ctrl+C to
clear pending input and run:

```sh
printf '\033[?1000l\033[?1002l\033[?1003l\033[?1006l'
```

While the model is thinking, type a follow-up and press Enter to queue it. Queued messages
appear above the composer and run in order after a successful reply. With the composer empty,
↑ takes the next queued message back for editing. An interruption, a model error, reopening
the session or restarting the Host puts queued messages on hold. Recall a held message with ↑
and press Enter to send it. An unfinished draft stays separate from the queue. A controlled quit or project switch saves the project's composer;
returning to that project restores it. The composer grows with explicit and wrapped lines, up to eight rows or one third of the terminal height. Scroll over it to read other draft lines; scroll over the conversation to read history. Typing brings the caret back into view. Closing the GUI
ends its Host; the launcher also stops its container on HUP/INT/TERM.
Reopening restores saved conversations, not a detached
running process. The existing CLI's detach/reconnect transport is separate.

If a previous model turn has no recorded completion, the status reads
`RECOVERY REQUIRED`. Ctrl+R shows the run ID and phase. Inspect `/runs` and the
activity pane before closing the record. Closing preserves its history and
unknown outcome. Your next prompt is submitted only when you press Enter again.
When a model request fails, the conversation shows **Model error** and returns
to `READY`. This includes HTTP errors, connection failures, truncated replies,
refusals, invalid typed answers and invalid tool calls. Errors stay in history,
and `/runs` lists dispatched attempts as `failed`. You can change the model or
send a new message. If compaction fails, Nomo keeps the previous summary.

Etas 0.27.6 reports transport errors to the application without the HTTP status.
The private runtime trace records the status when the service provided one.
A declined foreground command or atomic write ends the current model turn. The same conversation accepts the next prompt.
Some malformed HTTP 200 envelopes still terminate the interpreter.
The workbench launcher reopens the same conversation and records the failure there.
The interrupted model turn is marked failed when its dispatch belongs to that Host.
Earlier tool actions retain their own receipts. The launcher resumes at the prompt
without replaying the request. If the workspace itself cannot reopen, its error screen
shows the diagnostic directory. Type `r` and press Enter to reopen, or press Enter to quit.
[Upstream approval handling](https://github.com/etas-project/etas-interpreter/issues/130) ·
[Upstream model error](https://github.com/etas-project/etas-interpreter/issues/129)

The real entry currently displays **one Nomo coding agent**. Its state follows
observed application input, approval and process completion. It does not invent
additional agents, dependencies, token rates or context usage. The topology
renderer accepts actual agents and links through `Dashboard` / `Event`; the
five-role graph below is explicitly a design demo.

## Coding CLI feature comparison

| Workflow | Nomo workbench |
| --- | --- |
| Resume, fork, rename, compact and search conversation history | Available through the session rail and slash commands |
| Discover commands, recall a prompt, select a file, queue a follow-up, interrupt a reply | Available from the composer. File references insert a path. The model can read it with the project tools |
| Review changes, staged diff, undo an applied edit, recover a partial edit | `/diff`, `/diff --staged`, `/edits`, `/undo` and `/rollback` |
| Model output while generating | Thinking and elapsed time are live. The answer is displayed when the model returns |
| Revise an in-flight instruction | Follow-ups can queue, or you can interrupt and send a revised prompt. In-flight steering is still open |
| Image attachments, MCP server configuration, installable skills/hooks and parallel selectable agents | No corresponding live workbench flow yet. The agent topology demo uses sample roles |

The comparison covers the interactive coding workflow. Product-specific accounts and hosted services have different scope. [Codex CLI](https://learn.chatgpt.com/docs/codex/cli) · [Claude Code interactive mode](https://code.claude.com/docs/en/interactive-mode) · [Claude Code workflows](https://code.claude.com/docs/en/common-workflows).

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

The animation shows the interactive demo at 120 columns × 36 rows.

## Design and implementation

The project and sessions stay in the same rail when switching views. The model
selector sits above the conversation composer.
Conversation uses a bounded reading column, compact right-aligned prompts and
a separate composer. Agents uses the same tabs, rail and footer. In a wide
window its dependency graph sits above the selected agent’s details and recent
output. Smaller windows show a selectable agent list beside the details and
incoming dependencies. Both views inherit the terminal canvas and adapt
their surfaces, focus and status colors to light and dark profiles.
Working links carry short light trails, and working nodes breathe. Waiting and
complete nodes stay still. Motion never changes task facts or invents progress.

All source belongs to the root Etas package:

- `application/conversation/ports.es`: typed `ApplicationRequests` and `ApplicationEvents`.
- `application/conversation/interactive.es`: shared application flow, independent of CLI/TUI.
- `application/scope.es`: native interaction boundaries, independent of terminal APIs.
- `adapters/tui/controller.es`: input, rendering, typed inbox and task ownership.
- `adapters/tui/bindings.es`: request/event and native interaction Handlers.
- `adapters/tui/workspace.es`, `state.es`, `theme.es`, `view.es`: presentation state and rendering.
- `adapters/tui/demo.es`, `samples.es`: offline demo and deterministic frame export.
- `adapters/storage/tui.es`: draft persistence, separate from conversation schemas.
- `bootstrap/tui.es`: concrete service composition and controlled model restart.

The application imports its own ports and domain types. CLI and TUI adapters
implement those contracts; bootstrap selects and connects them. The TUI has no
child-engine command, PTY transport, output markers or per-process credential file.
Tool PTYs remain available to the coding agent through the existing execution
service; they are unrelated to connecting the UI to Nomo.

```mermaid
flowchart LR
    B[Bootstrap] --> T[TUI adapter]
    B --> A[Application]
    B --> S[Storage / model / filesystem adapters]
    T --> P[Application ports and effects]
    A --> P
    S --> P
    A --> D[Domain]
```

Two cooperative tasks share the same Host: one owns the terminal and another
runs the application. Requests, snapshots and completion are typed values, passed
through Handlers. Before a native approved operation the application asks for
terminal handoff and waits for acknowledgement. The UI draws the operation preview
and releases raw input. The launcher keeps the conversation screen visible while
the Host reads its native approval. The UI then reacquires input and redraws.

The renderer uses std 0.12 display-width and grapheme APIs. Input bursts are
drained before rendering; typing repaints only the composer. Animation uses
terminal read timeouts. `std.resource.scope` owns terminal cleanup, and task scopes
settle local work before exit. Old conversation and tool PTY schema identities
remain unchanged.

The entry uses official **Etas 0.27.6 / std 0.12.3**. Exact SDK provenance is in
[sdk.json](sdk.json). The installed binary is
`/home/nomo/.cargo/etas-0276-release/install/bin/etas`.
`gui/run` and `scripts/nomo` launch and configure it. Credentials remain in the
Host environment, outside Etas values and argv. Each launch produces one native
trace; model/project switches start a new trace after the previous Host exits.

## Verification

[verification.json](verification.json) records the executed checks. [interaction-0271.json](interaction-0271.json) records the Thinking, elapsed-time and mouse workflows, including actual-launcher input latency. Reproduce the
positive workflow with the installed SDKs and Docker image:

```sh
python3 tests/gui_terminal_probe.py demo
python3 tests/gui_terminal_probe.py live
python3 tests/gui_terminal_probe.py latency   # long-history switch, prompt echo and Thinking frames
python3 tests/gui_terminal_probe.py tool      # asynchronous input and native model-tool approval
python3 tests/gui_terminal_probe.py controls  # file references, slash completion, history, queue and interrupt
python3 tests/gui_terminal_probe.py approval  # decline a model change, command, edit and export, then continue the conversation
python3 tests/gui_terminal_probe.py recovery  # model errors, next prompt and restored history
python3 tests/gui_terminal_probe.py models    # model switching and readable text envelopes
python3 tests/gui_terminal_probe.py startup   # old source, cold image, warm image and actual launcher
python3 tests/gui_terminal_probe.py launcher   # /open approval and folder handoff
python3 tests/gui_terminal_probe.py interrupt  # launcher termination cleanup
python3 tests/gui_shutdown_probe.py           # wheel bursts, repeated interrupts and forced stderr reports
```

The test driver uses real terminal handles. Both entries run without any mode
or keyboard capability replies. Demo mode exercises light and dark background
replies. Live mode checks themed conversation and topology views, and checks the paste mode requested on the wire before sending multiline clipboard text. It verifies draft scrolling and the exact text received on submission. `tool` holds a synthetic model response until a draft has been typed, then requests
an exact printf command and checks the native approval and result. `live` opens a synthetic project, reads a Unicode file, answers a native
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
in [verification.json](verification.json). Those timings predate the mouse integration below.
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

The workbench explicitly enables bracketed paste while its Etas reader owns
the terminal. It releases that mode for the Host’s line-based approval prompt,
re-enables it on return, and releases it on exit. Focus and extended-keyboard
features remain optional with the VT profile.
Both profiles require the alternate screen before painting. The screen ownership
behavior is documented in
[upstream issue #73](https://github.com/etas-project/etas-core/issues/73).

The native launcher mounts the installed SDK volume as external. GUI containers
use Compose project `nomo-gui`; resident CLI workers use `nomo-native`. The two
entries share saved state and the SDK without treating each other's containers
as orphans.

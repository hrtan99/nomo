# Nomo GUI — Nocturne

Nocturne is the TUI adapter of Nomo's application. One Etas program and one
Host run both the interface and the core. It opens projects and conversations,
sends prompts and displays saved replies. Conversation state remains in the
existing native SQLite store.

CLI, live TUI and demo entries use `scripts/nomo-application`: `etas compile`
validates the source, dependency and SDK fingerprint, then `etas exec` loads the
compiled image without frontend checking. Unchanged launches, project switches
and model switches reuse that image. Source or SDK changes rebuild it. The Docker
launcher displays an opening message when it takes over the terminal. During build
validation, the build prompt stays visible until the workbench draws its first frame.
The run’s `compile.profile.json` reports `compile.artifact_hit` and time spent in
`frontend.check` when diagnosing a slow launch.

Images, compiler caches and the SDK's local trust receipts live in
`${XDG_CACHE_HOME:-~/.cache}/nomo/etas-0.30.1`. Set `NOMO_APPLICATION_CACHE_DIR`
to relocate this directory; `NOMO_GUI_CACHE_DIR` remains accepted. Runtime model
credentials, project bindings and approval settings are supplied to `exec`,
separately from the image. Conversation state stays in its existing directory.
Existing short prompts written by 0.27.9 or 0.28.4 are copied once using the
official SDK that encoded them. This keeps the message keys, text and timestamps.
The original rows remain in the same database. Keep the SDK that wrote the old
prompts in the Docker volume until those prompts have been upgraded.
Each live launch saves `compile.log`, `compile.profile.json`, `runtime.stderr.log`
and the completed `trace.json` under the native trace directory. Model calls also
write `model-timing.log` while the window is running. Set `NOMO_TUI_TRACE=1`
to additionally collect the UI timing log and execution profile (`exec.profile.json`).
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

## Diagnose a frozen conversation

Start your usual live launcher with timing enabled. For example, from the repository root run
`NOMO_TUI_TRACE=1 ./gui/run ~/Projects/nomo-test`. If you have a configured project launcher,
use `NOMO_TUI_TRACE=1 ~/Projects/nomo-test/run.sh` to keep its provider settings.

Send a short message in each of two conversations. While both replies are pending, switch back to
the longer conversation and scroll up and down. Keep the window open if input stalls.
Each run writes `ui-timing.log` into its own run directory alongside `compile.log`. The launcher
flushes each timing record as it arrives. You can inspect this file from a second terminal while the
window is frozen. The first column is Unix time in milliseconds. Look at the last foreground
`ui.*`, `input.*` or `session.switch` entry and the surrounding `turn.*` and `history.*` worker entries.
The records contain stage names, native session numbers and workload counts. Detailed timing
adds clock and logging calls, so use the ordinary launcher for latency comparisons.
The default location is `~/.local/state/nomo/native/traces/run-*/ui-timing.log`.

For an isolated reproduction using a local simulated model, run
`NOMO_TUI_TRACE=1 python3 tests/gui_terminal_probe.py switch-scroll`. The probe prints its evidence
directory and checks the live log before it releases the model reply. To reproduce the sustained
two-request workload, run `python3 tests/gui_terminal_probe.py pending-scroll`. It holds both
local replies for at least 105 seconds, switches sessions, scrolls to an older tool result and
back, and checks that each conversation receives its own answer.
The independent Etas scheduler reproduction and CPU samples are in
[etas-interpreter issue 133](https://github.com/etas-project/etas-interpreter/issues/133).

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
an **Approval requested** panel above the answer field. Review the operation while the panel shows **Preparing prompt…**. When **Type `yes` to approve** and the input cursor appear, type `yes` or `no` and press Enter. Each prompt applies to the operation shown above it. Short file writes show the complete change. Larger writes show the first changed lines and the file sizes.
Press **v** for the full preview. **Tab** switches between the original and proposed file, and **Page Up / Page Down** browse it.
**Enter** opens the native answer prompt. Etas reads the answer directly. Other long approval previews use Page Down and Page Up to browse, or Esc to jump to the answer.
Declining a foreground command, atomic file write or export shows **Approval declined** in the conversation. A session or project question also has its own answer field. Answering restores the message draft and caret.

Click the conversation title or the pencil beside the selected sidebar session,
press **F2**, or type `/rename` to edit its title. **Enter** saves, **Esc** cancels,
and **Ctrl+U** clears the title field. Renaming keeps the current message draft.
The first message in an unnamed conversation starts one background title request
using that conversation's model. A manual title takes precedence over a late
automatic result. Running conversations have animated indicators in the sidebar,
including while you browse another conversation or the Agents view.

The **Model** button above the prompt shows this conversation’s model. Click it, press **Ctrl+P**, or type
`/model` to open the picker. Type part of a name to filter, then press **Enter**
or click a row to select it. For a private endpoint or a new model, type the
full ID and choose **Enter another model ID** to confirm it.
The launcher reserves Ctrl+P for Nomo by setting Docker's detach key to Ctrl+]
for this launch; it leaves your global Docker configuration unchanged.
Nomo remembers the model for each conversation and service. You can browse
conversations using different models while a reply is running. Selecting a
model updates the conversation immediately. Each prompt and `/compact` uses the model selected at submission. Conversations using
different models on the authorized list can run concurrently in the same Host.
For a custom ID outside that list, the launcher waits for active turns before
opening a Host that authorizes that ID. Add custom IDs to `NOMO_MODEL_CHOICES` at launch
to use them concurrently. Conversations
without a selection use the project's previous preference or `NOMO_MODEL_NAME`.
Pass `--model MODEL_ID` to override the first conversation for one launch. On Coding Plan the fallback is
`ark-code-latest`, and on the Beijing platform it is `doubao-seed-evolving`.
Finish live background jobs and terminals before requesting an ID outside the authorized list: native live handles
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
| Ctrl+R | Inspect an unfinished model request or command and explicitly close its record; the draft stays unsent |
| Enter | Send prompt or answer the current native input request |
| Shift+Enter | Insert a newline, when supported by the terminal's keyboard protocol |
| ⌘V in macOS Terminal or iTerm2 | Paste the system clipboard into the draft, replacing any selected draft text and preserving indentation and newlines |
| Left / Right, Home / End | Move the draft caret; Unicode grapheme boundaries are preserved |
| Ctrl+A, Ctrl+C, Ctrl+X, Ctrl+V | Select the whole draft, copy, cut, or paste the last text explicitly copied or cut in this conversation. Ordinary dragging selects a range |
| Ctrl+Z, Ctrl+Shift+Z or Ctrl+Y | Undo or redo a draft edit, including paste and cut. Shift+Z requires a terminal that reports modified keys |
| Backspace / Delete, Ctrl+U | Edit the draft or clear it |
| Tab or the Conversation / Agents tabs | Switch views within the current project and session |
| PageUp / PageDown | Page through an overflowing draft, otherwise scroll the conversation |
| Left click | Open the project/session/model picker, choose an item, create a conversation or switch panels |
| Mouse wheel / trackpad | Scroll the draft when pointing at the input box, scroll history over the conversation, or move the highlight inside a picker |
| Fn-drag, then ⌘C in macOS Terminal | Select visible text with Terminal and copy it to the system clipboard |
| Option-drag, then ⌘C in iTerm2 | Select and copy visible message text with iTerm2's standard Copy command |
| Left drag | Highlight text in a Nomo panel. On release, Nomo copies the selection through its Host or terminal. Click or press Esc to clear the highlight |
| Ctrl+G | Temporarily hand drag selection to the terminal. Esc returns to Nomo. Typing or pasting resumes editing |
| Click an agent or tool card, or its entry in the compact list | Show its task and latest output; the wheel moves between nodes |
| Click the back hint in the topology footer | Return to the conversation |
| Esc or Ctrl+C during generation | Stop the current turn and continue chatting. Completed tool actions remain in Activity |
| Ctrl+C at the prompt without a selection | Clear a nonempty draft. With an empty draft, quit |
| Ctrl+Q | Quit; cancel and settle owned work before restoring the terminal |

Each **You**, **Nomo** and **Model error** heading shows the date and time of
the message, using the terminal’s UTC offset at launch. Timestamps are saved with
the conversation. Messages saved without a timestamp show `Time unavailable`.

Sending a prompt immediately displays an animated `Thinking…` indicator and a
live elapsed time. Tool requests and results appear immediately in the conversation,
with the relevant path or command and its actual exit status. The composer shows
`Working…` during tool execution and returns to `Thinking…` for the next model call.
The same persisted rows remain after reopening a session. Activity contains detailed
output. After completion, the status and
assistant heading also show the turn’s duration, including tool and approval waits.
This elapsed timer uses the monotonic clock and lasts for the current interface instance.

Within one workspace window, switching keeps up to 16 recent conversations ready, including the selected one. Returning to a cached conversation restores its draft, scroll position and formatted chat. Background work and approval requests keep their sessions alive separately. Older conversations open from saved history.

The conversation shows the size of the last prepared context. Enter `/context` to see its exact UTF-8 byte count, included history messages, and a token estimate (one token per three bytes). The estimate covers the initial context JSON. The latest main-agent model call also shows input and output tokens when its provider reports them. Reopening the workspace restores the last context size. The terminal controls the blinking insertion bar while the draft is focused.

Assistant replies render Markdown headings, emphasis, inline and fenced code, links, lists and quotes.
Drag over a reply and release to copy the corresponding Markdown source. Selecting **important** in
`**important**` includes both pairs of asterisks, and selecting an entire link includes its destination.
A quote keeps its left rule on wrapped rows and explicitly quoted blank lines. Long lines wrap to the width of the conversation pane, including inline code. Use the wheel or Page Up and Page Down to read earlier or later lines. You can select text as soon as it appears while Nomo saves the reply. Copying across a soft wrap preserves the source line and its original line endings, including CRLF.

Enter `/copy` to copy the full Markdown source of the latest loaded assistant reply in the selected conversation. The scroll position has no effect on this command.
Press **Ctrl+V** in the Nomo draft to paste it. A desktop Etas Host writes the selected source to the system clipboard.
A headless Docker Host sends it to the terminal with OSC 52. The terminal’s own selection gesture copies the visible terminal cells.

**Terminal-owned copy on macOS.** In Apple's Terminal, hold **Fn** while dragging over a
message or draft, then press **⌘C**. **⌘V** pastes into the draft. Fn gives that
gesture to Terminal while leaving ordinary clicks and scrolling available to Nomo.
You can also press **Ctrl+G**, drag, press **⌘C**, then **Esc** to resume editing.
[Terminal mouse gestures](https://apple.stackexchange.com/a/195340)

**Draft editing.** Drag normally to select draft text. Press **Control+X** to cut,
**Control+Z** to undo, and **Control+Y** to redo. **Control+C** copies the current
selection and **Control+V** pastes the last explicit copy or cut from this conversation.
Terminal.app assigns **⌘X** and **⌘Z** to its own Edit menu. The Nomo editor handles
the Control keys delivered through the PTY.

**Copy a message in iTerm2.** In the default profile, hold **Option (⌥)** while
dragging across the text, release the mouse, then press **⌘C**. Option gives
iTerm2 the drag for this gesture. Nomo normally handles the mouse so you can
click sessions and scroll individual panels. [iTerm2 mouse gestures](https://iterm2.com/documentation-general-usage.html)

**Optional app-managed selection.** An ordinary drag selects text in a Nomo
panel. In Docker, Nomo sends the selected text to the terminal using OSC 52. In iTerm2 this uses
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

Conversation workers queue typed workspace events and notify the display through
a capacity-one Etas channel. A single notification covers any events already
queued. The renderer drains them in order. The terminal reader and background
layout jobs notify the same display when input or a new page is available.

`python3 tests/gui_session_switch_probe.py` starts the real launcher, sends
wheel input during opening, switches saved sessions, and checks typing and
clean shutdown after a scroll burst and idle interval. The result includes the
image digest reported by that launch.

Raw Ctrl+C is an application key event. During generation it interrupts the turn.
Ctrl+Q exits the workbench. If Etas runs out of memory while finishing that shutdown, the launcher restores the terminal and prints the diagnostic directory. A running workspace can still reopen after a crash. External SIGINT/SIGTERM requests process-level cooperative shutdown and returns
130/143. Acceptance records identify key events and external signals separately.

Runtime stderr is retained privately in `runtime.stderr.log`. The conversation shows
native approvals and request errors. Forced cancellation keeps its full
structured report in the diagnostic files and displays a short `[STOP]` message.
The Docker launcher records the cgroup's anonymous and file-backed bytes in
`memory-at-quit` when a user requests shutdown, before Etas builds its final report.
The CLI behavior is reported in [etas #92](https://github.com/etas-project/etas/issues/92).
If an older process left mouse reporting active in the shell, press Ctrl+C to
clear pending input and run:

```sh
printf '\033[?1000l\033[?1002l\033[?1003l\033[?1006l'
```

While a reply is pending, press Enter to start another turn in the same conversation,
or click another conversation and send a message there. Each turn uses the history
available when it starts. A later turn can finish first. Reply headings link back to the user message number. Tool execution and history
updates in the same conversation take turns. A background approval brings its
conversation into focus. Esc stops the most recently submitted active turn in the visible chat.
Older queued drafts remain available after reopening. With an empty composer, press ↑ to recall one.
A controlled quit or project switch saves the project's composer;
returning to that project restores it. The composer grows with explicit and wrapped lines, up to eight rows or one third of the terminal height. Scroll over it to read other draft lines; scroll over the conversation to read history. Typing brings the caret back into view. Closing the GUI
ends its Host; the launcher also stops its container on HUP/INT/TERM.
Reopening restores saved conversations, not a detached
running process. The existing CLI's detach/reconnect transport is separate.

If a previous model request or command has no recorded completion, the status reads
`RECOVERY REQUIRED`. Ctrl+R shows its kind, label, run ID and phase. Inspect `/runs` and the
activity pane before closing the record. Closing preserves its history and
unknown outcome. Your next prompt is submitted only when you press Enter again.
Unfinished child commands are listed independently of their original model turn.
An active command stays with its live worker until its result is recorded.
When a model request fails, the conversation shows **Model error** and returns
to `READY`. This includes HTTP errors, connection failures, truncated replies,
refusals, invalid typed answers and invalid tool calls. Errors stay in history,
and `/runs` lists dispatched attempts as `failed`. You can change the model or
send a new message. If compaction fails, Nomo keeps the previous summary.

Etas 0.27.6 reports transport errors to the application without the HTTP status.
The private runtime trace records the status when the service provided one.
A declined foreground command or atomic write ends the current model turn. The same conversation accepts the next prompt.

The model can request several tools in one reply. Consecutive `read_file`,
`stat_file`, `list_directory`, `project_instructions` and `search_files`
calls run in groups of up to eight. Commands and edits wait for preceding
observations, and later observations wait for the command or edit to finish.
Each result returns to the model under its original call ID. Each privileged
Host operation still shows its own approval prompt in Etas 0.28.11.

Foreground command Host failures are returned to the model as structured failures
and recorded as tool errors in the conversation. The command journal is settled
before the next request. Approval does not override the Host's program allowlist.
Etas 0.28.11 supplies the program, Host error code, diagnostic and launch status.
Nomo shows those details in the conversation and returns them to the model. A
rejected command is recorded once. When the Host cannot confirm whether a process
started, the conversation reports its launch status as unknown.
Some malformed HTTP 200 envelopes still terminate the interpreter.
The workbench launcher reopens the same conversation and records the failure there.
The interrupted model turn is marked failed when its dispatch belongs to that Host.
Earlier tool actions retain their own receipts. The launcher resumes at the prompt
without replaying the request. If the workspace itself cannot reopen, its error screen
shows the diagnostic directory. Type `r` and press Enter to reopen, or press Enter to quit.
[Upstream approval handling](https://github.com/etas-project/etas-interpreter/issues/130) ·
[Upstream model error](https://github.com/etas-project/etas-interpreter/issues/129)

The live Agents view shows the Nomo coding agent and a separate node for each
recorded tool call. A moving pulse follows the link to a running tool. After it
returns, the node keeps its call number, link and outcome. Opening the session
again rebuilds the graph from its transcript. Click a card to inspect its task and latest output below the graph. Smaller windows show a list beside the details. Use ↑/↓, Page Up/Down or the
mouse wheel to browse earlier calls.

In a real conversation, the lead model can call `delegate_team` and choose a pattern for the request. Parallel specialists, map/reduce, sequential handoff and planner-led fan-out take two to four briefs. Plan/execute, draft/review, critique/revise, debate, consensus, option comparison, evidence triangulation and a review panel supply their own roles. Independent workers call the selected conversation model concurrently. A dependent worker receives its predecessors’ reports. The lead receives the final report and handles project tools and approvals. The conversation records each specialist’s progress. The Agents page shows the delegation and dependency links, including after reopening the conversation.

## Coding CLI feature comparison

| Workflow | Nomo workbench |
| --- | --- |
| Resume, fork, rename, compact and search conversation history | Available through the session rail and slash commands |
| Discover commands, recall a prompt, select a file, send a concurrent follow-up, interrupt a reply | Available from the composer. File references insert a path. The model can read it with the project tools |
| Review changes, staged diff, undo an applied edit, recover a partial edit | `/diff`, `/diff --staged`, `/edits`, `/undo` and `/rollback` |
| Model output while generating | Provider text chunks appear in the originating conversation as they arrive. Completion saves one final reply; providers returning a single JSON response display it on completion |
| Revise an in-flight instruction | Follow-ups can run concurrently, or you can interrupt and send a revised prompt. In-flight steering is still open |
| Delegate work to several agents | The lead can choose from 12 patterns. Select a specialist on the live Agents page to inspect its task and output. |
| Image attachments, MCP server configuration and installable skills/hooks | No corresponding live workbench flow yet. |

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
- `adapters/tui/markdown.es` parses Markdown into styled text and tracks the original byte ranges for selection.
- `adapters/tui/markdown_table.es` parses pipe tables and fits left, centered and right-aligned columns. A wide cell wraps inside the reading column. Dragging across a table copies its original Markdown, including the delimiter row and link destinations.
- `adapters/tui/text_layout.es` fits independent-width text in bulk and retains source byte offsets for each soft wrap. Text with combining marks or complex emoji uses grapheme layout.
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

The interface owns the terminal. Model turns and conversation commands run as
cooperative tasks on the same Host. An idle conversation releases its command
worker and retains its transcript cursor. Input or pending history work starts
the next dispatch. When the chat has no outstanding work, the terminal task
blocks waiting for input. Requests, snapshots and completion are typed values, passed
through Handlers. Before a native approved operation the application asks for
terminal handoff and waits for acknowledgement. The UI settles its input reader, draws the operation preview
and releases raw input. The launcher keeps the conversation screen visible while
the Host reads its native approval. The UI then reacquires input and redraws.

The renderer uses std 0.12 display-width and grapheme APIs. Input bursts are
drained before rendering. Typing repaints only the composer. In the live TUI,
a visible animation adds a frame deadline to the channel wait. An idle view
wakes on input or a publication. `std.resource.scope` owns terminal cleanup, and task scopes
settle local work before exit. Old conversation and tool PTY schema identities
remain unchanged.

The entry uses official **Etas 0.30.1 / std 0.14.0**. Exact SDK provenance is in
[sdk.json](sdk.json). The installed binary is
`/home/nomo/.cargo/etas-0301-release/install/bin/etas`.
`gui/run` and `scripts/nomo` launch and configure it. Credentials remain in the
Host environment, outside Etas values and argv. Each launch produces one native
trace. Requests to models on the authorized list share that Host trace. Opening
another project or handing off to an unlisted model starts a new Host trace.
During a session, Etas streams the trace to a temporary file on the diagnostics
disk. On normal exit it writes the finished `trace.json` in that run's directory.

## Verification

[verification.json](verification.json) records the executed checks. [interaction-0271.json](interaction-0271.json) records the Thinking, elapsed-time and mouse workflows, including actual-launcher input latency. Reproduce the
positive workflow with the installed SDKs and Docker image:

```sh
python3 tests/gui_terminal_probe.py demo
python3 tests/gui_terminal_probe.py live
python3 tests/gui_terminal_probe.py markdown         # source selection, full copy and restored history
python3 tests/gui_terminal_probe.py markdown-table   # column alignment, narrow layout and source copying
python3 tests/gui_terminal_probe.py markdown-unicode # long mixed-script paragraph, grapheme selection and typing latency
python3 tests/gui_terminal_probe.py navigation  # sidebar and page latency with 0, 1 and 2 concurrent requests
python3 tests/gui_terminal_probe.py latency   # long-history switch, prompt echo and Thinking frames
python3 tests/gui_terminal_probe.py streaming # partial SSE text, idle wakeups and exact final reply
python3 tests/gui_terminal_probe.py tool      # asynchronous input and native model-tool approval
python3 tests/gui_terminal_probe.py live-tools # live tool rows, approved command, Host rejection and continued chat
python3 tests/gui_terminal_probe.py controls  # file references, slash completion, history, concurrent sends and interrupt
python3 tests/gui_terminal_probe.py approval  # cancel model selection and decline a command, edit and export, then continue the conversation
python3 tests/gui_terminal_probe.py recovery  # model errors, next prompt and restored history
python3 tests/gui_terminal_probe.py models    # per-turn models, overlapping requests and PTY retention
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

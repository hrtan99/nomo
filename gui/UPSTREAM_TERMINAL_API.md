# Native terminal API integration

The originally requested user-terminal capabilities landed in official Etas
0.26.0 / std 0.12.0. Nocturne now uses them directly; exact SDK provenance is in
[sdk.json](sdk.json).

| Capability | Adopted standard-library API | Runtime / Host responsibility |
| --- | --- | --- |
| Owned terminal and restoration | `std.terminal.open`, `close`, `std.resource.scope` | Capture/restore termios, alternate screen and negotiated terminal modes; scope cleanup |
| Keyboard, paste, focus, resize | `read_event(session, Some(Duration))`, typed `TerminalEvent` | Decode terminal input, report size changes, park/wake pending readers |
| Automatic theme | `write` an OSC 11 query, consume its reply via `TerminalEvent.Unknown(bytes)` | Deliver the complete terminal color report to the existing input reader |
| Initial dimensions | `std.terminal.size` | Query the actual OS terminal |
| Output | `std.terminal.write`, `flush` | Write to the owned terminal |
| Unicode layout | `display_width`, `truncate_columns`, `slice_columns`, `expand_tabs`, grapheme iteration | Standard-library algorithms; no OS service |
| Native child PTY | `std.command.start_pty`, `PtyHandle.read/write/resize`, `PtyEvent` | Create and manage the child terminal and process |

The TUI owns the user's terminal. Application requests, snapshots and output
are delivered in-process through typed Handlers, without a child-engine PTY.
Before native approved operations, `NativeInteraction` hands the ordinary terminal
to the Host and waits for restoration before continuing. Only one input reader
is active. Tool PTYs have their own sole collector and remain application tools.
The interface consumes keyboard, mouse, paste and focus events.

## Application wakeups and streaming

On 0.28.19 the workbench receives assistant text through the request-scoped
`ModelText.delta` handler. A conversation releases its command worker when
there are no commands or live PTY collectors. A static chat or activity view
can then wait in `Terminal.read_event` with no deadline.

The remaining waits need a way for an application producer to wake another
task, including a task waiting for keyboard input. A scoped notification or
bounded channel that can be selected alongside a terminal read would cover
approval handoff, tool replies and turn cancellation. Registration must observe
a notification that arrived immediately before the wait. Cancelling the losing
wait must preserve queued input and leave model and tool work in progress.

The SDK parks a task awaiting another task's completion. The published scheduler
contract restricts `park` to that matching `Async.await` continuation.
[Etas concurrency contract](https://github.com/etas-project/etas/blob/8b5ca1a9d326a9cf5eb3695937b8ab1715b6df03/docs/design/16-concurrency.md#113-waiting-and-wakeup)

## Managed PTY and Clock

The GUI and application select CLI 0.30.0 / std 0.14.0. The application profile
explicitly grants Clock `monotonic` and `sleep`. The ordinary entry now owns
managed PTY collectors and exposes terminal tools to both user commands and the
coding agent. Start, input, resize and stop retain native approval; only the sole
collector's reads are automatically allowed.

CLI 0.26.4 follows checked program links for model actions inside task callbacks,
fixing the owner/model failure tracked in
[issue #127](https://github.com/etas-project/etas-interpreter/issues/127).
[The 0.26.2 candidate receipt](../examples/native-project/candidates/managed-terminal-0262.json)
retains the earlier failure and baseline isolation. Current evidence is in
[the 0.26.4 receipt](../examples/native-project/managed-terminal-0264.json).
`python3 tests/managed_terminal_probe.py` exercises current source directly:
actual PTY, Unicode input, resize, exit, stop and archive reads in a fresh Host.
Saved terminal metadata never authorizes reconnecting or restarting an old child.

## Alternate-screen negotiation

The std 0.12.2 default now requires the alternate screen, so Nomo uses
`std.terminal.open()` directly. Both entries reset colors and close the terminal
before returning to the shell. No full-screen drawing precedes successful open.

Both profiles select `probe = "vt"`, assuming DEC 1049 support and an initial
primary screen with a visible cursor. The Host sends no capability queries and
restores those modes on close. Nomo explicitly enables bracketed paste while its
event reader owns the terminal. Focus and extended keyboard support remain
unconfirmed with this profile. With the SDK's default query profile, missing
alternate-screen replies raise `Unconfirmed` before paint. The live entry now
uses the same VT policy as the demo so opening a project needs no query replies.
The terminal acceptance driver sends no mode or keyboard replies to either entry.
[etas-core #73](https://github.com/etas-project/etas-core/issues/73) records the fix.
The exact iTerm2 `ppp` rendering has not been reproduced locally; both entries
eliminate the suspected query bytes at their source.

A runtime `MissingCheckedFact` during an artificial Error/finish shutdown boundary
was [reported separately](https://github.com/etas-project/etas-frontend/issues/103#issuecomment-7243996750).
Current task ownership and fresh-process recovery are checked by the single-process acceptance workflow.

## Mouse and elapsed time, 2026-11-29

The live and demo entries now consume typed `TerminalEvent.Mouse` values for
picker/rail selection, scrolling, dragging and topology selection. Mouse coordinates
are zero based in the SDK and converted to one-based painter cells at the adapter.
VT mode does not confirm optional mouse modes. Nomo therefore explicitly enables
SGR drag reporting through `Terminal.write` and releases it before native handoff
and normal close; launcher cleanup releases it on an interrupted exit. No DECRQM
query is added, and the assumed starting shell has mouse reporting off.

CLI 0.27.3 fixes the imported named Scroll pattern reported in
[frontend #110](https://github.com/etas-project/etas-frontend/issues/110). Nomo now
uses that pattern directly. CLI 0.27.5 includes bounded decoding/backpressure,
so Nomo uses the standard 256-event queue again. The Host retains undecoded bytes
when capacity is reached. Nomo also caps each application input batch at that
default capacity, then updates its frame before continuing. See
[core #74 acceptance](https://github.com/etas-project/etas-core/issues/74#issuecomment-7256803342).
Raw Ctrl+C is an application key; Nomo's current binding quits the application.
OS signals are tested separately as process-level cooperative shutdown.
`monotonic` / `elapsed` drive turn-duration display; source loop ticks are not used
as elapsed time. These durations are presentation data for the current instance.

## Shutdown recovery and output, 2026-11-29

Mouse writes are not tracked by the SDK's VT resource cleanup. Nomo explicitly
flushes their disable sequence before terminal close. Both launchers clear all
four used mouse modes before waiting for shutdown, finish container/client cleanup
without a second signal interrupting it, then clear modes again. Demo input now
drains queued events before rendering to avoid trackpad-driven repaint backlogs.

CLI 0.27.1 always prints its full forced-shutdown JSON to stderr in human mode,
even after saving `--trace-out`. The application launcher relays stderr through
line-immediate mawk, retains the original privately and shows a brief cancellation
summary. Native approval lines remain immediate, the child exit status is retained,
and the relay is drained before exit. TUI and core still share one Etas Host.
[etas #92](https://github.com/etas-project/etas/issues/92) requests native summary-only
output so this transport adaptation can be removed.

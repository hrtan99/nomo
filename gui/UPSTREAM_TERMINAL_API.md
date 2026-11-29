# Native terminal API integration

The originally requested user-terminal capabilities landed in official Etas
0.26.0 / std 0.12.0. Nocturne now uses them directly; exact SDK provenance is in
[sdk.json](sdk.json).

| Capability | Adopted standard-library API | Runtime / Host responsibility |
| --- | --- | --- |
| Owned terminal and restoration | `std.terminal.open`, `close`, `std.resource.scope` | Capture/restore termios, alternate screen and negotiated terminal modes; scope cleanup |
| Keyboard, paste, focus, resize | `read_event(session, Some(Duration))`, typed `TerminalEvent` | Decode terminal input, report size changes, park/wake pending readers |
| Initial dimensions | `std.terminal.size` | Query the actual OS terminal |
| Output | `std.terminal.write`, `flush` | Write to the owned terminal |
| Unicode layout | `display_width`, `truncate_columns`, `slice_columns`, `expand_tabs`, grapheme iteration | Standard-library algorithms; no OS service |
| Native child PTY | `std.command.start_pty`, `PtyHandle.read/write/resize`, `PtyEvent` | Create and manage the child terminal and process |

The GUI owns the user's terminal, and one collector owns the Nomo child PTY's
read cursor. This separates keyboard input from Nomo's own approvals. Application
output is rendered as text, never executed as terminal control sequences.
Timeouts from `read_event` drive animation; the GUI does not depend on Clock.
Mouse events are available upstream, but this first interface uses keyboard input.

## Managed PTY and Clock

The GUI and application now select CLI 0.26.2 / std 0.12.1. The application profile
explicitly grants Clock `monotonic` and `sleep`, and its local policy allows Clock.
This follows [upstream #91](https://github.com/etas-project/etas/issues/91#issuecomment-7248656804).
The retained managed-terminal candidate corrects its pending command journal name
to match the existing completion path. Manual PTY operations pass, but the complete
owner/model combination still fails `MissingCheckedFact` before a model request.
The ordinary conversation entry remains selected;
[issue #127](https://github.com/etas-project/etas-interpreter/issues/127) tracks the composition fault. The GUI's own input timer still uses
`Terminal.read_event` rather than Clock.

The earlier failing result remains in
[the 0.25.1 receipt](../examples/native-project/candidates/managed-terminal-entry-0251-20261129.json).
Current acceptance is exercised by `python3 tests/managed_terminal_probe.py`:
actual PTY, Unicode input, resize, exit, stop and archive reads in a fresh Host.
Saved terminal metadata never authorizes reconnecting or restarting an old child.

## Alternate-screen negotiation

Both interactive entries now request `AlternateScreen.Require`. Nomo resets
colors and closes the terminal before returning to the shell. It must not draw
onto the primary screen when the optional default `Prefer` silently declines
alternate-screen mode.

The Host currently probes all modes with a fixed 30 ms deadline, even for disabled
features; it lacks a no-query mode policy. Missing replies therefore still can
prevent startup. A user reports `ppp` artifacts in iTerm2; those query sequences
are a suspected source, not yet confirmed in the exact terminal. The source-backed
failure mechanism and synthetic reproducer are filed as
[etas-core #73](https://github.com/etas-project/etas-core/issues/73).

A runtime `MissingCheckedFact` during an artificial Error/finish shutdown boundary
was [reported separately](https://github.com/etas-project/etas-frontend/issues/103#issuecomment-7243996750).
The GUI now uses normal task-scope drainage after child exit; its acceptance
workflow and fresh-process history recovery both complete successfully.

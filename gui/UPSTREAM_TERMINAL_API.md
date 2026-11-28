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

## PTY qualification and the remaining application issue

Official SDK 0.25.1's unchanged managed-PTY example passed: real TTY descriptors,
80×24 → 120×40 resize, merged Unicode output, exit status 7 and settled cleanup.
The complete Nomo managed-terminal candidate now compiles and starts a real child.
Its bounded-wait read still fails on `Clock.monotonic` action grants:

```text
clock request requires its current Clock action grant
```

The evidence is retained in
[the PTY receipt](../examples/native-project/candidates/managed-terminal-entry-0251-20261129.json),
and reported in [upstream issue #91](https://github.com/etas-project/etas/issues/91#issuecomment-7243521920).
That candidate has not replaced the main application's managed-job implementation.
This does not block Nocturne's PTY collector, which waits on native PTY output and
uses the Terminal API for user-input timing.

A runtime `MissingCheckedFact` during an artificial Error/finish shutdown boundary
was [reported separately](https://github.com/etas-project/etas-frontend/issues/103#issuecomment-7243996750).
The GUI now uses normal task-scope drainage after child exit; its acceptance
workflow and fresh-process history recovery both complete successfully.

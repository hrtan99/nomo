# Native user-terminal APIs needed by the Etas GUI

These are proposed API names, not claims that the current SDK exports them.
The target is the **user-facing terminal of the current Etas process**, not a
child command PTY. `Command.start_pty/read_pty/resize_pty` controls child sessions
and does not provide raw keyboard events or resize events for the GUI's terminal.

## Required terminal surface

| Capability | Proposed surface | Standard library | Runtime / Host |
| --- | --- | --- | --- |
| Managed terminal session | `Terminal.open(options) -> TerminalSession`, `Terminal.close(session)` | Opaque live handle, options, effects and errors; a scoped helper | Host captures/restores terminal modes; runtime enforces scope ownership and cancellation cleanup |
| Input and resize events | `Terminal.read_event(session, timeout: Duration) -> Option<TerminalEvent>` | Typed events `Key`, `Resize`, `Paste`; `None` on timeout | Host decodes terminal input and detects resize; runtime parks the task and can cancel the pending read |
| Initial dimensions | `Terminal.size(session) -> TerminalSize { columns, rows }` | Value and effect | Host queries the actual terminal; subsequent resize events update it |
| Display-column measurement | `display_width(text)`, `truncate_columns(text, columns)` | Unicode-aware algorithms, shared by layout and clipping | No new effect or Host service required |

The session must expose raw/cbreak input without waiting for Enter, preserve the
previous terminal mode and restore it on normal return, error, cancellation and
Ctrl-C. Keyboard events need Unicode text, navigation keys and modifiers. Paste
should arrive as paste, not as a series of shortcut keystrokes. Input ownership
must be explicit so the GUI cannot compete with approval prompts or another
reader. Redirected stdin should either use an explicitly selected controlling
terminal or return a clear not-a-terminal error; it must not consume a data pipe
as keyboard input.

`read_event` needs a timeout or selectable readiness so animation can advance
when no key arrives. Cancellation must unregister the pending read and allow
the owning session to close. Runtime does not implement widget layout; it
dispatches effects, manages waiting and guarantees native resource cleanup.
Host is the implementation that accesses the OS terminal handles and modes.

Mouse position/buttons/wheel and focus-change events are useful follow-ups, but
not required for the first keyboard-driven GUI. True-color ANSI output, borders,
cursor positioning and alternate-screen sequences already fit `Console.stdout_write`;
they do not require a second rendering backend or a Rust GUI implementation.

## Existing API blocked by Host readiness

Official CLI **0.25.0**, core/std **0.11.0**, frozen revisions:

- CLI `20d9324e9ceef0d92f61d05ed981a3b7a60ecffb`.
- Core `91492a173ccd304d27677b5992c2fe7a67066385`.

`std.runtime.time.sleep(Duration { millis = 150 })` compiles, but the GUI's
`animated` entry exits 3 during readiness checking, before any frame or sleep:

```text
error[analysis::MissingHostHandler]: missing Phase 1 host service for Time
```

The profile already permits `console=allow` and `clock:Clock.sleep=allow`.
`gui.main.main` does not import this effect into its entry row and successfully
exports frames. `gui.main.animated` uses it and fails readiness. Fix the CLI's
Clock service availability/dispatch or document its required configuration; a
new timer API is not necessary. The earlier Clock.now observation is retained
in `examples/repros/clock-now-0243`.

## What is already independent of these APIs

The Etas package provides typed display state, event updates, two-panel layout,
directed topology, status colors, selected-agent details, activity/output views
and incremental animation frames. Terminal input will select/update these values;
the renderer itself does not depend on raw input, terminal handles or model calls.

Approval and model execution remain application operations. This UI work does
not resolve the separate managed child-PTY owner or token-limit release blockers.

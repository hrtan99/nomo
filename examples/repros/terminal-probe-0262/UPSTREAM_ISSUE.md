# Terminal.open probes unconditionally; a 30 ms DECRQM timeout can make full-screen drawing erase the primary screen

Observed by Nomo users in iTerm2: startup briefly shows literal `ppp`, and quitting the demo does not reliably return to the previous screen. The literal `ppp` observation is user-reported; I have not yet reproduced it in that exact iTerm2 build. The primary-screen failure mechanism below is confirmed by source inspection, and is independent of TextBuilder performance.

Official CLI 0.26.2 (`3f17fd416c43976eb635d9250e915a87c0484355`), core/std 0.12.1 (`ab6448b58474e9a52ad13ea886177ecdd1ed8cbe`). Terminal Host code is unchanged from CLI 0.26.0. Native Linux/aarch64 host reached through `docker run -it` from a macOS terminal.

In `crates/etas_host/src/console/terminal/linux.rs`:

1. `Session::probe` always writes DECRQM queries for cursor visibility and all eight MODES, plus the enhanced-keyboard query. This happens even when optional features are Off. Each DECRQM query ends in `$p`.
2. It uses a fixed 30 ms deadline. Terminals that do not answer DECRQM, or replies arriving after the attach/PTY path exceeds that deadline, leave the mode report unknown.
3. `DefaultTerminalOptions` requests AlternateScreen with `Prefer`; `desired` enables it only for a positive mode report. `apply` also skips any mode lacking an initial report.
4. `Terminal.open()` can therefore succeed without entering the alternate screen. A full-screen application writes `CSI 2J` to the primary screen; `close` cannot restore content it never saved.
5. `Require` prevents accidental primary-screen drawing, but fails on unknown reports. It does not provide a no-probe / explicitly configured VT mode. Opening Suspended is not an escape hatch: the Host's Options parser/open path expects active modes and probes unconditionally.

Minimal consumer (run under a real PTY; only synthetic content):

```etas
public flow main(args: Array<string>) -> i32 {
    return std.resource.scope(() => {
        let terminal = std.terminal.open();
        std.terminal.write(terminal, std.codec.text.utf8_encode("\u{1b}[2JNOMO-PROBE"));
        std.terminal.read_event(terminal, Some(std.runtime.time.Duration { millis = 100 }));
        return 0;
    });
}
```

Its local-static profile grants only terminal open/write/read_event/close. A PTY peer that does not answer DECRQM illustrates the missing alternate-screen enter/leave sequences; this does not imply the peer cannot handle ordinary VT alternate-screen controls.

Nomo's immediate correction is to require alternate-screen ownership before painting, rather than silently overwrite the primary screen. We need an upstream API/runtime solution for ordinary terminal interoperability:

- distinguish unsupported features from an absent/late capability reply;
- expose a capability-probe policy (including no active query) and a documented explicit mode policy for terminals whose supported modes are known by configuration;
- make probing deadlines configurable or transport tolerant; do not discard late replies as application input;
- probe only requested features / required restoration state;
- retain deterministic close/cancellation restoration under the selected policy.

Please also check whether these unconditional query sequences explain the reported printable `p` artifacts. No private terminal transcript, project data, or credential is included.

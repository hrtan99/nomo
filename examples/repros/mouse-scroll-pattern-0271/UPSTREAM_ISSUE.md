## Observed behavior

On official CLI 0.27.1 / std 0.12.2, a named-field pattern for imported `std.terminal.MouseKind.Scroll` silently falls through. This also occurs for a value freshly constructed in source, separately from the native event payload.

```javascript
let synthetic = MouseKind.Scroll { columns = 0, rows = -1 };
match synthetic {
    MouseKind.Scroll { columns, rows } => std.io.println("SOURCE " + std.text.from_i32(rows)),
    _ => std.io.println("NO SOURCE"),
}
```

Expected: `SOURCE -1`. Actual: `NO SOURCE` (exit 0).

The exact executed program also reads one SGR wheel-up event (`1b 5b 3c 36 34 3b 34 35 3b 32 30 4d`) through `std.terminal.read_event` on a real PTY. `TerminalEvent.Mouse(mouse)` matches. A standard typed cast to `enum ScrollWire { Scroll(i32, i32) }` returns the real row delta -1, so the terminal bytes do reach the program:

```javascript
let native: Option<Message<ScrollWire>> = Message.new(mouse.kind).cast<ScrollWire>();
```

The observed output is `MOUSE`, `WIRE -1`, `NO SOURCE`. The named pattern on the native wheel value also fell through in the preceding observation. A positional pattern is not a source workaround: the compiler correctly rejects it with `named-field variant requires a named-field pattern`.

The checked-in reproduction contains the exact executed source and manifest. Commands:

```sh
etas --no-config --cache off compile REPRO --flow main -o REPRO/app.artifact
etas --no-config exec REPRO/app.artifact --profile test --allow-effects
```

Send the SGR sequence above after `READY`. This used `probe = "vt"`, with no capability replies. The smaller fresh-source expression above demonstrates the pattern discrepancy without attributing a root cause to the Host decoder. I have not established whether other named-field enum patterns are affected.

## Official graph

- CLI `c803f0a374c4fa24a097cd702f45332f57af003e` (0.27.1)
- Frontend `a5adad706bf23b2bfd3deb078f1fb24c013837b3`
- Interpreter `a35753999feb0fe464582bc2c77db9f06f689355`
- Core `79574e057fcdfb681069cc6b18ca7d11dafb7645` (std 0.12.2)
- CLI SHA-256 `9f4c9f2f550fb3bdac648b12410eaec487fadb95b6407ba60f317965b3ce7852`

Linux/aarch64, unmodified installed SDK, no source overrides. Only synthetic code and one synthetic terminal input are involved; no model request, credentials or private project contents.

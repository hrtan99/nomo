module app.main;

public flow main(args: Array<string>) -> i32 {
    return std.resource.scope(() => {
        let terminal = std.terminal.open();
        std.terminal.write(terminal, std.codec.text.utf8_encode("\u{1b}[2JNOMO-PROBE"));
        std.terminal.read_event(terminal, Some(std.runtime.time.Duration { millis = 100 }));
        return 0;
    });
}

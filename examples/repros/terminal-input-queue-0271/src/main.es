module main;

import std.terminal.{DefaultTerminalOptions, TerminalEvent};
import std.runtime.time.Duration;
import std.codec.text.utf8_encode;

flow main(args: Array<string>) -> i32 {
    let defaults = DefaultTerminalOptions;
    let options = if args.iter().any(value => value == "--batch-sized") {
        defaults { max_pending_events = 4096 }
    } else { defaults };
    return std.resource.scope(() => {
        let terminal = std.terminal.open(options);
        std.terminal.write(terminal, utf8_encode("QUEUE_READY"));
        std.terminal.flush(terminal);
        std.runtime.time.sleep(Duration { millis = 250 });
        var received: usize = 0;
        while received < 400 {
            match std.terminal.read_event(terminal, Some(Duration { millis = 100 })) {
                Some(TerminalEvent.Mouse(_)) => { received = received + 1; },
                _ => (),
            }
        }
        std.terminal.close(terminal);
        return 0;
    });
}

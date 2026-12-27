module app.main;
import nomo.application.signal.Signal;
import nomo.adapters.tui.runtime.mailbox as mailbox;
import nomo.adapters.tui.core.ports.Event;
import nomo.domain.commands.Command;
flow main(args: Array<string>) -> i32 ![std.task.Async, Console, Error<std.io.IOError>] {
    return std.task.run((scheduler: std.task.Scheduler) => {
        let ui = Signal::new(scheduler);
        let channel = mailbox.open(ui);
        for text in ["one", "two", "three"] { mailbox.submit_request(channel, Command::Read(text)); }
        let commands = std.task.start(() => {
            var received: Array<Command> = [];
            for index in [0, 1, 2] { received = received.push(mailbox.next_request(channel).unwrap()); }
            return received;
        });
        let received = std.task.await(commands);
        if received != [Command::Read("one"), Command::Read("two"), Command::Read("three")] { abort("command ordering changed"); }
        std.io.println("PASS background commands preserve order with coalesced channel wakeups");
        if channel.drain().iter().any(event => event == Event::Ready) { abort("queued commands were reported as ready for input"); }
        let response = std.task.start(() => mailbox.next_answer(channel));
        var asking = false;
        while !asking {
            asking = channel.drain().iter().any(event => event == Event::Reply);
            if !asking { ui.wait(); }
        }
        mailbox.answer(channel, "yes");
        if std.task.await(response) != "yes\n" { abort("answer delivery changed"); }
        std.io.println("PASS a waiting reply wakes after its answer is committed");
        let release = std.task.start(() => mailbox.lend_terminal(channel, true));
        while !channel.needs_terminal() { ui.wait(); }
        mailbox.acknowledge(channel, true);
        std.task.await(release);
        let reopen = std.task.start(() => mailbox.lend_terminal(channel, false));
        while channel.needs_terminal() { ui.wait(); }
        mailbox.acknowledge(channel, false);
        std.task.await(reopen);
        if channel.terminal_lent() { abort("terminal ownership was not restored"); }
        std.io.println("PASS terminal handoff and return wake on acknowledgements without a timer");
        return 0;
    });
}

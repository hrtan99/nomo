module app.main;

import nomo.adapters.storage.conversations.NativeHistory;
import nomo.adapters.storage.journals.NativeAttempts;
import nomo.application.conversation.ports.{ConversationCatalog, ConversationWriter, new_control, new_turn_group};
import nomo.application.execution.attempts.{begin, dispatching};
import nomo.application.execution.ports.AttemptRepository;
import nomo.domain.attempts.AttemptKind;

public flow main(args: Array<string>) -> i32 ![
    Memory, Console, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>, Error<std.io.IOError>
] {
    let history = NativeHistory { control = None(), reply = None() };
    let session = history.create("/project", "Interrupted command");
    history.append(session.id, "user", "", "Earlier synthetic request", -1);
    let call = history.append(session.id, "tool_call", "command",
        "{\"program\":\"/usr/bin/wc\",\"arguments\":[\"-c\",\"index.html\"]}", -1);
    let control = new_control(new_turn_group(), "");
    let live = NativeAttempts { host = "fixture", control = Some(control) };
    let command = begin(live, session.id, AttemptKind::Command, "wc", call, call);
    dispatching(live, command.id);
    if !live.list(session.id, true).iter().all(item => !item.kind.requires_recovery() || live.running(item.id)) {
        abort("live command was offered for recovery");
    }
    let restarted = NativeAttempts { host = "", control = None() };
    if restarted.list(session.id, true).retain(item => item.kind.requires_recovery() && !restarted.running(item.id)).len() != 1 {
        abort("interrupted command was omitted");
    }
    std.io.println("PENDING_COMMAND_SEEDED");
    return 0;
}

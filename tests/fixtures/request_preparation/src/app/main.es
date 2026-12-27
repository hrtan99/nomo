module app.main;

import nomo.adapters.storage.conversations.{Data, NativeHistory};
import nomo.application.conversation.ports.ConversationCatalog;
import nomo.domain.conversation.StoredEvent;

public flow main(args: Array<string>) -> i32 ![
    Memory, Console, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>, Error<std.io.IOError>
] {
    let history = NativeHistory { control = None(), reply = None() };
    let session = history.create("/project", "Preparation fixture");
    let padding = std.text.join(Array::repeat(126, "abcdefghijklmnop"), "");
    var i: i64 = 0;
    while i < 331 {
        let id = std.text.from_i64(i);
        let key = session.id + ":" + id;
        let text = if i == 330 { "Preparation fixture ready" } else { "fixture-" + id + " " + padding };
        let role = if i == 330 { "assistant" } else if i % 2 == 0 { "edit_preview" } else { "tool" };
        Data.Chunks.put(key + ":0", text);
        Data.Events.put(key, StoredEvent { role, name = if i == 330 { "" } else { "fixture" }, call = -1, chunks = 1, complete = true });
        i = i + 1;
    }
    Data.Sessions.put(session.id, session { next_event = i });
    std.io.println("PREPARE_HISTORY_SEEDED");
    return 0;
}

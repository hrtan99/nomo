module nomo.adapters.storage.conversations;

import nomo.adapters.storage.prompts.{Inputs, PromptRecord};
import std.memory.{MemoryCursor, MemoryRegion, Store};

// This nominal type and module must match the original store declaration.
type SavedPrompt = { text: string, sent_at: Option<i128> };
alias LegacySchema = MemoryRegion<{ Prompts: Store<string, SavedPrompt> }>;
let Legacy = std.memory.region<LegacySchema>(stable_id = "nomo-user-prompts-v1", store = "user-prompts");

flow migrate(args: Array<string>) -> i32 {
    var cursor: Option<MemoryCursor> = None();
    while true {
        let page = Legacy.Prompts.page(cursor, 100);
        for entry in page.entries {
            let converted = PromptRecord.new(entry.value.text, entry.value.sent_at);
            match Inputs.Prompts.get(entry.key) {
                None() => { Inputs.Prompts.insert(entry.key, converted); },
                Some(existing) => {
                    if existing != converted { abort("Conflicting saved prompt during upgrade"); }
                },
            }
        }
        match page.cursor {
            Some(next) => { cursor = Some(next); },
            None() => { return 0; },
        }
    }
    return 0;
}

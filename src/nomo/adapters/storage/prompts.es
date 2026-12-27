module nomo.adapters.storage.prompts;

import std.memory.{MemoryRegion, Store};
// Keep the optional time at the API boundary. The disk record uses only
// primitive fields so its schema does not depend on std.option's identity.
public type PromptRecord = { text: string, timed: bool, unix_millis: i128 };

alias Schema = MemoryRegion<{ Prompts: Store<string, PromptRecord> }>;
public let Inputs = std.memory.region<Schema>(stable_id = "nomo-user-prompts-v2", store = "user-prompts");

impl PromptRecord {
    public flow new(text: string, sent_at: Option<i128>) -> PromptRecord {
        return PromptRecord { text, timed = sent_at.is_some(), unix_millis = sent_at.unwrap_or(0) };
    }

    public flow sent_at(self) -> Option<i128> {
        return if self.timed { Some(self.unix_millis) } else { None() };
    }
}

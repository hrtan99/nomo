module nomo.adapters.storage.tui;

import nomo.adapters.tui.controller.{Draft, DraftStore};

alias Schema = MemoryRegion<{ Drafts: Store<string, Draft> }>;
let Data = std.memory.region<Schema>(stable_id = "nomo-tui-drafts-v1", store = "tui-drafts");

public type NativeDrafts = {};

impl NativeDrafts ~ DraftStore {
    flow load(self, workspace: string) -> Draft ![Memory, Error<StorageError>] {
        return Data.Drafts.get(workspace).unwrap_or(Draft { left = "", right = "" });
    }

    flow save(self, workspace: string, draft: Draft) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        Data.Drafts.put(workspace, draft);
    }
}

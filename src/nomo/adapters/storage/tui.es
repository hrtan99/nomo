module nomo.adapters.storage.tui;

import nomo.adapters.tui.controller.{Draft, WorkbenchStore};

alias Schema = MemoryRegion<{ Drafts: Store<string, Draft> }>;
let Data = std.memory.region<Schema>(stable_id = "nomo-tui-drafts-v1", store = "tui-drafts");

alias ModelSchema = MemoryRegion<{ Models: Store<string, string> }>;
let Preferences = std.memory.region<ModelSchema>(stable_id = "nomo-session-models-v1", store = "session-models");

flow model_key(session: string, service: string) -> string {
    return session + "\n" + std.text.strip_suffix(service, "/").unwrap_or(service);
}

public type NativeWorkbench = {};

impl NativeWorkbench ~ WorkbenchStore {
    flow model(self, session: string, service: string) -> Option<string> {
        return Preferences.Models.get(model_key(session, service));
    }

    flow set_model(self, session: string, service: string, model: string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        Preferences.Models.put(model_key(session, service), model);
    }

    flow load(self, key: string) -> Option<Draft> ![Memory, Error<StorageError>] {
        return Data.Drafts.get(key);
    }

    flow save(self, key: string, draft: Draft) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        Data.Drafts.put(key, draft);
    }
}

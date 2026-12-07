module nomo.adapters.storage.tui;

import nomo.adapters.tui.controller.{Draft, ModelSubmission, ModelTransfer, ScheduledQueue, WorkbenchStore};

alias Schema = MemoryRegion<{ Drafts: Store<string, Draft> }>;
let Data = std.memory.region<Schema>(stable_id = "nomo-tui-drafts-v1", store = "tui-drafts");

alias QueueSchema = MemoryRegion<{ Messages: Store<string, Array<string>> }>;
let Outbox = std.memory.region<QueueSchema>(stable_id = "nomo-tui-queued-messages-v1", store = "queued-messages");

alias ModelSchema = MemoryRegion<{ Models: Store<string, string> }>;
let Preferences = std.memory.region<ModelSchema>(stable_id = "nomo-session-models-v1", store = "session-models");

flow model_key(session: string, service: string) -> string {
    return session + "\n" + std.text.strip_suffix(service, "/").unwrap_or(service);
}

public type NativeWorkbench = {};

alias SubmissionSchema = MemoryRegion<{ Sends: Store<string, ModelSubmission> }>;
let Submissions = std.memory.region<SubmissionSchema>(stable_id = "nomo-model-submission-v1", store = "model-submissions");

alias TransferSchema = MemoryRegion<{ Routes: Store<string, ModelTransfer> }>;
let Transfers = std.memory.region<TransferSchema>(stable_id = "nomo-tui-model-transfer-v2", store = "model-transfers");

impl NativeWorkbench {
    public flow stage(self, host: string, route: ModelTransfer) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        Transfers.Routes.insert(host, route);
    }

    public flow claim(self, host: string, session: string, model: string, service: string) -> Option<ModelTransfer> ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        match Transfers.Routes.get_entry(host) {
            Some(entry) => {
                let route = entry.value;
                if route.session != session || route.model != model || route.service != service { return None(); }
                Transfers.Routes.delete_versioned(host, entry.version);
                return Some(route);
            },
            None() => (),
        }
        // Finish an explicit send handed off by the previous application artifact.
        match Submissions.Sends.get_entry(host) {
            Some(entry) => {
                let send = entry.value;
                if send.session == session && send.model == model && send.service == service {
                    Submissions.Sends.delete_versioned(host, entry.version);
                    let queued = Outbox.Messages.get(session).unwrap_or([]);
                    Outbox.Messages.put(session, [send.text].extend(queued));
                    match Data.Drafts.get(session) {
                        Some(draft) => {
                            if draft.left + draft.right == send.text { Data.Drafts.put(session, Draft { left = "", right = "" }); }
                        },
                        None() => (),
                    }
                    return Some(ModelTransfer { session, model, service, pane = nomo.adapters.tui.workspace.Pane.Chat, scroll = 0, queues = [ScheduledQueue { session, model, messages = [send.text] }] });
                }
            },
            None() => (),
        }
        return None();
    }
}

impl NativeWorkbench ~ WorkbenchStore {
    flow queued(self, session: string) -> Array<string> ![Memory, Error<StorageError>] {
        return Outbox.Messages.get(session).unwrap_or([]);
    }

    flow save_queue(self, session: string, messages: Array<string>) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        Outbox.Messages.put(session, messages);
    }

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

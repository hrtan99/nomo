module nomo.adapters.storage.tui;

import nomo.adapters.tui.controller.{Draft, ModelTransfer, ModelSubmission};
import nomo.adapters.tui.core.ports as current;
import nomo.adapters.tui.io.storage as target;
import std.memory.{MemoryCursor, MemoryRegion, Store};

alias DraftSchema = MemoryRegion<{ Drafts: Store<string, Draft> }>;
let Drafts = std.memory.region<DraftSchema>(stable_id = "nomo-tui-drafts-v1", store = "tui-drafts");
alias SubmissionSchema = MemoryRegion<{ Sends: Store<string, ModelSubmission> }>;
let Sends = std.memory.region<SubmissionSchema>(stable_id = "nomo-model-submission-v1", store = "model-submissions");
alias TransferSchema = MemoryRegion<{ Routes: Store<string, ModelTransfer> }>;
let Routes = std.memory.region<TransferSchema>(stable_id = "nomo-tui-model-transfer-v2", store = "model-transfers");
alias MigrationSchema = MemoryRegion<{ Drafts: Store<string, bool>, Routes: Store<string, bool>, Sends: Store<string, bool> }>;
let Migration = std.memory.region<MigrationSchema>(stable_id = "nomo-tui-store-upgrade-v1", store = "tui-store-upgrade");

flow pane(old: nomo.adapters.tui.workspace.Pane) -> current.Pane {
    return match old {
        nomo.adapters.tui.workspace.Pane::Chat => current.Pane::Chat,
        nomo.adapters.tui.workspace.Pane::Activity => current.Pane::Activity,
        nomo.adapters.tui.workspace.Pane::Graph => current.Pane::Graph,
    };
}

flow migrate(args: Array<string>) -> i32 {
    var cursor: Option<MemoryCursor> = None();
    while true {
        let page = Drafts.Drafts.page(cursor, 100);
        for entry in page.entries {
            let key = entry.key;
            if Migration.Drafts.get(key) == Some(true) { continue; }
            let value = current.Draft { left = entry.value.left, right = entry.value.right };
            match target.Data.Drafts.get(entry.key) {
                None() => { target.Data.Drafts.insert(entry.key, value); },
                Some(saved) => if saved != value { abort("Conflicting TUI draft during upgrade"); } else { () },
            }
            Migration.Drafts.put(key, true);
        }
        match page.cursor { Some(next) => { cursor = Some(next); }, None() => { break; } }
    }
    cursor = None();
    while true {
        let page = Routes.Routes.page(cursor, 100);
        for entry in page.entries {
            let key = entry.key;
            if Migration.Routes.get(key) == Some(true) { continue; }
            let old = entry.value;
            let value = current.ModelTransfer { session = old.session, service = old.service, model = old.model,
                pane = pane(old.pane), scroll = old.scroll,
                queues = old.queues.iter().map(queue => current.ScheduledQueue { session = queue.session, model = queue.model, messages = queue.messages }).collect() };
            match target.Transfers.Routes.get(entry.key) {
                None() => { target.Transfers.Routes.insert(entry.key, value); },
                Some(saved) => if saved != value { abort("Conflicting TUI transfer during upgrade"); } else { () },
            }
            Migration.Routes.put(key, true);
        }
        match page.cursor { Some(next) => { cursor = Some(next); }, None() => { break; } }
    }
    cursor = None();
    while true {
        let page = Sends.Sends.page(cursor, 100);
        for entry in page.entries {
            let key = entry.key;
            if Migration.Sends.get(key) == Some(true) { continue; }
            let old = entry.value;
            let value = current.ModelSubmission { session = old.session, service = old.service, model = old.model, text = old.text };
            match target.Submissions.Sends.get(entry.key) {
                None() => { target.Submissions.Sends.insert(entry.key, value); },
                Some(saved) => if saved != value { abort("Conflicting TUI submission during upgrade"); } else { () },
            }
            Migration.Sends.put(key, true);
        }
        match page.cursor { Some(next) => { cursor = Some(next); }, None() => { break; } }
    }
    return 0;
}

module nomo.adapters.storage.conversations;

import nomo.adapters.storage.prompts.{PromptRecord, Inputs};
import nomo.adapters.codec.{ConversationCacheBytes, CachedMessageOverhead};
import nomo.domain.archives.{CopyKind, CopyPhase};
import nomo.application.conversation.ports.{ConversationCatalog, TranscriptReader, TranscriptPage, TranscriptMessage, ConversationReader, ConversationWriter, GenerationReservation, ResultPublication};
import nomo.application.editing.ports.MutationHistoryStore;
import nomo.application.scope.SessionContext;
import nomo.application.transfer.ports.CopyRepository;
import nomo.domain.archives.ConversationCopy;
import nomo.domain.conversation.{ChatMessage, ConversationLedger, PendingRequest, SavedSession, StoredEvent};
import nomo.domain.wire.encode;
import std.json.JsonValue;
import std.memory.{MemoryConflict, MemoryCursor, MemoryEntry, MemoryRegion, StorageError, Store};
import std.text.{TextBuilder, from_i64, from_usize, parse_i64, split_once, strip_prefix};

alias TitleSchema = MemoryRegion<{ Manual: Store<string, bool> }>;
let TitleOwnership = std.memory.region<TitleSchema>(stable_id = "nomo-conversation-title-ownership-v1", store = "conversation-title-ownership");

alias Schema = MemoryRegion<
    {
        Counters: Store<string, i64>,
        Selected: Store<string, string>,
        Sessions: Store<string, SavedSession>,
        Events: Store<string, StoredEvent>,
        Chunks: Store<string, string>,
    }
>;

public let Data = std.memory.region<Schema>(
    stable_id = "nomo-native-conversations-v1",
    store = "native-conversations"
);

alias CopySchema = MemoryRegion<{
    Jobs: Store<string, ConversationCopy>
}>;

public let Copies = std.memory.region<CopySchema>(
    stable_id = "nomo-native-conversation-copies-v1",
    store = "native-conversation-copies"
);

// Presentation metadata has its own identity so existing archives keep their storage schema.
alias TimeSchema = MemoryRegion<{ SentAt: Store<string, i128> }>;
let Times = std.memory.region<TimeSchema>(stable_id = "nomo-message-times-v1", store = "message-times");

// A short live prompt is immutable once accepted. Its body and display time share one receipt.
// Existing event headers and chunked payloads keep their original storage identity.
enum StoredMessage { Chunked(StoredEvent), Prompt(PromptRecord) }

flow stored_message(slot: string) -> Option<StoredMessage> {
    return match Data.Events.get(slot) {
        Some(event) => Some(StoredMessage::Chunked(event)),
        None() => Inputs.Prompts.get(slot).map(prompt => StoredMessage::Prompt(prompt)),
    };
}

flow prompt_message(prompt: PromptRecord, index: i64) -> ChatMessage {
    return ChatMessage { id = from_i64(index), role = "user", name = "", text = prompt.text };
}

flow sent_time(slot: string) -> Option<i128> {
    return match Times.SentAt.get(slot) {
        Some(time) => Some(time),
        None() => Inputs.Prompts.get(slot).and_then(prompt => prompt.sent_at()),
    };
}

flow timed_message(id: string, event: StoredEvent, message: ChatMessage, sent_at: Option<i128>) -> TranscriptMessage {
    let reply_to = if event.call >= 0 && (event.role == "assistant" || event.role == "error" || event.role == "tool"
        || event.role == "team_result" || event.role == "agent") {
        Some(std.text.parse_usize(from_i64(event.call)).unwrap())
    } else { None() };
    let elapsed = match (reply_to, sent_at, event.role != "tool" && event.role != "agent") {
        (Some(_), Some(end), true) => sent_time(key(id, event.call)).filter(start => start <= end)
            .map(start => std.runtime.time.Duration::from_millis(std.text.parse_u128(std.text.from_i128(end - start)).unwrap())),
        _ => None(),
    };
    return TranscriptMessage { reply_to, elapsed, message, sent_at };
}

flow tool_event(role: string) -> bool = role == "tool" || role == "tool_call" || role == "observation_call";

flow tool_failure(role: string, name: string) -> bool {
    return role == "error" && (name == "command" || name == "count_file");
}

flow visible_message(role: string, name: string) -> bool {
    return role == "user" || role == "assistant" || tool_event(role) || nomo.application.conversation.collaboration.is_event(role)
        || (role == "notice" && name == "workspace")
        || tool_failure(role, name) || (role == "error" && (name == "model" || name == "operation"));
}

flow tool_summary(event_key: string, event: StoredEvent) -> string {
    if event.chunks != 1 { return event.name; }
    let path = event.role == "observation_call" && (event.name == "read_file" || event.name == "list_directory"
        || event.name == "stat_file" || event.name == "project_instructions");
    if !path && event.name != "command" && event.name != "count_file" { return event.name; }
    let chunk = Data.Chunks.get(event_key + ":0").unwrap_or("");
    if chunk.length > 4096 { return event.name; }
    let detail = match std.json.parse(chunk) {
        Ok(JsonValue::String(value)) => if path { value } else { "" },
        Ok(JsonValue::Object(fields)) => match (event.role, fields.get("program"), fields.get("exit_code")) {
            ("observation_call", Some(JsonValue::String(_)), _) => match fields.get("arguments") {
                Some(JsonValue::Array(args)) => match args.iter().last() {
                    Some(JsonValue::String(file)) => std.text.strip_prefix(file, "./").unwrap_or(file),
                    _ => "",
                },
                _ => "",
            },
            ("tool_call", Some(JsonValue::String(program)), _) => {
                let arguments = match fields.get("arguments") {
                    Some(JsonValue::Array(values)) => std.text.join(values.iter().map(value => match value {
                        JsonValue::String(text) => text,
                        _ => std.json.stringify(value).unwrap(),
                    }).collect(), " "),
                    _ => "",
                };
                program + (if arguments == "" { "" } else { " " + arguments })
            },
            ("tool", _, Some(JsonValue::Number(code))) => {
                let number = std.json.stringify(JsonValue::Number(code)).unwrap();
                "exit " + std.text.strip_suffix(number, ".0").unwrap_or(number)
            },
            _ => "",
        },
        _ => "",
    };
    return if detail == "" { event.name } else { event.name + " · " + detail };
}

flow message_time() -> Option<i128> {
    return match std.runtime.time.now()? {
        Ok(value) => Some(value.unix_millis),
        Err(_) => None(),
    };
}

type HistoryPrefix = { session: string, first: i64, end: i64, bytes: usize, messages: Array<ChatMessage> };
// Shared by turn workers in one workbench. Keep one bounded immutable prefix.
public agent ConversationCache = { private slot: string, private text: string, private history: Option<HistoryPrefix> };
public flow conversation_cache() -> ConversationCache { return ConversationCache { slot = "", text = "", history = None() }; }
impl ConversationCache {
    flow prefix(self, session: string, first: i64, stop: i64) -> Option<HistoryPrefix> {
        return self.history.filter(old => old.session == session && old.first == first && old.end <= stop);
    }
    flow retain_history(var self, prefix: HistoryPrefix) -> unit {
        if prefix.bytes + self.slot.length + self.text.length <= ConversationCacheBytes {
            self.history = Some(prefix);
        }
    }
    flow remember(var self, slot: string, text: string) -> unit {
        // The reply and prefix share one agent. The reply is already durable
        // and can be read from its chunks if it doesn't fit here.
        let bytes = slot.length + text.length;
        if bytes > ConversationCacheBytes { return; }
        if bytes + self.history.map(prefix => prefix.bytes).unwrap_or(0) > ConversationCacheBytes {
            self.history = None();
        }
        self.slot = slot;
        self.text = text;
    }
    flow get(self, slot: string) -> Option<string> {
        return if self.slot == slot { Some(self.text) } else { None() };
    }
}
public type NativeHistory = { control: Option<nomo.application.conversation.ports.TurnControl>, reply: Option<ConversationCache> };

impl NativeHistory {
    flow changed(self) -> unit {
        match self.control {
            Some(control) => control.history_changed(),
            None() => (),
        }
    }
}

impl NativeHistory ~ GenerationReservation {
    flow reserve(self, id: string, compact: bool, context_bytes: usize) -> i64 ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        return reserve_generation(id, compact, context_bytes);
    }
}

impl NativeHistory ~ ResultPublication {
    flow prepare_result(self, id: string, role: string, name: string, call: i64) -> i64 ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        return reserve_result(id, role, name, call);
    }

    flow publish_result(self, id: string, index: i64, text: string) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ] {
        complete_result(id, index, text, self.reply, self.control);
        self.changed();
    }

    flow completed_role(self, id: string, index: i64) -> Option<string> {
        return match stored_message(key(id, index)) {
            Some(StoredMessage::Prompt(_)) => Some("user"),
            Some(StoredMessage::Chunked(event)) => if event.complete { Some(event.role) } else { None() },
            None() => None(),
        };
    }

    flow select_summary(self, id: string, index: i64, through: i64) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        adopt_summary(id, index, through);
    }

    flow finish_command(self, id: string, call: i64) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ] {
        handle tool_finished("command", call, "recorded result retained")
        with {
            SessionContext::current() => id;
        };
    }

    flow acknowledge(self, id: string, call: i64, note: string) -> i64 ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ] {
        return acknowledge_command(id, call, note);
    }
}

flow entry(id: string) -> MemoryEntry<string, SavedSession> {
    return match Data.Sessions.get_entry(id) {
        Some(value) => value,
        None() => abort("native session not found: " + id),
    };
}

flow key(id: string, index: i64) -> string = id + ":" + from_i64(index);

flow allocate() -> string {
    let counter = Data.Counters.get_entry("session");
    let number = match counter {
        Some(value) => value.value,
        None() => 0
    };
    match counter {
        Some(value) => {
            Data.Counters.put_versioned("session", number + 1, value.version);
        }
        None() => {
            Data.Counters.insert("session", number + 1);
        }
    }
    return "native-" + from_i64(number);
}

flow empty_session(id: string, workspace: string, title: string) -> SavedSession {
    return SavedSession {
        id,
        workspace,
        title,
        next_event = 0,
        first_user = -1,
        summary_event = -1,
        summary_through = -1,
        pending = "",
        ledger = ConversationLedger {
            turns = 0,
            compactions = 0,
            tools = 0,
            generation_allowance = 0,
            context_bytes = 0
        }
    };
}

impl NativeHistory ~ ConversationReader {
    flow load(self, id: string) -> SavedSession = entry(id).value;

    flow messages(self, id: string, after: i64, end: Option<i64>) -> Array<ChatMessage> {
        let stop = match end { Some(index) => index, None() => self.load(id).next_event };
        let prefix = self.reply.and_then(cache => cache.prefix(id, after, stop));
        var result: Array<ChatMessage> = prefix.map(old => old.messages).unwrap_or([]);
        var index = prefix.map(old => old.end).unwrap_or(after);
        var size = prefix.map(old => old.bytes).unwrap_or(id.length);
        var cacheable = self.reply.is_some();
        @limits([Iterations(2147483647)]) while index < stop {
            let message = read_message(id, index);
            result = result.push(message);
            index = index + 1;
            if cacheable {
                size = size + message.id.length + message.text.length + message.name.length + message.role.length + CachedMessageOverhead;
                cacheable = size <= ConversationCacheBytes && !(message.role == "system" && message.name == "archive_interrupted");
                if cacheable && index == stop {
                    self.reply.unwrap().retain_history(HistoryPrefix { session = id, first = after, end = stop, bytes = size, messages = result });
                }
            }
        }
        return result;
    }

    flow message(self, id: string, index: i64) -> ChatMessage = read_message(id, index);
}

impl NativeHistory ~ TranscriptReader {
    flow tool_history(self, id: string, end: i64) -> TranscriptPage {
        // Scan one bounded batch of headers. Chat bodies and send times are irrelevant to the graph.
        var earlier = end;
        var messages: Array<TranscriptMessage> = [];
        while earlier > 0 && end - earlier < 24 && messages.len() < 4 {
            earlier = earlier - 1;
            let slot = key(id, earlier);
            match Data.Events.get(slot) {
                Some(event) => {
                    let team = nomo.application.conversation.collaboration.is_event(event.role);
                    if !event.complete || !(team || tool_event(event.role) || tool_failure(event.role, event.name)) { continue; }
                    let message = if team { materialize(slot, earlier, event) } else {
                        ChatMessage { id = from_i64(earlier), role = event.role, name = event.name, text = tool_summary(slot, event) }
                    };
                    let reply_to = if event.call >= 0 { std.text.parse_usize(from_i64(event.call)).ok() } else { None() };
                    messages = messages.push(TranscriptMessage { message, reply_to, elapsed = None(), sent_at = None() });
                },
                None() => (),
            }
        }
        return TranscriptPage { earlier, messages = messages.reverse() };
    }


    flow transcript(self, id: string, first: i64, end: i64, count: Option<usize>) -> TranscriptPage {
        var earlier = end;
        var messages: Array<TranscriptMessage> = [];
        while earlier > first && Some(messages.len()) != count {
            earlier = earlier - 1;
            let event_key = key(id, earlier);
            match stored_message(event_key) {
                Some(StoredMessage::Prompt(prompt)) => {
                    messages = messages.push(TranscriptMessage { message = prompt_message(prompt, earlier),
                        sent_at = prompt.sent_at(), reply_to = None(), elapsed = None() });
                },
                Some(StoredMessage::Chunked(event)) => {
                    if event.complete && visible_message(event.role, event.name) {
                        let message = if tool_event(event.role) {
                            ChatMessage { id = from_i64(earlier), role = event.role, name = event.name,
                                text = tool_summary(event_key, event) }
                        } else {
                            match self.reply.and_then(cache => cache.get(event_key)) {
                                Some(text) => ChatMessage { id = from_i64(earlier), role = event.role, name = event.name, text },
                                None() => materialize(event_key, earlier, event),
                            }
                        };
                        let readable = if message.role == "assistant" {
                            message { text = nomo.domain.conversation.answer_text(message.text) }
                        } else if event.call < 0 && message.role == "error" && message.name == "operation"
                            && message.text == "The runtime stopped (exit 137). Check activity for work performed before it stopped." {
                            message { role = "notice", name = "workspace" }
                        } else { message };
                        messages = messages.push(timed_message(id, event, readable, Times.SentAt.get(event_key)));
                    }
                },
                None() => (),
            }
        }
        return TranscriptPage { earlier, messages = messages.reverse() };
    }
}

impl NativeHistory ~ ConversationWriter {
    flow append(self, id: string, role: string, name: string, text: string, call: i64) -> i64 ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ] {
        let index = append_event(id, role, name, text, call, true);
        self.changed();
        return index;
    }
}

impl NativeHistory ~ ConversationCatalog {
    flow rename(self, id: string, title: string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        rename(id, title);
    }

    flow create(self, workspace: string, title: string) -> SavedSession ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        let session = empty_session(allocate(), workspace, title);
        Data.Sessions.insert(session.id, session);
        Data.Selected.put(workspace, session.id);
        return session;
    }

    flow selected(self, workspace: string) -> Option<string> = Data.Selected.get(workspace);

    flow select(self, workspace: string, id: string) -> SavedSession ![Memory, Error<StorageError>] {
        let value = self.load(id);
        if value.workspace != workspace {
            abort("native session belongs to a different workspace");
        }
        match copy_status(id) {
            Some(job) => {
                if job.phase != CopyPhase::Ready {
                    abort("conversation copy is " + job.phase.wire() + "; use /resume-copy or /discard-copy");
                }
            },
            None() => (),
        }
        Data.Selected.put(workspace, id);
        return value;
    }

    flow sessions(self, workspace: string) -> Array<SavedSession> = stored_sessions(Some(workspace));

    flow all_sessions(self) -> Array<SavedSession> = stored_sessions(None());
}

flow stored_sessions(workspace: Option<string>) -> Array<SavedSession> {
    var result: Array<SavedSession> = [];
    var cursor: Option<MemoryCursor> = None();
    @limits([Iterations(2147483647)]) while true {
        let page = Data.Sessions.page(cursor, 100);
        result = result.extend(
            page.entries.iter().filter(
                item =>
                match workspace {
                    Some(path) => item.value.workspace == path,
                    None() => true
                }
            ).map(item => item.value).collect()
        );
        match page.cursor {
            Some(value) => {
                cursor = Some(value);
            }
            None() => {
                break;
            }
        }
    }
    return result;
}

flow reserve_event(id: string, role: string, name: string, call: i64, live: bool) -> i64 {
    while true {
        let before = entry(id);
        let value = before.value;
        let index = value.next_event;
        if live && role == "tool_call" && value.pending != "" {
            abort("resolve the pending native operation before starting another tool: " + value.pending);
        }
        let first = if role == "user" && value.first_user < 0 {
            index
        } else {
            value.first_user
        };
        let pending = if live && role == "tool_call" {
            key(id, index) + " " + name
        } else {
            value.pending
        };
        let ledger = value.ledger {
            tools = value.ledger.tools + if live && (role == "tool_call" || role == "observation_call") {
                1
            } else {
                0
            }
        };
        // Reserve first. An interrupted archive write remains a visible gap;
        // its index is never reused and no tool is dispatched before append finishes.
        let reserved = handle {
            Data.Sessions.put_versioned(id, value { next_event = index + 1, first_user = first, pending, ledger }, before.version);
            true
        } with {
            Error<MemoryConflict>::raise(_) => finish false;
            Error<StorageError>::raise(error) => {
                if error.code == "condition_conflict" { finish false; }
                perform Error::raise<StorageError>(error);
            };
        };
        if reserved { return index; }
    }
    abort("missing event reservation")
}

flow write_chunks(event_key: string, text: string, limit: usize) -> usize {
    if text == "" { return 0; }
    if text.length <= limit {
        Data.Chunks.put(event_key + ":0", text);
        return 1;
    }
    let input = text.utf8;
    var offset: usize = 0;
    var parts: usize = 0;
    @limits([Iterations(2147483647)]) while offset < input.length {
        var end = std.math.min(offset + limit, input.length);
        while end < input.length && input[end]?.unwrap() >= 128 && input[end]?.unwrap() < 192 { end = end - 1; }
        let part = std.codec.text.utf8_decode(input[offset, end)?.unwrap(), std.codec.text.Strict).unwrap();
        Data.Chunks.put(event_key + ":" + from_usize(parts), part);
        offset = end;
        parts = parts + 1;
    }
    return parts;
}

flow write_event(id: string, index: i64, role: string, name: string, text: string, call: i64, sent_at: Option<i128>, chunk_bytes: usize = 65536) -> unit {
    let event_key = key(id, index);
    // New slots are absent, and repair only enters with an incomplete slot.
    // Readers see the event once its chunks and timestamp are durable.
    let parts = match sent_at {
        Some(time) => std.task.run((scheduler: std.task.scheduler.SchedulerHandle) => {
            let timestamp = std.task.start(() => Times.SentAt.put(event_key, time));
            let count = write_chunks(event_key, text, chunk_bytes);
            std.task.await(timestamp);
            return count;
        }),
        None() => write_chunks(event_key, text, chunk_bytes),
    };
    Data.Events.put(event_key, StoredEvent {
        role,
        name,
        call,
        chunks = parts,
        complete = true
    });
}

flow append_event(id: string, role: string, name: string, text: string, call: i64, live: bool) -> i64 {
    let index = reserve_event(id, role, name, call, live);
    let sent_at = if live && visible_message(role, name) { message_time() } else { None() };
    if live && role == "user" && name == "" && call == -1 && text.length <= 65536 {
        Inputs.Prompts.insert(key(id, index), PromptRecord::new(text, sent_at));
    } else {
        write_event(id, index, role, name, text, call, sent_at);
    }
    return index;
}

public flow append_historical(id: string, role: string, name: string, text: string) -> i64
![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>] {
    return append_event(id, role, name, text, -1, false);
}

public flow read_message(id: string, index: i64) -> ChatMessage ![
    Memory,
    Error<StorageError>,
    Error<BudgetExceeded>
] {
    let event_key = key(id, index);
    let event = match stored_message(event_key) {
        Some(StoredMessage::Prompt(prompt)) => { return prompt_message(prompt, index); },
        Some(StoredMessage::Chunked(value)) => value,
        None() => {
            return ChatMessage {
                id = from_i64(index),
                role = "system",
                name = "archive_interrupted",
                text = "This archive record was reserved but not completed. Do not infer execution or retry a tool from this gap."
            };
        }
    };
    if !event.complete {
        return ChatMessage {
            id = from_i64(index),
            role = "system",
            name = "archive_interrupted",
            text = "This archive record is incomplete. No completed outcome is available; inspect retained state before proceeding."
        };
    }
    return materialize(event_key, index, event);
}

flow materialize(event_key: string, index: i64, event: StoredEvent) -> ChatMessage {
    if event.chunks == 1 {
        return ChatMessage { id = from_i64(index), role = event.role, name = event.name,
            text = match Data.Chunks.get(event_key + ":0") {
                Some(value) => value, None() => abort("native archive content chunk is missing"),
            } };
    }
    var text = TextBuilder::new();
    var part: usize = 0;
    @limits([Iterations(2147483647)]) while part < event.chunks {
        text.append(
            match Data.Chunks.get(event_key + ":" + from_usize(part)) {
                Some(value) => value,
                None() => abort("native archive content chunk is missing"),
            }
        );
        part = part + 1;
    }
    return ChatMessage {
        id = from_i64(index),
        role = event.role,
        name = event.name,
        text = text.build()
    };
}

public flow reserve_result(id: string, role: string, name: string, call: i64) -> i64
![Memory, Error<StorageError>, Error<MemoryConflict>] {
    let index = reserve_event(id, role, name, call, false);
    Data.Events.put(key(id, index), StoredEvent {
        role,
        name,
        call,
        chunks = 0,
        complete = false
    });
    return index;
}

public flow complete_result(id: string, index: i64, text: string, reply: Option<ConversationCache> = None(),
    control: Option<nomo.application.conversation.ports.TurnControl> = None()) -> unit
![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>] {
    let event = match Data.Events.get(key(id, index)) {
        Some(value) => value,
        None() => abort("reserved result not found"),
    };
    if !event.complete {
        let hot = reply.filter(cache => event.role == "assistant");
        // Each store call also encodes a recovery intent. Keep that work short
        // while the workbench is servicing the keyboard on the same Host.
        let sent_at = if visible_message(event.role, event.name) { message_time() } else { None() };
        if hot != None() {
            match control {
                Some(lane) => lane.receiving(id, timed_message(id, event,
                    ChatMessage { id = from_i64(index), role = event.role, name = event.name, text }, sent_at)),
                None() => (),
            }
        }
        write_event(id, index, event.role, event.name, text, event.call, sent_at,
            if hot != None() { 1024 } else { 65536 });
        match hot { Some(cache) => cache.remember(key(id, index), text), None() => () }
    }
}

public flow acknowledge_command(id: string, call: i64, note: string) -> i64
![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>] {
    let archive = NativeHistory { control = None(), reply = None() };
    if archive.load(id).pending != key(id, call) + " command" {
        abort("command recovery does not own the pending request");
    }
    let recovery_event = archive.append(id, "recovery", "command_outcome_unknown", note, call);
    let before = entry(id);
    let value = before.value;
    Data.Sessions.put_versioned(id, value {
        pending = ""
    }, before.version);
    return recovery_event;
}

public flow record<T>(role: string, name: string, value: T, call: i64) -> i64
![SessionContext::current, Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>] {
    let id = perform SessionContext::current();
    let text = match encode(value, "history conversion failed", "history encoding failed") {
        Ok(value) => value,
        Err(error) => abort(error),
    };
    let archive = NativeHistory { control = None(), reply = None() };
    return archive.append(id, role, name, text, call);
}

public flow tool_finished<T>(name: string, call: i64, result: T) -> unit
![SessionContext::current, Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>] {
    let id = perform SessionContext::current();
    let current = entry(id).value;
    if current.pending != key(id, call) + " " + name {
        abort("native completion does not match the pending request");
    }
    if !result_published(id, call, name) {
        record("tool", name, result, call);
    }
    let before = entry(id);
    let value = before.value;
    Data.Sessions.put_versioned(id, value {
        pending = ""
    }, before.version);
}

public flow result_published(id: string, call: i64, name: string) -> bool ![
    Memory,
    Error<StorageError>,
    Error<BudgetExceeded>
] {
    let current = entry(id).value;
    var index = call + 1;
    var published = false;
    @limits([Iterations(2147483647)]) while index < current.next_event {
        match Data.Events.get(key(id, index)) {
            Some(event) => {
                let result = event.role == "tool" || (event.role == "error" && name == "command");
                if event.complete && result && event.name == name && event.call == call {
                    published = true;
                    break;
                }
            },
            None() => (),
        }
        index = index + 1;
    }
    return published;
}

public flow pending_request(id: string) -> Option<PendingRequest> ![Memory, Error<StorageError>] {
    let value = entry(id).value;
    if value.pending == "" {
        return None();
    }
    let (reference, name) = match split_once(value.pending, " ") {
        Some(parts) => parts,
        None() => abort("invalid native pending reference"),
    };
    let raw = match strip_prefix(reference, id + ":") {
        Some(value) => value,
        None() => abort("pending reference belongs to another conversation"),
    };
    let call = match parse_i64(raw) {
        Ok(value) => value,
        Err(_) => abort("invalid pending event index"),
    };
    let complete = match Data.Events.get(key(id, call)) {
        Some(event) => event.complete,
        None() => false
    };
    return Some(PendingRequest {
        call,
        name,
        complete
    });
}

public flow rename(id: string, title: string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
    TitleOwnership.Manual.put(id, true);
    let before = entry(id);
    let value = before.value;
    Data.Sessions.put_versioned(id, value {
        title
    }, before.version);
}

impl NativeHistory ~ nomo.application.conversation.ports.ConversationTitleStore {
    flow name_automatically(self, id: string, title: string) -> bool ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        let before = entry(id);
        if TitleOwnership.Manual.get(id).unwrap_or(false) { return false; }
        if before.value.title != "New conversation" && before.value.title != "" { return false; }
        Data.Sessions.put_versioned(id, before.value { title }, before.version);
        return true;
    }
}

public flow reserve_generation(id: string, compact: bool, context_bytes: usize) -> i64
![Memory, Error<StorageError>, Error<MemoryConflict>] {
    let before = entry(id);
    let value = before.value;
    let old = value.ledger;
    let ledger = old {
        turns = old.turns + if compact {
            0
        } else {
            1
        },
        compactions = old.compactions + if compact {
            1
        } else {
            0
        },
        generation_allowance = old.generation_allowance + if compact {
            32768
        } else {
            131072
        },
        context_bytes
    };
    Data.Sessions.put_versioned(id, value {
        ledger
    }, before.version);
    return value.next_event - 1;
}

public flow publish_summary(id: string, text: string, through: i64) -> unit
![Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>] {
    let archive = NativeHistory { control = None(), reply = None() };
    let index = archive.append(id, "summary", "context_summary", text, -1);
    adopt_summary(id, index, through);
}

public flow adopt_summary(id: string, index: i64, through: i64) -> unit
![Memory, Error<StorageError>, Error<MemoryConflict>] {
    let event = match Data.Events.get(key(id, index)) {
        Some(value) => value,
        None() => abort("summary record missing"),
    };
    if !event.complete || event.role != "summary" {
        abort("summary record is incomplete");
    }
    let before = entry(id);
    let value = before.value;
    Data.Sessions.put_versioned(
        id,
        value {
            summary_event = index,
            summary_through = through
        },
        before.version
    );
}

public flow copy_status(id: string) -> Option<ConversationCopy> ![Memory, Error<StorageError>] {
    return Copies.Jobs.get(id);
}

public flow copy_job(id: string) -> ConversationCopy ![Memory, Error<StorageError>] {
    return match copy_status(id) {
        Some(value) => value,
        None() => abort("conversation copy not found"),
    };
}

public flow copy_jobs(workspace: string) -> Array<ConversationCopy> ![
    Memory,
    Error<StorageError>,
    Error<BudgetExceeded>
] {
    var jobs: Array<ConversationCopy> = [];
    var cursor: Option<MemoryCursor> = None();
    @limits([Iterations(2147483647)]) while true {
        let page = Copies.Jobs.page(cursor, 100);
        jobs = jobs.extend(
            page.entries.iter()
                .filter(item => item.value.workspace == workspace)
                .map(item => item.value).collect()
        );
        match page.cursor {
            Some(value) => {
                cursor = Some(value);
            }
            None() => {
                break;
            }
        }
    }
    return jobs;
}

public flow advance_copy(id: string, cursor: i64, phase: CopyPhase) -> ConversationCopy ![
    Memory,
    Error<StorageError>,
    Error<MemoryConflict>
] {
    let before = match Copies.Jobs.get_entry(id) {
        Some(value) => value,
        None() => abort("conversation copy missing"),
    };
    let old = before.value;
    let job = old {
        cursor,
        phase
    };
    Copies.Jobs.put_versioned(id, job, before.version);
    return job;
}

public flow ensure_copy_session(id: string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
    let job = copy_job(id);
    if job.phase == CopyPhase::Discarded {
        abort("conversation copy was discarded; retained content is historical only");
    }
    match Data.Sessions.get(id) {
        Some(_) => (),
        None() => {
            Data.Sessions.insert(id, empty_session(id, job.workspace, job.title));
        }
    }
}

public flow prepare_copy(
    workspace: string,
    title: string,
    kind: CopyKind,
    source: string,
    digest: bytes,
    total: i64
) -> ConversationCopy
![Memory, Error<StorageError>, Error<MemoryConflict>] {
    let job = ConversationCopy {
        id = allocate(),
        workspace,
        title,
        kind,
        source,
        digest,
        total,
        cursor = 0,
        phase = CopyPhase::Staging
    };
    // The durable job precedes its session. Neither creation selects the copy.
    Copies.Jobs.insert(job.id, job);
    return job;
}

public flow copy_event(id: string, index: i64, role: string, name: string, text: string) -> unit ![
    Memory,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<BudgetExceeded>
] {
    let current = entry(id).value;
    if index == current.next_event {
        reserve_event(id, role, name, -1, false);
    }
    else if index > current.next_event {
        abort("conversation copy has a noncontiguous target index");
    }
    match Data.Events.get(key(id, index)) {
        Some(event) => {
            if event.complete {
                return;
            }
        },
        None() => (),
    }
    // Only an unfinished copy uses deterministic slot repair. Ordinary live
    // events keep their reserved gaps; they are never replayed by this path.
    let sent_at = if visible_message(role, name) && index > 0 {
        let job = copy_job(id);
        if job.kind == CopyKind::Fork { sent_time(key(job.source, index - 1)) } else { None() }
    } else { None() };
    write_event(id, index, role, name, text, -1, sent_at);
}

public flow sealed_copy_source(id: string) -> Option<string> ![
    Memory,
    Error<StorageError>,
    Error<BudgetExceeded>
] {
    match stored_message(key(id, 0)) {
        Some(StoredMessage::Prompt(prompt)) => { return Some(prompt.text); },
        Some(StoredMessage::Chunked(event)) => {
            if event.complete {
                return Some(read_message(id, 0).text);
            }
        },
        None() => (),
    }
    return None();
}

public flow copy_summary(id: string, slot: i64) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
    let before = entry(id);
    let value = before.value;
    Data.Sessions.put_versioned(id, value {
        summary_event = slot,
        summary_through = -1
    }, before.version);
}

public flow copy_record_complete(id: string, index: i64) -> bool ![Memory, Error<StorageError>] {
    return match stored_message(key(id, index)) {
        Some(StoredMessage::Prompt(_)) => true,
        Some(StoredMessage::Chunked(value)) => value.complete,
        None() => abort("fork source record is incomplete"),
    };
}

impl NativeHistory ~ MutationHistoryStore {
    flow record(self, role: string, name: string, value: JsonValue, call: i64) -> i64 ![
        SessionContext::current,
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ] {
        return record(role, name, value, call);
    }

    flow finish(self, name: string, call: i64, value: JsonValue) -> unit ![
        SessionContext::current,
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ] {
        tool_finished(name, call, value);
    }

    flow pending(self, id: string) -> Option<PendingRequest> ![Memory, Error<StorageError>] = pending_request(id);

    flow published(self, id: string, call: i64, name: string) -> bool ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ] {
        return result_published(id, call, name);
    }
}

impl NativeHistory ~ CopyRepository {
    flow lookup(self, id: string) -> Option<ConversationCopy> ![Memory, Error<StorageError>] = copy_status(id);

    flow list(self, workspace: string) -> Array<ConversationCopy> ![
        Memory,
        Error<StorageError>,
        Error<BudgetExceeded>
    ] {
        return copy_jobs(workspace);
    }

    flow prepare(
        self,
        workspace: string,
        title: string,
        kind: CopyKind,
        source: string,
        digest: bytes,
        total: i64
    ) -> ConversationCopy ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        return prepare_copy(workspace, title, kind, source, digest, total);
    }

    flow ensure_session(self, id: string) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        ensure_copy_session(id);
    }

    flow advance(self, id: string, cursor: i64, phase: CopyPhase) -> ConversationCopy ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>
    ] {
        return advance_copy(id, cursor, phase);
    }

    flow event(self, id: string, index: i64, role: string, name: string, text: string) -> unit ![
        Memory,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<BudgetExceeded>
    ] {
        copy_event(id, index, role, name, text);
    }

    flow sealed(self, id: string) -> Option<string> ![Memory, Error<StorageError>, Error<BudgetExceeded>] {
        return sealed_copy_source(id);
    }

    flow summary(self, id: string, slot: i64) -> unit ![Memory, Error<StorageError>, Error<MemoryConflict>] {
        copy_summary(id, slot);
    }

    flow complete(self, id: string, index: i64) -> bool ![Memory, Error<StorageError>] {
        return copy_record_complete(id, index);
    }
}

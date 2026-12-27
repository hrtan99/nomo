module nomo.adapters.codec;

import nomo.domain.permissions.Rules;

import nomo.domain.archives.wire_export_outcome;
import nomo.domain.archives.wire_metadata;
import nomo.domain.conversation.wire_model_turn;
import nomo.application.conversation.ports.ContextProjection;
import nomo.application.sessions.ports.{RecordCodec, RecordEncoder};
import nomo.application.transfer.ports.ArchiveEncoding;
import nomo.application.workspace.ports.{ConfigurationOutput, EntriesCodec};
import nomo.domain.archives.{ArchiveDocument, Imported, LegacyArchive, PortableArchive};
import nomo.domain.conversation.{ChatMessage, ModelTurn};
import nomo.domain.harness.edit.history_bound;
import nomo.domain.sessions.checkpoints.{Checkpoint, Successor, checkpoint_decode, checkpoint_encode, successor_decode, successor_encode};
import nomo.domain.settings.{Settings, defaults, validate};
import nomo.domain.wire.encode;
import std.agent.message.Message;
import std.agent.prompt.{PromptEncode, PromptPart};
import std.codec.text.utf8_encode;
import std.crypto.sha256;
import std.json.{JsonValue, parse};

public type JsonConfigurationCodec = {};

impl JsonConfigurationCodec ~ EntriesCodec {
    flow fingerprint(self, raw: string) -> bytes ![] = configuration_fingerprint(raw);

    flow decode_json(self, text: string) -> Settings ![] = configuration_decode(text);

    flow observation(self, text: string) -> ConfigurationOutput ![] = observation(text);
}

// ABC commits an entire agent in one write (1 MiB). Reserve 256 bytes for
// record, option, array and string headers outside the individual messages.
public let ConversationCacheBytes: usize = 1048320;
// Four length-prefixed strings, up to seven padding bytes each, and one
// array directory entry. Callers account for the UTF-8 payload separately.
public let CachedMessageOverhead: usize = 68;

type EncodedHistory = { session: string, messages: Array<ChatMessage>, entries: string };
public agent RollingContext = { private previous: Option<EncodedHistory> };
public flow rolling_context() -> RollingContext { return RollingContext { previous = None() }; }

flow json_text(value: JsonValue) -> string {
    return match std.json.stringify(value) {
        Ok(text) => text,
        Err(_) => abort("context encoding failed"),
    };
}

impl RollingContext {
    flow encoded_history(var self, session: string, messages: Array<ChatMessage>) -> string {
        let previous = self.previous.filter(old => old.session == session && old.messages.len() <= messages.len()
            && messages.iter().take(old.messages.len()).collect() == old.messages);
        let count = previous.map(old => old.messages.len()).unwrap_or(0);
        let additions = messages.iter().skip(count).map(message => json_text(nomo.domain.wire.value(message))).collect();
        let suffix = std.text.join(additions, ",");
        let entries = match previous {
            Some(old) => if suffix == "" { old.entries } else { old.entries + "," + suffix },
            None() => suffix,
        };
        // JSON contains at least the original UTF-8 payload. Account for
        // both copies without traversing history again. A cache miss must
        // never change or shorten the context sent to the model.
        let bytes = session.length + 2 * entries.length + messages.len() * CachedMessageOverhead;
        if !additions.is_empty() && bytes <= ConversationCacheBytes {
            self.previous = Some(EncodedHistory { session, messages, entries });
        }
        return "[" + entries + "]";
    }
}

impl RollingContext ~ ContextProjection {
    flow encode(self, input: ModelTurn) -> string {
        if input.history.is_empty() { return json_text(wire_model_turn(input)); }
        let history = self.encoded_history(input.session, input.history);
        // Keep std.json's field order and escaping. Only the unchanged history has a reusable encoding.
        let envelope = match wire_model_turn(input { history = [] }) {
            JsonValue::Object(fields) => fields,
            _ => abort("model context must be an object"),
        };
        var ordered: std.collections.OrderedMap<string, JsonValue> = std.collections.OrderedMap::new();
        for (name, value) in envelope { ordered = ordered.insert(name, value); }
        var fields: Array<string> = [];
        for (name, value) in ordered.iter() {
            let body = if name == "history" { history } else { json_text(value) };
            fields = fields.push(json_text(JsonValue::String(name)) + ":" + body);
        }
        return "{" + std.text.join(fields, ",") + "}";
    }
}

// Keep framework encoding at the model boundary; domain and stored types stay passive.
public type JsonInput<T> = {
    value: T
};

impl JsonInput<T> ~ PromptEncode {
    public flow encode(self) -> PromptPart ![] {
        let text = match encode(
            self.value,
            "model input conversion failed",
            "model input JSON encoding failed"
        ) {
            Ok(text) => text,
            Err(error) => abort(error),
        };
        return PromptPart {
            text
        };
    }
}

public flow input<T>(value: T) -> JsonInput<T> ![] {
    return JsonInput {
        value
    };
}

public flow json<T>(value: T) -> string {
    return match encode(value, "archive conversion failed", "archive encoding failed") {
        Ok(text) => text,
        Err(error) => abort(error),
    };
}

public flow archive_decode(raw: string) -> Imported {
    let parsed = match parse(raw) {
        Ok(value) => value,
        Err(_) => abort("conversation archive must be JSON"),
    };
    let native: Option<Message<PortableArchive>> = Message::new(parsed).cast<PortableArchive>();
    match native {
        Some(converted) => {
            let source = converted.content;
            if source.format != "nomo-native-conversation-1" {
                abort("unsupported native conversation format");
            }
            let summary = match source.events.iter().filter(item => item.role == "summary").last() {
                Some(item) => item.text,
                None() => ""
            };
            return Imported {
                title = source.session.title,
                events = source.events,
                summary
            };
        }
        None() => (),
    }
    let legacy: Option<Message<LegacyArchive>> = Message::new(parsed).cast<LegacyArchive>();
    let source = match legacy {
        Some(value) => value.content,
        None() => abort("unsupported conversation archive shape"),
    };
    if source.format != "nomo-conversation-1" {
        abort("unsupported conversation format");
    }
    let events = source.events.iter().map(
        item =>
        ChatMessage {
            id = "",
            role = item.role,
            name = item.name,
            text = item.content
        }
    ).collect();
    return Imported {
        title = source.session.title,
        events,
        summary = source.session.summary
    };
}

public flow archive_fingerprint(raw: string) -> bytes = sha256(utf8_encode(raw));

public type JsonArchiveEncoding = {};

impl JsonArchiveEncoding ~ ArchiveEncoding {
    flow encode(self, document: ArchiveDocument) -> string ![] {
        return match document {
            ArchiveDocument::Metadata(value) => json(wire_metadata(value)),
            ArchiveDocument::Conversation(value) => json(value),
            ArchiveDocument::Outcome(value) => json(wire_export_outcome(value))
        };
    }

    flow decode(self, raw: string) -> Imported ![] = archive_decode(raw);

    flow fingerprint(self, raw: string) -> bytes ![] = archive_fingerprint(raw);
}

type Entry = {
    key: string,
    value: JsonValue
};

flow cast<T>(value: JsonValue, label: string) -> T {
    let result: Option<Message<T>> = Message::new(value).cast<T>();
    return match result {
        Some(value) => value.content,
        None() => abort("project configuration has an invalid field type: " + label),
    };
}

flow field<T>(values: Array<Entry>, name: string, fallback: T) -> T {
    return match values.iter().find(entry => entry.key == name) {
        Some(entry) => cast<T>(entry.value, name),
        None() => fallback,
    };
}

public flow configuration_decode(text: string) -> Settings {
    let root = match parse(text) {
        Ok(value) => cast<Array<Entry>>(value, "root entries"),
        Err(_) => abort("TOML decoder returned invalid JSON"),
    };
    let values = match root.iter().find(entry => entry.key == "project") {
        Some(entry) => cast<Array<Entry>>(entry.value, "project entries"),
        None() => root,
    };
    let base = defaults();
    let permissions: Array<Entry> = field(root, "permissions", []);
    let settings = Settings {
        permissions = Rules {
            automatic = field(permissions, "allow", base.permissions.automatic),
            ask = field(permissions, "ask", base.permissions.ask),
            deny = field(permissions, "deny", base.permissions.deny)
        },
        context_window = field(values, "context_window", base.context_window),
        max_output_tokens = field(values, "max_output_tokens", base.max_output_tokens),
        compact_ratio = field(values, "compact_ratio", base.compact_ratio),
        keep_messages = field(values, "keep_messages", base.keep_messages),
        command_timeout = field(values, "command_timeout", base.command_timeout),
        ignore = field(values, "ignore", base.ignore),
        instructions = field(values, "instructions", base.instructions),
        check = field(values, "check", base.check)
    };
    return validate(settings);
}

public flow configuration_fingerprint(text: string) -> bytes = sha256(utf8_encode(text));

public flow observation(text: string) -> ConfigurationOutput {
    return match parse(text) {
        Ok(value) => cast<ConfigurationOutput>(value, "cached observation"),
        Err(_) => abort("configuration observation is not JSON"),
    };
}

public type CheckpointEncoder = {};

public type CheckpointCodec = {};

impl CheckpointEncoder ~ RecordEncoder<Checkpoint> {
    flow encode(self, value: Checkpoint) -> Result<string, string> ![Error<IndexError>, Error<BudgetExceeded>] {
        return checkpoint_encode(value);
    }
}

impl CheckpointCodec ~ RecordCodec<Checkpoint> {
    flow encode(self, value: Checkpoint) -> Result<string, string> ![Error<IndexError>, Error<BudgetExceeded>] {
        return checkpoint_encode(value);
    }

    flow decode(self, raw: string) -> Result<Checkpoint, string> ![Error<IndexError>, Error<BudgetExceeded>] {
        return checkpoint_decode(raw);
    }
}

public type SuccessorEncoder = {};

public type SuccessorCodec = {};

impl SuccessorEncoder ~ RecordEncoder<Successor> {
    flow encode(self, value: Successor) -> Result<string, string> ![Error<IndexError>, Error<BudgetExceeded>] {
        return successor_encode(value);
    }
}

impl SuccessorCodec ~ RecordCodec<Successor> {
    flow encode(self, value: Successor) -> Result<string, string> ![Error<IndexError>, Error<BudgetExceeded>] {
        return successor_encode(value);
    }

    flow decode(self, raw: string) -> Result<Successor, string> ![Error<IndexError>, Error<BudgetExceeded>] {
        return successor_decode(raw);
    }
}

// Preserve the concrete input and all evidence; only verify its encoded bound.
public flow bounded_history<T>(value: T, kind: string) -> T {
    let converted: Option<Message<JsonValue>> = Message::new(value).cast<JsonValue>();
    history_bound(converted, 33554432, kind);
    return value;
}

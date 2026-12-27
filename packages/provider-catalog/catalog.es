module app.main;

import std.codec.text.{utf8_decode, Strict};
import std.http.codec.{HttpHeader, HttpWireRequest, HttpWireResponse, HttpResponseDecoder, HttpDecodeStep, encode_request};
import std.json.JsonValue;
import std.net.tcp.{Host, NetworkError, Port};
import std.stream.{StreamError, StreamRead};
import std.tls.{TlsError, TlsTrust};
import std.terminal.{TerminalEvent, TerminalSession, KeyCode, KeyKind, KeyModifier};
import std.text.{trim, chars, contains, ascii_lowercase};

type Setup;
impl Setup ~ std.fs.Region;

type Listing = { models: Array<string>, note: string };

flow field(value: JsonValue, name: string) -> Option<JsonValue> {
    return match value {
        JsonValue::Object(fields) => fields.get(name),
        _ => None(),
    };
}

flow valid(id: string) -> bool = id != "" && chars(id).all(c => c.to_u32() >= 33 && c.to_u32() < 127 && c != ',');

flow ids(value: JsonValue) -> Array<string> {
    let entries = match field(value, "data") {
        Some(JsonValue::Array(items)) => items,
        _ => { return []; },
    };
    return std.collections.unique(entries.iter().filter_map(entry => {
        return match field(entry, "id") {
            Some(JsonValue::String(id)) => if valid(id) { Some(id) } else { None() },
            _ => None(),
        };
    }).collect());
}

// Stop as soon as the HTTP message is complete, including on a persistent
// connection. The SDK decoder handles content-length and chunked responses.
flow response(stream: std.tls.TlsStream) -> Option<HttpWireResponse> ![Error<StreamError>, Error<std.runtime.time.TimeError>, std.effects.Clock] {
    var decoder = HttpResponseDecoder::new();
    var input = "".utf8;
    let start = std.runtime.time.monotonic();
    while input.length < 4194304 {
        let elapsed = std.runtime.time.elapsed(start).as_millis();
        if elapsed >= 6000 { break; }
        let timeout = Some(std.runtime.time.Duration::from_millis(6000 - elapsed));
        let chunk = std.stream.read(stream, 65536, timeout);
        let eof = match chunk {
            StreamRead::Data(data) => { input = std.bytes.concat([input, data]); false },
            StreamRead::Eof => true,
        };
        match decoder.decode(input, eof) {
            HttpDecodeStep::Complete(message, _) => { return Some(message); },
            HttpDecodeStep::NeedMore => if eof { break; } else { () },
            HttpDecodeStep::Malformed(_) => { break; },
        }
    }
    return None();
}

flow fetch(authority: string, target: string, key: string) -> Option<HttpWireResponse>
    ![Error<NetworkError>, Error<TlsError>, Error<StreamError>, Error<std.runtime.time.TimeError>, std.effects.Clock] {
    let (hostname, number) = std.text.split_once(authority, ":").unwrap_or((authority, "443"));
    let host = match Host::parse(hostname) { Ok(value) => value, Err(_) => { return None(); } };
    let port = Port::new(std.text.parse_u16(number).unwrap()).unwrap();
    let request = HttpWireRequest {
        method = "GET", target, version = "HTTP/1.1",
        headers = HttpHeader { name = "Host", value = authority } ::
            HttpHeader { name = "Authorization", value = "Bearer " + key } ::
            HttpHeader { name = "Accept", value = "application/json" } ::
            HttpHeader { name = "Connection", value = "close" } :: [],
        body = "".utf8,
    };
    let packet = match encode_request(request) {
        Ok(value) => value,
        Err(_) => { return None(); },
    };
    let timeout = Some(std.runtime.time.Duration::from_millis(4000));
    let tcp = std.net.tcp.connect(host, port, std.net.tcp.TcpOptions { timeout, nodelay = true });
    let defaults = std.tls.DefaultTlsConfig;
    let stream = std.tls.connect(tcp, host, defaults { timeout, trust = TlsTrust::Platform, alpn = ["http/1.1"] });
    std.stream.write_all(stream, packet, timeout);
    std.stream.flush(stream, timeout);
    let result = response(stream);
    std.stream.close(stream);
    return result;
}

flow lookup(service: string, key: string, fallback: Array<string>) -> Listing {
    let local = if fallback.is_empty() { "Enter a model ID." } else { "Showing local suggestions." };
    if service == "https://ark.cn-beijing.volces.com/api/coding/v3" {
        return Listing { models = fallback, note = "Ark Coding Plan  ·  local suggestions" };
    }
    let url = std.text.strip_prefix(service, "https://").unwrap();
    let (authority, path) = std.text.split_once(url, "/").unwrap_or((url, ""));
    let target = if path == "" { "/models" } else { "/" + path + "/models" };
    let reply = handle fetch(authority, target, key) with {
        Error<NetworkError>::raise(_) => finish None();
        Error<TlsError>::raise(_) => finish None();
        Error<StreamError>::raise(_) => finish None();
        Error<std.runtime.time.TimeError>::raise(_) => finish None();
    };
    let result = match reply {
        Some(message) => message,
        None() => { return Listing { models = fallback, note = "Could not retrieve models. " + local }; },
    };
    if result.head.status != 200 {
        let status = std.text.from_i32(result.head.status);
        return Listing { models = fallback, note = "Model list returned HTTP " + status + ". " + local };
    }
    let names = utf8_decode(result.body, Strict).ok().and_then(raw => std.json.parse(raw).ok()).map(value => ids(value)).unwrap_or([]);
    if names.is_empty() { return Listing { models = fallback, note = "No model IDs returned. " + local }; }
    let preferred = fallback.iter().take(1).filter(id => names.iter().any(item => item == id)).collect();
    return Listing { models = std.collections.unique(preferred.extend(names)), note = "Models returned by your provider" };
}

flow read_text(name: string) -> string {
    let bytes = std.fs.read_bytes_limited(std.fs.path<Setup>(name).unwrap(), 4194304);
    return utf8_decode(bytes, Strict).unwrap();
}

flow paint(terminal: TerminalSession, text: string) -> unit {
    std.terminal.write(terminal, ("\u{1b}[H\u{1b}[2K\r\n  \u{1b}[1;36mn o m o\u{1b}[0m   /   Choose default model\u{1b}[K\r\n\r\n  " + text + "\u{1b}[J").utf8);
    std.terminal.flush(terminal);
}

flow choose(terminal: TerminalSession, listing: Listing) -> Option<string> {
    var query = "";
    var cursor: usize = 0;
    while true {
        let find = ascii_lowercase(query);
        let items = listing.models.retain(id => contains(ascii_lowercase(id), find));
        let manual = valid(query) && !items.iter().any(item => item == query);
        let choices = if manual { items.push(query) } else { items };
        let size = std.terminal.size(terminal);
        let rows = if size.rows > 11 { std.math.min(size.rows - 10, 12) } else { 1 };
        let first = if cursor >= rows { cursor + 1 - rows } else { 0 };
        let width = if size.cols > 10 { size.cols - 8 } else { 1 };
        var lines = [listing.note, "", "Filter or enter ID   " + query + "▏", ""];
        for (i, id) in choices.iter().enumerate().skip(first).take(rows) {
            let prefix = if i == cursor { "\u{1b}[1;36m› " } else { "  " };
            let label = if manual && i == items.len() { "+ Use " + id } else { id };
            let shown = if label.length > width { std.text.get_byte_slice(label, [0, width)).unwrap() + "…" } else { label };
            lines = lines.push(prefix + shown + "\u{1b}[0m");
        }
        lines = lines.extend(["", "↑↓ select   Enter save   Esc cancel   Ctrl+U clear"]);
        paint(terminal, std.text.join(lines, "\u{1b}[K\r\n  "));
        match std.terminal.read_event(terminal) {
            Some(TerminalEvent::Paste(value)) => {
                let pasted = trim(value);
                if valid(pasted) { query = query + pasted; cursor = 0; }
            },
            Some(TerminalEvent::Key(key)) => {
                if key.kind == KeyKind::Release { continue; }
                let ctrl = key.modifiers.contains(KeyModifier::Ctrl);
                match key.code {
                    KeyCode::Escape => { return None(); },
                    KeyCode::Enter => { if !choices.is_empty() { return choices.get(cursor); } },
                    KeyCode::Up => { if cursor > 0 { cursor = cursor - 1; } },
                    KeyCode::Down => { if cursor + 1 < choices.len() { cursor = cursor + 1; } },
                    KeyCode::Backspace => {
                        if query != "" { query = std.text.get_byte_slice(query, [0, query.length - 1)).unwrap(); cursor = 0; }
                    },
                    KeyCode::Char(c) => {
                        if ctrl && (c == 'q' || c == 'c') { return None(); }
                        if ctrl && c == 'u' { query = ""; cursor = 0; }
                        let ch = std.text.from_char(c);
                        if !ctrl && valid(ch) { query = query + ch; cursor = 0; }
                    },
                    _ => (),
                }
            },
            None() => { return None(); },
            _ => (),
        }
    }
    return None();
}

public flow main(args: Array<string>) -> i32 ![
    std.effects.Terminal::open, std.effects.Terminal::close, std.effects.Terminal::read_event,
    std.effects.Terminal::write, std.effects.Terminal::flush, std.effects.Terminal::size,
    std.effects.Fs::read<Setup>, std.effects.Fs::atomic_replace<Setup>, std.effects.Clock,
    Error<std.terminal.TerminalError>, Error<std.fs.IOError>, Error<std.fs.ReadLimitError>
] {
    let service = args.get(0).unwrap();
    let previous = std.json.parse(read_text("suggestions.json")).unwrap();
    let fallback = match previous {
        JsonValue::Array(items) => items.iter().filter_map(item => match item {
            JsonValue::String(id) => if valid(id) { Some(id) } else { None() },
            _ => None(),
        }).collect(),
        _ => [],
    };
    let terminal = std.terminal.open();
    std.terminal.write(terminal, "\u{1b}[?2004h".utf8);
    paint(terminal, "Fetching models…");
    let listing = lookup(service, trim(read_text("key")), fallback);
    let selected = choose(terminal, listing);
    std.terminal.write(terminal, "\u{1b}[?2004l\u{1b}[0m".utf8);
    std.terminal.close(terminal);
    match selected {
        Some(id) => {
            let ordered = [id].extend(listing.models.retain(name => name != id));
            let models = JsonValue::Array(ordered.iter().map(name => JsonValue::String(name)).collect());
            std.fs.atomic_replace(std.fs.path<Setup>("models.json").unwrap(), std.json.stringify(models).unwrap().utf8);
        },
        None() => (),
    }
    return 0;
}

module gui.failure;

import std.codec.text.{Replace, utf8_decode};
import std.effects.Fs;
import std.fs.{Region, IOError, path, read_bytes};
import std.json.{JsonValue, parse};

public type TraceRoot;
impl TraceRoot ~ Region;

flow field(value: JsonValue, name: string) -> JsonValue {
    return match value {
        JsonValue.Object(fields) => fields.get(name).unwrap_or(JsonValue.Null),
        _ => JsonValue.Null,
    };
}

flow text(value: JsonValue) -> string {
    return match value {
        JsonValue.String(value) => value,
        _ => "",
    };
}

flow trace_error() -> string {
    let bytes = read_bytes(path<TraceRoot>("trace.json").unwrap());
    let trace = match parse(utf8_decode(bytes, Replace).unwrap()) {
        Ok(value) => value,
        Err(_) => { return ""; },
    };
    let events = match field(trace, "events") {
        JsonValue.Array(items) => items,
        _ => [],
    };
    var result = "";
    for event in events {
        let outcome = field(event, "outcome");
        if text(field(outcome, "code")) != "ProviderRejected" {
            continue;
        }
        let details = match field(outcome, "details") {
            JsonValue.Array(items) => items,
            _ => [],
        };
        for detail in details {
            if text(field(detail, "key")) == "status" {
                result = "[ERROR  ] Model provider returned HTTP " + text(field(detail, "value"))
                    + ". Check the API key, service URL and account quota before sending again.";
            }
        }
    }
    return result;
}

public flow describe() -> string ![Fs.read<TraceRoot>] {
    return handle trace_error() with {
        Error<IOError>.raise(_) => finish "";
    };
}

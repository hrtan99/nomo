module nomo.model_session_args;

import std.collections.len as count;
import std.text.{len, split};
import nomo.store_record.valid_id;
import nomo.session_state.Caps;
import nomo.model_tool_contract.{Limits, allowed_error, question_error};

public type Options = { verb: string, session_id: string, save_id: string, binding: string,
    input: string, next_save: string, generation: i32, allowed: Array<string>, caps: Caps, turn: Limits };
type Number = { signed: i32, size: usize };

// ASCII decimal only; constrain before arithmetic, including usize conversion.
flow number(value: string) -> Result<Number, string> {
    if len(value) == 0 || len(value) > 4 { return Err("invalid canonical bounded decimal"); }
    var signed: i32 = 0;
    var size: usize = 0;
    var digits: usize = 0;
    for character in split(value, "") limit Iterations(6) {
        if character != "" {
            if digits == 1 && signed == 0 { return Err("noncanonical decimal"); }
            let digit: i32 = match character { "0" => 0, "1" => 1, "2" => 2, "3" => 3, "4" => 4,
                "5" => 5, "6" => 6, "7" => 7, "8" => 8, "9" => 9, _ => { return Err("invalid decimal"); } };
            let sized: usize = match character { "0" => 0, "1" => 1, "2" => 2, "3" => 3, "4" => 4,
                "5" => 5, "6" => 6, "7" => 7, "8" => 8, "9" => 9, _ => 0 };
            signed = signed * 10 + digit; size = size * 10 + sized; digits = digits + 1;
        }
    }
    if signed > 8192 { return Err("decimal exceeds bounded limit"); }
    return Ok(Number { signed = signed, size = size });
}

public flow parse(args: Array<string>) -> Result<Options, string> {
    if count(args) < 1 || count(args) > 33 { return Err("expected bounded model-session arguments"); }
    let verb = args[0];
    if verb != "init" && verb != "save" && verb != "continue" && verb != "show" { return Err("expected init/save/continue/show"); }
    var id = ""; var save = ""; var binding = ""; var input = ""; var next = "";
    var allowed: Array<string> = [];
    var generation: i32 = -1;
    var steps: i32 = 3; var total: i32 = 6; var calls: i32 = 4; var tokens: i32 = 8192; var scan: i32 = 8192;
    var turn_calls: usize = 2; var turn_tokens: usize = 4096; var turn_scan: usize = 4096;
    var seen: Array<string> = [];
    var index: usize = 1;
    while index < count(args) limit Iterations(16) {
        let flag = args[index];
        for old in seen limit Iterations(16) { if flag == old { return Err("duplicate option"); } }
        seen = seen.push(flag);
        if index + 1 >= count(args) { return Err("missing option value"); }
        let value = args[index + 1];
        if flag == "--session" { id = value; }
        else if flag == "--save" { save = value; }
        else if flag == "--binding" { binding = value; }
        else if flag == "--input" { input = value; }
        else if flag == "--next-save" { next = value; }
        else if flag == "--allow" { if len(value) > 97 { return Err("allowlist too long"); } allowed = split(value, ","); }
        else {
            let parsed = match number(value) { Ok(value) => value, Err(error) => { return Err(error); } };
            if flag == "--steps" { steps = parsed.signed; }
            else if flag == "--budget" { total = parsed.signed; }
            else if flag == "--calls" { calls = parsed.signed; }
            else if flag == "--tokens" { tokens = parsed.signed; }
            else if flag == "--scan" { scan = parsed.signed; }
            else if flag == "--turn-calls" { turn_calls = parsed.size; }
            else if flag == "--turn-tokens" { turn_tokens = parsed.size; }
            else if flag == "--turn-scan" { turn_scan = parsed.size; }
            else if flag == "--generation" { generation = parsed.signed; }
            else { return Err("unknown option"); }
        }
        index = index + 2;
    }
    if !valid_id(id) || !valid_id(save) || !valid_id(binding) || allowed_error(allowed) != "" { return Err("explicit valid identity/binding/allowlist required"); }
    if steps < 1 || steps > 3 || total < 1 || total > 6 || calls > 4 || tokens > 8192 || scan > 8192 ||
        turn_calls > 2 || turn_tokens > 4096 || turn_scan > 4096 { return Err("model-session caps exceed supported ceilings"); }
    if verb == "save" || verb == "continue" {
        let invalid = question_error(input);
        if invalid != "" { return Err(invalid); }
    } else {
        for flag in seen limit Iterations(16) { if flag == "--input" { return Err("init/show forbid input"); } }
    }
    if verb == "continue" {
        if generation != 0 || !valid_id(next) || next == save { return Err("explicit generation 0 and distinct next save required"); }
    } else {
        for flag in seen limit Iterations(16) {
            if flag == "--generation" || flag == "--next-save" { return Err("generation/next-save only for continuation"); }
        }
    }
    return Ok(Options { verb = verb, session_id = id, save_id = save, binding = binding, input = input,
        next_save = next, generation = generation, allowed = allowed,
        caps = Caps { steps = total, turn_steps = steps, attempts = calls, tokens = tokens, scan_bytes = scan },
        turn = Limits { steps = steps, calls = turn_calls, tokens = turn_tokens, scan = turn_scan } });
}

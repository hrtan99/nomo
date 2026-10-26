module nomo.model_session_admin;

import std.io.println;
import std.memory.Missing;
import nomo.session_state.Request;
import nomo.model_session_args.parse;
import nomo.model_session_state.{initialized, check};
import nomo.model_session_store.{read, write};
import nomo.model_session_view.{load_current, rendered};

// Separate data-only entry, requiring neither a Model nor a File handler/key.
public flow run_admin(args: Array<string>) -> i32 ![Console, Memory, Error<StorageError>, Error<IndexError>, Error<IOError>] {
    let options = match parse(args) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    let requested = Request { session_id = options.session_id, mode = "model-tool", binding = options.binding, caps = options.caps };
    if options.verb == "init" {
        match read() { Some(_) => { println("REFUSED combined store already claimed; no repair"); return 3; } None() => {} }
        let created = initialized(options.session_id, options.save_id, options.binding, options.allowed, options.caps, options.turn);
        match check(created, created.row.snapshot, requested) { Err(error) => { println("REFUSED " + error); return 3; } Ok(_) => {} }
        match write(created, Missing) { Err(error) => { println("REFUSED " + error); return 3; } Ok(_) => {} }
        println("INITIALIZED model session; one initial and one successor turn permitted"); return 0;
    }
    if options.verb != "show" { println("REFUSED data-only entry requires init/show"); return 3; }
    let current = match load_current(options) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    let record = current.record;
    if options.allowed != record.allowed { println("REFUSED show allowlist differs from current checkpoint"); return 3; }
    let projected = match check(record, current.saved, requested) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    let observed = match read() { Some(value) => value, None() => { println("REFUSED combined row disappeared"); return 3; } };
    if observed.value != record || observed.version.opaque != current.version.opaque { println("REFUSED combined show changed"); return 3; }
    let output = match rendered(record, projected) { Ok(value) => value, Err(error) => { println("REFUSED " + error); return 3; } };
    println("SHOW " + output); return 0;
}

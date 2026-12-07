A synthetic 43-line, one-module program fails during compilation on the current official 0.30.0 SDK. It uses behavioral specs, a record containing dependency objects, typed Handler values and a scoped Task. There is no Nomo import, file/command operation, credential, model request or private data.

The effect checker rejects the generic record when it crosses the `run`/Task boundary:

```text
IncompleteEffectFacts: call effect selector specialization failed:
invalid callable environment: captured return projection [Field("entry")]
... (paths []) has no checked callable origins
```

Primary location: `return run(runtime);` in `launch`. `entry` is an object constrained by `Runner`; its method is called inside `application`. All required implementations have bodies. The explicit `Bindings` annotation is included.

Expected: compile this checked spec/Handler/Task composition, or identify a primary source-contract violation. The checker should retain the receiver and its generic-field projection. This reports a compiler diagnostic, not a runtime deadlock or scheduler defect. Execution was not reached.

Reproduce:

```sh
etas --no-config --cache off compile . --flow main -o /tmp/task-record-capture.artifact
```

`etas.toml`:

```toml
[package]
name = "task_record_capture"
version = "0.1.0"
edition = "2026"
[source]
root = "src"
[[bin]]
name = "task-record-capture"
module = "app.main"
flow = "main"
```

`src/app/main.es`:

```etas
module app.main;
effect Request { action work() -> i32; }
spec Runner { flow run(self) -> i32 ![Request]; }
spec Reader { flow read(self) -> i32 ![]; }
type Native = {};
impl Native ~ Runner { flow run(self) -> i32 { return perform Request.work(); } }
type History = {};
impl History ~ Reader { flow read(self) -> i32 { return 1; } }
type Bindings = { output: ![Request => []] };
spec HandlerSource { flow handlers(self, cb: () -> i32 ![]) -> Bindings ![]; }
type Source<R ~ Reader> = { history: R };
impl Source<R ~ Reader> ~ HandlerSource {
    flow handlers(self, cb: () -> i32 ![]) -> Bindings {
        let h: ![Request => []] = handler { Request.work() => self.history.read() + cb(); };
        return Bindings { output = h };
    }
}
spec SessionWorker { flow run(self) -> i32 ![]; }
type Runtime<R ~ Reader, E ~ Runner, B ~ HandlerSource> = { history: R, entry: E, bridge: B };
impl Runtime<R ~ Reader, E ~ Runner, B ~ HandlerSource> ~ SessionWorker {
    flow run(self) -> i32 {
        let history = self.history;
        let entry = self.entry;
        let bridge = self.bridge;
        let application: () -> i32 ![Request] = () => entry.run();
        let cb: () -> i32 ![] = () => history.read();
        let handlers: Bindings = bridge.handlers(cb);
        return application() with handlers.output;
    }
}
flow work<B ~ SessionWorker>(body: B) -> i32 { return body.run(); }
flow run<B ~ SessionWorker>(body: B) -> i32 {
    return std.task.run((scheduler: std.task.Scheduler) => {
        let launch = () => { let pending = std.task.start(() => work(body)); };
        launch();
        return 0;
    });
}
flow launch<R ~ Reader, E ~ Runner>(history: R, entry: E) -> i32 {
    let runtime = Runtime { history, entry, bridge = Source { history } };
    return run(runtime);
}
flow main(args: Array<string>) -> i32 { return launch(History {}, Native {}); }
```

Official, unmodified release graph, Linux/aarch64:
- CLI: `db2217be8416b93f4b260ac05548bd39bbbf68ca`
- Core: `199c784647c1ee5ceca1fae7f454ecef604dbe85`
- Frontend: `3088b4b6e776c90b1d7798504124a2f0d359537a`
- Interpreter: `50c0626982d44094f8169bc8d03a1d3bde8a9cd7`
- Official installed SDK, release build, std 0.14.0; no source override or compiler patch.
- Exit status: 1. Full downstream TUI composition reports the same captured-return-projection diagnostic at its generic task-service boundary.

The installed CLI/frontend match their public default-branch HEADs checked when filing. The source and exact diagnostics are retained in `examples/repros/task-record-capture-0300`; no downstream commit is claimed for this new reproduction yet.

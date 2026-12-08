Thank you for the official 0.30.1 update. Both original #113 and #114 repro packages now compile (exit 0) on the unmodified release SDK. The full downstream TUI still has remaining checked-origin diagnostics.

The original 43-line #113 case compiles on 0.30.1. Adding a distinct diagnostic dependency captured inside std.task.race still produces `captured return projection [Field("diagnostics")] ... has no checked callable origins` at `return run(runtime)`. The SessionWorker spec explicitly allows Async, Console and the required errors, and the implementation inherits its default argument from Diagnostics.

Here is the reduced positive case (59 lines); expected behavior is successful checked compilation. Observed exit status is 1.

`etas.toml`:

```toml
[package]
name = "task_race_diagnostics"
version = "0.1.0"
edition = "2026"
[source]
root = "src"
[[bin]]
name = "task-race-diagnostics"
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
spec SessionWorker { flow run(self) -> i32 ![std.task.Async, Console, Error<std.io.IOError>, Error<std.runtime.time.TimeError>]; }
spec Diagnostics { flow note(self, text: string, details: string = "") -> unit ![Console, Error<std.io.IOError>]; }
type NativeDiagnostics = {};
impl NativeDiagnostics ~ Diagnostics {
    flow note(self, text: string, details: string) -> unit { std.io.println(text + details); }
}
type Config = { trace: bool };
type Runtime<R ~ Reader, E ~ Runner, B ~ HandlerSource, D ~ Diagnostics> = { config: Config, history: R, entry: E, bridge: B, diagnostics: D };
impl Runtime<R ~ Reader, E ~ Runner, B ~ HandlerSource, D ~ Diagnostics> ~ SessionWorker {
    flow run(self) -> i32 {
        let history = self.history;
        let diagnostics = self.diagnostics;
        let config = self.config;
        let entry = self.entry;
        let bridge = self.bridge;
        let application: () -> i32 ![Request] = () => entry.run();
        let cb: () -> i32 ![] = () => history.read();
        let handlers: Bindings = bridge.handlers(cb);
        return std.task.race<i32, std.runtime.time.TimeError>([
            () => {
                if config.trace { diagnostics.note("start"); }
                let answer = application() with handlers.output;
                if config.trace { diagnostics.note("end"); }
                return answer;
            },
            () => 0,
        ]);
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
    let runtime = Runtime { config = Config { trace = true }, history, entry, bridge = Source { history }, diagnostics = NativeDiagnostics {} };
    return run(runtime);
}
flow main(args: Array<string>) -> i32 { return launch(History {}, Native {}); }
```

The actual diagnostics from this case are:

```text
error[effect::IncompleteEffectFacts]: call effect selector specialization failed: invalid callable environment: captured return projection [Field("diagnostics")] of {Parameter { owner: HirItemId(25), symbol: SymbolId(97) }, Parameter { owner: HirItemId(25), symbol: SymbolId(98) }} (paths []) has no checked callable origins
 --> /proof/task-diagnostics/src/app/main.es:57:12
  |     return run(runtime);
  |            ^ call effect selector specialization failed: invalid callable environment: captured return projection [Field("diagnostics")] of {Parameter { owner: HirItemId(25), symbol: SymbolId(97) }, Parameter { owner: HirItemId(25), symbol: SymbolId(98) }} (paths []) has no checked callable origins
error[effect::EscapedEffect]: frontend rejected this effect behavior: UnresolvedEffect
 --> /proof/task-diagnostics/src/app/main.es:59:1
  | flow main(args: Array<string>) -> i32 { return launch(History {}, Native {}); }
  | ^ frontend rejected this effect behavior: UnresolvedEffect
error[effect::EscapedEffect]: frontend rejected this effect behavior: UnresolvedEffect
 --> /proof/task-diagnostics/src/app/main.es:55:1
  | flow launch<R ~ Reader, E ~ Runner>(history: R, entry: E) -> i32 {
  | ^ frontend rejected this effect behavior: UnresolvedEffect
warning[effect::RuntimeRequiredInPhase1]: checked HIR execution requires interpreter orchestration: host={}, features={EffectHandler, TaskScheduler}
 --> /proof/task-diagnostics/src/app/main.es:48:1
  | flow run<B ~ SessionWorker>(body: B) -> i32 {
  | ^ checked HIR execution requires interpreter orchestration: host={}, features={EffectHandler, TaskScheduler}
```

Official graph: CLI `2dce10fbc517a4cf85301b31b7474b94b2100015`, frontend `9b6fa4be8cd9f93657d6efc2c7003fe48e40d5e1`, core `199c784647c1ee5ceca1fae7f454ecef604dbe85`, interpreter `53ae643931c063c851098d0afbe26af8145e3aee`; std 0.14.0, Linux/aarch64, release with eight build jobs. No source override or SDK patch. The checked SDK binary SHA-256 is `54f581a47958dacd68912876c01eca4d997dd7fb3c497705ac5c947f542331f4`. The package has no Nomo import, private data, credentials, model or filesystem/command operation.

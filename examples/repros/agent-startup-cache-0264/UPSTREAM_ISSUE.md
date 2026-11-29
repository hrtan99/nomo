# 0.26.4: reachable agent calls prevent full run-entry reuse, so opening a tiny saved conversation repeats compiler preparation

Filed as [etas-project/etas-frontend#107](https://github.com/etas-project/etas-frontend/issues/107).

The ordinary `etas run` checked-entry cache excludes programs with frozen agent
call boundaries. This is a startup/distribution capability request, not a claim
that a two-message SQLite history itself takes seconds to decode.

## Positive minimal reproduction

Use this `etas.toml` and the `src/app/main.es` below. The program contains a
reachable agent call behind a runtime argument condition. Run with no arguments:
the agent is never invoked and main returns 0. The configured model uses a dummy
key and localhost port 1; the model policy is deny. Both measured executions
completed, and both traces contain zero model requests. Networking was disabled.

```toml
[package]
name = "agent-startup-cache"
version = "0.1.0"
edition = "2026"
[source]
root = "src"
[runtime]
default_profile = "offline"
[runtime.profiles.offline.model]
adapter = "openai"
model = "synthetic-unused"
base_url = "http://127.0.0.1:1/v1"
api_key_env = "SYNTHETIC_KEY"
allow_private = true
[runtime.profiles.offline.policy]
mode = "local-static"
rules = ["agentic=allow", "model=deny"]
[[bin]]
name = "agent-startup-cache"
module = "app.main"
flow = "main"
```

```etas
module app.main;

type Answer = { text: string };

agent Coder = {};
impl Coder {
    public flow run(self) -> Answer {
        return perform infer<Answer>(Prompt.new().system(Trusted("Synthetic cache example.")));
    }
}

public flow main(args: Array<string>) -> i32 ![Agentic] {
    if !args.is_empty() {
        let answer = (Coder {}).run();
        return 1;
    }
    return 0;
}
```

From the example directory, with the official installed SDK:

```sh
task_cache_dir="$(mktemp -d)"
export XDG_CACHE_HOME="$task_cache_dir/host"
export SYNTHETIC_KEY=synthetic-unused
etas --no-config --cache read-write --cache-root "$task_cache_dir/frontend" \
  --profile-out "$task_cache_dir/first.json" \
  run . --allow-effects --trace-out "$task_cache_dir/first.trace.json"
etas --no-config --cache read-write --cache-root "$task_cache_dir/frontend" \
  --profile-out "$task_cache_dir/second.json" \
  run . --allow-effects --trace-out "$task_cache_dir/second.trace.json"
```

Observed profile totals for the small reproduction:

| Run | Status | Profile total | `run.entry_cache_hit` | Model requests |
| --- | --- | --- | --- | --- |
| First | ok | 0.742 s | 0 | 0 |
| Second | ok | 0.722 s | 0 | 0 |

The small program establishes the cache eligibility behavior, not the much
larger application's absolute preparation cost.

## Application impact and profiling

Public consumer: [Nomo dbcd115](https://github.com/hrtan99/nomo/tree/dbcd115).
Its synthetic startup test imports just two short messages, then opens that
conversation in fresh processes. No model request is made. The SDK and source
mount are read-only. Both `--cache-root` and the separate SDK checked-run cache
under `XDG_CACHE_HOME` are persisted between launches.

| Configuration | TUI first frame | Conversation ready | After first frame |
| --- | --- | --- | --- |
| Cache disabled | 3.045 s | 22.165 s | 19.120 s |
| Cold persistent caches | 3.306 s | 23.801 s | 20.495 s |
| Warm persistent caches | 0.582 s | 17.123 s | 16.541 s |

The GUI reuses its entry; the application that contains the agent still does
not. A separate successful warm `native_gui --latest --status` run against the
same synthetic database reports:

- CLI profile total: 17.304 s.
- `frontend.check`: 15.178 s.
- `RunEffectPipelinePass`: 11.302 s (nested in frontend time; do not add).
- `interpreter.eval`: 0.266 s.
- `run.entry_cache_hit`: 0.

These are single observations on Linux/aarch64 in Docker with a 4-CPU/4-GiB
limit. They are not an iTerm2 benchmark, a general performance guarantee, or a
minimal reproduction of the application's 15-second compilation cost.

## Relevant implementation and request

[`run_cache/entry.rs`](https://github.com/etas-project/etas-frontend/blob/9bc454c6e65e7d858e669ab9cdb0338e73e4a87d/crates/etas_frontend/src/run_cache/entry.rs)
requires `frozen_agent_call_boundaries.is_empty()` in `eligible`. Its
`Revision::capture` also excludes these boundaries. The current default-branch
source still contains this condition. The ordinary CLI validates source and SDK
identity, then recompiles when the full entry cannot be reused.

Could Etas provide a supported distribution/startup path for agent programs
that reuses their checked program and execution plan across processes? It should
preserve frozen agent definitions, tool metadata, effect validation, runtime
policy and source/SDK invalidation. A diagnostic cache-miss reason would also
help distinguish an unsupported program shape from a bad cache configuration.

We have not bypassed the eligibility check, patched compiler sources, removed
effect checks or replayed a running checkpoint as a replacement for startup.

## Exact official graph

- CLI 0.26.4: `30d0837e77149b595715ca17afe6321d040b264e`.
- Frontend: `9bc454c6e65e7d858e669ab9cdb0338e73e4a87d`.
- Core: `79574e057fcdfb681069cc6b18ca7d11dafb7645`.
- Interpreter: `c8165aaf5aeb611b944d3b9d8a4fee7b084ff9c7`.
- Standard library: 0.12.2.

Only synthetic source, timings, public revisions and public source links are
included here. No user conversation, private project content or real credentials
are needed.

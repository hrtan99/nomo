# Runtime model profiles cannot configure a bounded request deadline

Submitted as https://github.com/etas-project/etas/issues/1 on 2026-09-04.

## Summary

Etas runtime model profiles expose adapter, model, base URL, API-key environment name, private-resolution, and retry settings, but not a request deadline. A local OpenAI-compatible model that needs more than the fixed transport window therefore fails even when it is healthy and eventually returns a valid response.

This is a configuration/design gap rather than a claim that the current implementation violates an existing specification.

## Environment

- Etas CLI: `etas 0.1.0`
- `etas` revision: `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca`
- resolved `etas-core` revision: `a1636207a8c5c2aadbebf11543871ab058d86e00`
- OS: Ubuntu 26.04 LTS, Linux `aarch64`
- Reproduction lockfile: absent; the standalone project has no package dependencies

The revisions are included because the CLI has no release tag and its `0.1.0` version alone does not uniquely identify the source and resolved transport implementation.

## Reproduction

Create this minimal project.

`etas.toml`:

```toml
[package]
name = "etas-model-deadline-repro"
version = "0.1.0"
edition = "2026"

[source]
root = "src"

[runtime]
default_profile = "slow-model"

[runtime.profiles.slow-model]
boundary_policy = "model-deadline-repro"

[runtime.profiles.slow-model.model]
adapter = "omlx-openai"
model = "slow-model"
base_url = "http://127.0.0.1:18851/v1"
api_key_env = "ETAS_REPRO_API_KEY"

[runtime.profiles.slow-model.model.retry]
attempts = 1
delay_ms = 0

[runtime.profiles.slow-model.policy]
mode = "local-static"
rules = ["model=allow"]

[[bin]]
name = "model-deadline-repro"
module = "app.main"
flow = "main"
```

`src/app/main.es`:

```etas
module app.main;

@limits([Tokens(64)])
agent ModelProbe(input: string) -> string
{
    return Prompt.new()
        .system(Trusted("Return one short response."))
        .data(input);
}

flow main(args: Array<string>) -> i32
{
    let response = ModelProbe.run("MODEL_DEADLINE_REPRO");
    if response == "" {
        return 1;
    }
    return 0;
}
```

Save this as `slow_model.py`; it listens only on loopback, waits six seconds, and returns a valid OpenAI-compatible completion:

```python
import json
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

class Handler(BaseHTTPRequestHandler):
    def log_message(self, _format, *_args):
        return

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        self.rfile.read(length)
        time.sleep(6)
        body = json.dumps({
            "id": "deadline-repro",
            "object": "chat.completion",
            "model": "slow-model",
            "choices": [{
                "index": 0,
                "message": {"role": "assistant", "content": "OK"},
                "finish_reason": "stop",
            }],
            "usage": {"prompt_tokens": 8, "completion_tokens": 1, "total_tokens": 9},
        }).encode()
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        try:
            self.wfile.write(body)
        except BrokenPipeError:
            pass

ThreadingHTTPServer(("127.0.0.1", 18851), Handler).serve_forever()
```

Start the server in one terminal, then run Etas in another:

```bash
python3 slow_model.py
```

```bash
export ETAS_REPRO_API_KEY=ETAS_REPRO_FAKE_TOKEN
time etas run . --profile slow-model --allow-effects --budget-tokens 64
```

The downstream reproduction package additionally contains an assertion harness. No external network or real credential is required.

Observed result:

```text
STDERR: error[interpreter::RuntimeFailure]: ... HTTP request failed ...
EXIT: 3
ELAPSED_SECONDS: 4-5
ETAS-0001 reproduced: model deadline is fixed and not configurable
```

## Expected

A named runtime model profile can select an explicit, validated, bounded request deadline. The effective non-secret value is included in the printed runtime-profile fingerprint, remains distinct from retries and Agent token budgets, and preserves cancellation.

## Actual

`RuntimeModelProfile` has no deadline field. The CLI constructs the model adapter without a timeout override, and `etas-core` uses `TimeoutConfig::local()` (`500 ms` connect, `2 s` read, `2 s` write) as the fixed request window. The healthy six-second response fails with exit `3` and `HTTP request failed` near 4.5 seconds.

## Impact and workaround

This blocks a P0 local-model path using Qwen 3.5 9B. The downstream project temporarily needs a small, fingerprinted Etas patch that adds a bounded profile setting. That patch must be removed when upstream exposes equivalent configuration and the affected regression matrix passes without it.

## Additional context

- Current runtime profile example: https://github.com/etas-project/etas/blob/3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca/README.md#runtime-profiles
- Profile definition: https://github.com/etas-project/etas/blob/3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca/crates/etas_package/src/manifest/mod.rs#L223-L238
- Transport timeout: https://github.com/etas-project/etas-core/blob/a1636207a8c5c2aadbebf11543871ab058d86e00/crates/etas_host/src/transport/timeout.rs

Duplicate search on 2026-09-04 found no existing Issues in `etas-project/etas`.

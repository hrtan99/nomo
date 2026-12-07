# OpenAI-compatible model adapters cannot express provider-specific request options

Submitted as https://github.com/etas-project/etas-core/issues/1 on 2026-09-04.

## Summary

The `omlx-openai` adapter cannot express omlx's request-scoped Qwen thinking control:

```json
{"chat_template_kwargs":{"enable_thinking":false}}
```

Runtime model profiles expose no bounded provider-options field, and the encoded OpenAI-compatible request omits `chat_template_kwargs`. This is a provider-option design gap, not a claim that the current implementation violates an existing specification.

## Environment

- Etas CLI: `etas 0.1.0`
- `etas` revision: `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca`
- `etas-core` revision: `a1636207a8c5c2aadbebf11543871ab058d86e00`
- omlx measured by the downstream integration: `0.6.4`
- OS: Ubuntu 26.04 LTS, Linux `aarch64`
- Reproduction lockfile: absent; the standalone project has no package dependencies

The revisions are included because the CLI has no release tag and its `0.1.0` version alone does not uniquely identify the adapter implementation.

## Reproduction

Create this minimal project.

`etas.toml`:

```toml
[package]
name = "etas-omlx-thinking-option-repro"
version = "0.1.0"
edition = "2026"

[source]
root = "src"

[runtime]
default_profile = "requires-thinking-option"

[runtime.profiles.requires-thinking-option]
boundary_policy = "thinking-option-repro"

[runtime.profiles.requires-thinking-option.model]
adapter = "omlx-openai"
model = "qwen-thinking-model"
base_url = "http://127.0.0.1:18852/v1"
api_key_env = "ETAS_REPRO_API_KEY"

[runtime.profiles.requires-thinking-option.model.retry]
attempts = 1
delay_ms = 0

[runtime.profiles.requires-thinking-option.policy]
mode = "local-static"
rules = ["model=allow"]

[[bin]]
name = "omlx-thinking-option-repro"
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
    let response = ModelProbe.run("OMLX_THINKING_OPTION_REPRO");
    if response == "" {
        return 1;
    }
    return 0;
}
```

Save this as `requires_option.py`; it listens only on loopback, prints whether the required field is present, and returns HTTP 422 unless it is explicitly false:

```python
import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

class Handler(BaseHTTPRequestHandler):
    def log_message(self, _format, *_args):
        return

    def do_POST(self):
        length = int(self.headers.get("Content-Length", "0"))
        request = json.loads(self.rfile.read(length))
        thinking = request.get("chat_template_kwargs", {}).get("enable_thinking")
        print("chat_template_kwargs.enable_thinking:", repr(thinking), flush=True)
        status = 200 if thinking is False else 422
        value = (
            {
                "id": "thinking-option-repro",
                "object": "chat.completion",
                "model": "qwen-thinking-model",
                "choices": [{
                    "index": 0,
                    "message": {"role": "assistant", "content": "OK"},
                    "finish_reason": "stop",
                }],
                "usage": {"prompt_tokens": 8, "completion_tokens": 1, "total_tokens": 9},
            }
            if status == 200
            else {"error": {"message": "enable_thinking=false required"}}
        )
        body = json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

ThreadingHTTPServer(("127.0.0.1", 18852), Handler).serve_forever()
```

Start the server in one terminal, then run Etas in another:

```bash
python3 requires_option.py
```

```bash
export ETAS_REPRO_API_KEY=ETAS_REPRO_FAKE_TOKEN
etas run . --profile requires-thinking-option --allow-effects --budget-tokens 64
```

The downstream reproduction package additionally contains an assertion harness. No external network, real model, or real credential is required.

Observed result:

```text
STDERR: error[interpreter::RuntimeFailure]: ... OpenAI-compatible endpoint returned an error status ...
EXIT: 3
REQUEST_FIELD: chat_template_kwargs absent
ETAS-0002 reproduced: omlx thinking-control option cannot be expressed
```

## Expected

An OpenAI-compatible runtime model profile can express an explicitly bounded, non-secret provider option for `chat_template_kwargs.enable_thinking=false`; the adapter includes it in the request and the effective option is represented correctly in the runtime-profile fingerprint. A provider-specific typed field would also satisfy the use case.

## Actual

`RuntimeModelProfile` has no provider-option field. `encode_openai_chat_request_with_dialect` serializes model, messages, temperature, maximum output tokens, metadata, tools, tool choice, and response format, but cannot add `chat_template_kwargs`. The reproduction server therefore returns HTTP 422 and Etas exits `3`.

## Impact and workaround

For Qwen 3.5 9B under omlx, prompt text such as `/no_think` did not disable thinking, while the API extension did. Default thinking exhausts small Agent token budgets and increases latency. The approved narrow mitigation is a fingerprinted per-model omlx profile that forces thinking off server-side. It can be removed when the Etas adapter can express and verify the setting per request.

## Additional context

- Etas profile definition: https://github.com/etas-project/etas/blob/3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca/crates/etas_package/src/manifest/mod.rs#L223-L238
- OpenAI-compatible request encoder: https://github.com/etas-project/etas-core/blob/a1636207a8c5c2aadbebf11543871ab058d86e00/crates/etas_host/src/model/openai.rs#L151-L220
- omlx request field implementation: https://github.com/jundot/omlx/blob/main/omlx/engine/batched.py

Duplicate search on 2026-09-04 found no existing Issues in `etas-project/etas-core`.

# ETAS-0002 Regression: omlx Thinking-Control Provider Option

This standalone project verifies the merged fix with the `omlx-openai` adapter against a loopback-only server that requires `chat_template_kwargs.enable_thinking=false`. The Etas runtime profile sets the typed `enable_thinking = false` option and the encoded request carries it to the provider.

Run from the Nomo repository root in the canonical container:

```bash
./scripts/container-shell.sh /workspace/examples/repros/ETAS-0002/reproduce.sh
```

The harness succeeds only when it observes Etas exit `0`, a successful run value, no error output, and a captured request containing `chat_template_kwargs.enable_thinking=false`. It contains no real credential; `ETAS_REPRO_FAKE_TOKEN` is a public sentinel.

See the bidirectionally linked [software bug record](../../../docs/etas/ETAS-0002_OMLX_THINKING_CONTROL.md) and [upstream Issue record](UPSTREAM_ISSUE.md).

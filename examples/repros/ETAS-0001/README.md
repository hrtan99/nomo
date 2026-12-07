# ETAS-0001 Regression: Configurable Model Deadline

This standalone project verifies the merged fix for an OpenAI-compatible model response taking six seconds. The runtime profile selects an eight-second request deadline, so the response completes without relying on the former fixed 4.5-second transport deadline.

Run from the Nomo repository root in the canonical container:

```bash
./scripts/container-shell.sh /workspace/examples/repros/ETAS-0001/reproduce.sh
```

The harness succeeds only when it observes Etas exit `0`, a successful run value, no error output, and elapsed time near the server's six-second delay. It contains no real credential; `ETAS_REPRO_FAKE_TOKEN` is a public sentinel.

See the bidirectionally linked [software bug record](../../../docs/etas/ETAS-0001_CONFIGURABLE_MODEL_DEADLINE.md) and [upstream Issue record](UPSTREAM_ISSUE.md).

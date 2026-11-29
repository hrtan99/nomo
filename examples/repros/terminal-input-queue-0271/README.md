# Terminal input queue overflow

Run `python3 reproduce.py /path/to/etas` on Linux with an installed Etas SDK.
The default queue fails with `QueueFull`; add `--batch-sized` for the identical
400-event input with a queue sized to the Host read batch.

Confirmed on official CLI 0.27.1 and 0.27.3 / std 0.12.2. The fixture uses a
private PTY and synthetic wheel input; it never opens a model or conversation.
It pauses reading for 250ms after readiness to make input backlog reproducible.

See [UPSTREAM_ISSUE.md](UPSTREAM_ISSUE.md) for the source-level cause and evidence.

Upstream report: https://github.com/etas-project/etas-core/issues/74

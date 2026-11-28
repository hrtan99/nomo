# Ordinary managed-terminal entry observation — 2026-11-29

The exact retained concrete-owner source was also passed through the official
ordinary `run` preparation path. This is an unselected full consumer, not a
smaller reproduction or a working PTY feature. Apply
`managed-terminal-concrete-owner-0250.patch` to its recorded base, `92c4e8e`.
All 112 candidate source hashes were verified against the existing receipt.

With the frozen official installed 0.25.0 / std 0.11.0 SDK:

```sh
ETAS_HOST_MODEL_API_KEY=synthetic-no-model-request /home/nomo/.cargo/etas-0250-release/install/bin/etas \
  --no-config --cache read-write --cache-root /tmp/nomo-entry-cache \
  run . --flow native_project --profile nomo-native --dry-run --format json --args --help
```

The command fails during compilation, before the application or dry-run Host is
invoked. It reports five errors: the public `std.task.run` callback in
`bootstrap/main.es:253` lacks a checked free-parameter binding for
`Native(SymbolId(17355))`; InvalidTryCapture and three unresolved-effect
reports follow. Source IDs were matched to candidate file byte spans in the
accompanying JSON. Elapsed time is 15.801 seconds, peak 1,152,737,280 bytes,
4 GiB / 4 CPU / 256 PID, with zero OOM events.

The ordinary CLI path can load a validated checked entry before opening SDK query
tables. On a miss it must first compile the same source successfully. `--dry-run`
is a simulated execution mode, not a separate artifact-export command. Reading
these source contracts prompted this check; it does not offer a usable prepared
program for this failing source. No cache validation or source diagnostics were
bypassed, and no build/runtime memory allowance was raised.

The first container initialization failed because the isolated Git-archive
snapshot lacked its disposable `.etas` mountpoint. Etas did not start. An empty
mountpoint was created and the same source/command was used; this was a fixture
correction, not an application retry. The initial full-package OOM and this
ordinary-entry checked-fact failure are distinct observations. Their common root
cause, if any, remains unisolated.

No Nomo application workflow, PTY child, native approval or real provider request
ran. The selected normal Nomo baseline remains unchanged. See
[exact command, resources and diagnostics](managed-terminal-entry-0250-20261129.json).

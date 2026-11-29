# Terminal input queue backpressure

This is the historical default-queue overflow reproducer. On official CLI 0.27.1
and 0.27.3 the default 256 slots fail with `QueueFull`; `--batch-sized` applies the
former 4096-slot workaround. On CLI 0.27.5 the default completes all 400 reports
using bounded decoding/backpressure.

Run on Linux with an installed SDK:

```sh
python3 reproduce.py /path/to/etas
python3 reproduce.py /path/to/etas --ordered
python3 reproduce.py /path/to/etas --ordered --interrupt-after-first
```

`--ordered` sends 400 distinguishable wheel reports followed by a click and key,
and checks their order. `--interrupt-after-first` pauses the consumer after its
first wheel event; the Python driver sends SIGINT directly to the Etas CLI process
while input remains queued, expecting cancellation, exit 130 and terminal restoration.
The complete-delivery and interruption scenarios are separate. All modes pause
reading for 250ms before consumption.
The fixture uses a private PTY, no model, project content or conversation state.

[Original report](UPSTREAM_ISSUE.md) ·
[0.27.5 upstream acceptance](https://github.com/etas-project/etas-core/issues/74#issuecomment-7256803342).

On a case-sensitive filesystem, provide the lowercase `etas.toml` alias for
`Etas.toml` if required by your installed CLI
(`ln -s Etas.toml etas.toml`).

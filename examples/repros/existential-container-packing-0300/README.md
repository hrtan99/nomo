# Existential receiver packing in nested containers (Etas 0.30.0)

Compile the standalone synthetic package with an unmodified official SDK:

```sh
etas --no-config --cache off compile examples/repros/existential-container-packing-0300 --flow main -o /tmp/surface-packing.artifact
```

Expected: compile the pure `Rows` implementation carried by a `Viewport`, optional `Frame`, `Pointer` and cached scene array. The entry constructs every receiver with `NativeRows` and checks the routed synthetic text.

Observed on the official release SDK: exit 1, `IncompleteEffectFacts` at `Pointer.text` (`existential method receiver is missing checked packing evidence`) and at the scene-array callbacks (`spec invocation callback has no checked value sources`). Execution is not reached. This example contains no Task, Handler, Nomo import, model, credential, private path, or filesystem/command operation.

Versions: CLI `db2217be8416b93f4b260ac05548bd39bbbf68ca`; core `199c784647c1ee5ceca1fae7f454ecef604dbe85`; frontend `3088b4b6e776c90b1d7798504124a2f0d359537a`; interpreter `50c0626982d44094f8169bc8d03a1d3bde8a9cd7`; std 0.14.0, Linux/aarch64 release SDK. No compiler override or patch.

The independent Task/Handler generic-record case is tracked in [frontend #113](https://github.com/etas-project/etas-frontend/issues/113); this case establishes a separate container boundary and does not assert a common root cause.

Upstream report: [etas-frontend #114](https://github.com/etas-project/etas-frontend/issues/114).

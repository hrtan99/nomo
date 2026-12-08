# Screen source forwarding (Etas 0.30.1)

This pure 42-line case reduces the remaining `Selection.present`/`Range.overlay` diagnostic without Nomo imports, Tasks, Handlers or model/tool effects. A Frame carries a `Rows` interface in an optional viewport. Screen adds two empty overlay Frames and forwards a snapshot to the retained selection's Range.

```sh
etas --no-config --cache off compile examples/repros/screen-source-forwarding-0301 --flow main -o /tmp/screen-source-forwarding.artifact
```

Expected: compile and preserve the base frame's source through the layer-only updates. Observed on official 0.30.1: exit 1, `existential method receiver is missing checked packing evidence` at `range.overlay(screen.snapshot())`, followed by unresolved-effect diagnostics. The original #114 case compiles on the same SDK. No SDK patch or override.

Official graph: CLI `2dce10fbc517a4cf85301b31b7474b94b2100015`; frontend `9b6fa4be8cd9f93657d6efc2c7003fe48e40d5e1`; core `199c784647c1ee5ceca1fae7f454ecef604dbe85`; interpreter `53ae643931c063c851098d0afbe26af8145e3aee`; std 0.14.0, Linux/aarch64 release. Follow-up to [frontend #114](https://github.com/etas-project/etas-frontend/issues/114).

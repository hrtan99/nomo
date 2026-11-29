## Observed failure

Official CLI 0.27.1 fails while compiling a consumer entry after another entry has populated the same frontend cache:

```text
frontend session failed: Pipeline("checked definition projection failed: Invalid(\"handler action has no checked effect identity\")")
```

The failed profile reports `frontend.check` as `ok` (13.212 s), then the command fails with the projection invariant. It has 120 loaded/total source files, `compile.artifact_hit=0`, `run.entry_cache_hit=0` and `std.consumer.link_cache_hit=0`.

Observed command sequence on the same consumer source and installed SDK (Linux/aarch64):

```sh
etas --no-config --cache read-write --cache-root /cache/compiler \
  compile PROJECT --flow native_tui -o /cache/artifacts/native_tui.artifact
# succeeds; this image executes the TUI, a model tool and a native approval

etas --no-config --cache read-write --cache-root /cache/compiler \
  compile PROJECT --flow native_project -o /cache/artifacts/native_project.artifact
# projection failure above

etas --no-config --cache off \
  compile PROJECT --flow native_project -o /cache/artifacts/native_project.artifact
# succeeds without source changes; exec opens the CLI and exits normally
```

This is a full-consumer observation, **not an isolated minimal reproduction**. The cache-mode difference is observed; the exact defective cache or missing fact is not established. No source workaround or compiler patch was applied. We now default the frontend cache to off and reuse the independently fingerprinted `compile` application image instead; warm `compile` still reports `compile.artifact_hit=1`, and `exec` does not enter the frontend.

Could the projection diagnostic include the offending handler action, arm and checked-program origin? In `code/definition/actions.rs::native_signatures`, the current message omits these details, making the missing effect identity difficult to locate in a large consumer.

## Exact official graph

- CLI `c803f0a374c4fa24a097cd702f45332f57af003e` (0.27.1)
- Frontend `a5adad706bf23b2bfd3deb078f1fb24c013837b3`
- Interpreter `a35753999feb0fe464582bc2c77db9f06f689355`
- Core `79574e057fcdfb681069cc6b18ca7d11dafb7645` (std 0.12.2)
- Cargo.lock SHA-256 `b38485fbf0d2845f42a7eb84e0b1c1934f3a5635240a68fd4db72d2ebde3e754`
- CLI binary SHA-256 `9f4c9f2f550fb3bdac648b12410eaec487fadb95b6407ba60f317965b3ce7852`
- Installed std artifact `blake3:81893fd84f45590d693fd3317fc4591043d64783ec41e935093ef23edf182006`

No credentials, private project file contents, model prompts or full consumer source are included. No external model calls were needed.

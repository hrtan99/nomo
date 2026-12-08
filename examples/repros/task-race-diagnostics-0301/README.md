# Captured diagnostic receiver through a raced Task (Etas 0.30.1)

The original 43-line #113 case compiles on 0.30.1. Adding a distinct diagnostic dependency captured inside std.task.race still produces `captured return projection [Field("diagnostics")] ... has no checked callable origins` at `return run(runtime)`. The SessionWorker spec explicitly allows Async, Console and the required errors, and the implementation inherits its default argument from Diagnostics.

```sh
etas --no-config --cache off compile examples/repros/task-race-diagnostics-0301 --flow main -o /tmp/task-race-diagnostics-0301.artifact
```

Official unmodified SDK: CLI `2dce10fbc517a4cf85301b31b7474b94b2100015`, frontend `9b6fa4be8cd9f93657d6efc2c7003fe48e40d5e1`, core `199c784647c1ee5ceca1fae7f454ecef604dbe85`, interpreter `53ae643931c063c851098d0afbe26af8145e3aee`; std 0.14.0, Linux/aarch64 release. Compilation exits 1 before execution. No Nomo import, private data, credential, model or filesystem/command request.

Follow-up to [frontend #113](https://github.com/etas-project/etas-frontend/issues/113).

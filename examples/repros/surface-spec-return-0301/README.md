# Existential scene returned through a behavioral spec (Etas 0.30.1)

The original 39-line #114 case compiles on 0.30.1. Calling the scene cache through SceneSource still produces `match payload requires checked latent callable origins` and `existential method receiver is missing checked packing evidence` in display. This case adds the behavioral boundary used by PresentationJobs.lookup, without Tasks or Handlers.

```sh
etas --no-config --cache off compile examples/repros/surface-spec-return-0301 --flow main -o /tmp/surface-spec-return-0301.artifact
```

Official unmodified SDK: CLI `2dce10fbc517a4cf85301b31b7474b94b2100015`, frontend `9b6fa4be8cd9f93657d6efc2c7003fe48e40d5e1`, core `199c784647c1ee5ceca1fae7f454ecef604dbe85`, interpreter `53ae643931c063c851098d0afbe26af8145e3aee`; std 0.14.0, Linux/aarch64 release. Compilation exits 1 before execution. No Nomo import, private data, credential, model or filesystem/command request.

Follow-up to [frontend #114](https://github.com/etas-project/etas-frontend/issues/114).

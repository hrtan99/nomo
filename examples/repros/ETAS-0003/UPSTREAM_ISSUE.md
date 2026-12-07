# WorkspacePath cannot be constructed or injected through the standard Etas path

Submitted as https://github.com/etas-project/etas-core/issues/2 on 2026-09-05.

## Software bug

The standard `std.fs` flows require `WorkspacePath<R>`, but checked Etas source has no constructor or factory for that support type, and the normal CLI entry path has no typed Host injection mechanism. An Etas program can type-check a file-flow wrapper but cannot supply the path value needed to call it.

## Environment

- Etas CLI: `etas 0.1.0`
- `etas` revision: `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca`
- `etas-core` revision: `a1636207a8c5c2aadbebf11543871ab058d86e00`
- `etas-interpreter` revision: `a5252c9c60f96327b91cb6647ef4fc4ef8404799`
- OS: Ubuntu 26.04 LTS, Linux `aarch64`
- Lockfile: absent; the standalone project has no package dependencies

The revisions are included because `etas 0.1.0` does not uniquely identify the experimental source and this bug spans the standard declaration, interpreter decoder, and CLI entry boundary.

## Minimal reproduction

`etas.toml`:

```toml
[package]
name = "workspace-path-reachability-repro"
version = "0.1.0"
edition = "2026"

[source]
root = "src"

[[bin]]
name = "workspace-path-reachability-repro"
module = "app.main"
flow = "main"
```

`src/app/main.es`:

```etas
module app.main;

import std.fs.{Region, WorkspacePath};

type ReproRoot;
impl ReproRoot ~ Region;

flow main(args: Array<string>) -> i32
{
    let _path = WorkspacePath<ReproRoot> { path = "input.txt" };
    return 0;
}
```

Run:

```bash
etas check .
```

## Expected behavior

Checked source can obtain a workspace-relative `WorkspacePath<R>` through a standard constructor/factory or an explicit Host-provided typed injection path, preserving the region and runtime authority checks.

## Actual behavior

The checker exits `1`:

```text
error[type::Mismatch]: type does not match the expected type: `{path: string}` is not assignable to `WorkspacePath<ReproRoot>`
```

`WorkspacePath<R>` is representation-less in the standard metadata and exposes only consumers. The interpreter can decode a string or record field once an internal value already exists, but checked source and the normal CLI path do not create or inject one.

## Impact and fix condition

This S1 software bug blocks a P0 coding agent from using the standard File Host Service for workspace reads and writes. No downstream workaround is accepted because duplicating an authority-sensitive path capability would require a separate boundary review.

The bug is fixed when an approved standard construction/injection path is available, this reproduction and the File Host regression pass, and no parallel project adapter is needed.

## Attribution

- Primary: `etas-core`, which owns the standard `WorkspacePath<R>` type and `std.fs` API contract.
- Linked: `etas-interpreter`, which owns the existing internal value decoder.
- Linked: `etas`, which owns the normal CLI entry/integration boundary.

Duplicate search on 2026-09-05 found no matching Issue in `etas-core`, `etas-interpreter`, or `etas`.

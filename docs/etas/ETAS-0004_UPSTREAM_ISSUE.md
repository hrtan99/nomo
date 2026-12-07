# Workspace Path Checks Can Be Invalidated Before Filesystem I/O

## Software bug

`WorkspaceRoot::resolve_existing` and `resolve_for_create` validate a canonicalized path, but the returned `WorkspacePath` retains the workspace root plus the original relative path. `WorkspacePath::absolute` later reconstructs that pathname, and filesystem operations resolve it again. A concurrent symlink or parent-directory replacement can therefore make the operation use a different object from the one that was checked.

This is a static call-chain bug; no end-to-end reproducer is required.

## Affected revisions

- Current `etas-core` main inspected on 2026-09-08: `5406b4b8af37a5000448fb5140879e953ea91a91` (merged PR #7)
- Previously inspected main: `64997eedc8436e9a9124b41e2e0de4723dafa056`

Merged PR #7 adds region-indexed paths and other Host fixes, but the current main retains the check/use separation described below.

Source: [workspace path resolution](https://github.com/etas-project/etas-core/blob/5406b4b8af37a5000448fb5140879e953ea91a91/crates/etas_host/src/sandbox/workspace.rs), [filesystem operations](https://github.com/etas-project/etas-core/blob/5406b4b8af37a5000448fb5140879e953ea91a91/crates/etas_host/src/sandbox/filesystem.rs), and [local client routing](https://github.com/etas-project/etas-core/blob/5406b4b8af37a5000448fb5140879e953ea91a91/crates/etas_host/src/filesystem/local.rs).

## Expected behavior

Once a workspace path has passed the workspace-boundary check, the corresponding filesystem operation remains bound to that same object or directory even if a pathname component is concurrently replaced.

## Actual behavior

The static call chain is:

1. `WorkspaceRoot::resolve_existing` canonicalizes the candidate and checks that it remains beneath the canonical workspace root, then returns `WorkspacePath { root, relative }`.
2. `WorkspaceRoot::resolve_for_create` canonicalizes and checks the parent, then likewise returns the root and original relative path.
3. `WorkspacePath::absolute` later computes `root.canonical_root.join(relative)`.
4. The local filesystem path passes that reconstructed pathname to ordinary path-based metadata, read, create, rename, or delete operations.

For example, `FilesystemSandbox::read_file` calls `resolve_existing`, obtains `absolute()`, checks `is_file()`, and finally calls `fs::read`. `atomic_write` additionally checks its parent, but later opens a temporary pathname and renames it using path-based operations. These repeated checks do not bind the eventual I/O to the object checked earlier.

No directory handle, beneath-constrained open, no-follow component walk, or equivalent binding preserves the checked object identity through the eventual I/O.

No cross-boundary operation was performed while preparing this report. The software bug classification is based on the accepted static call chain.

## Impact

Nomo cannot rely on the File Host path for workspace-bounded reads and writes until the check and use are bound together. The project classifies this as S1 because it blocks its P0 file-tool integration and has no accepted downstream workaround.

## Suggested fix condition

Bind path validation to the eventual operation using an object/directory handle or an equivalent platform-appropriate mechanism, and add regressions that replace a symlink or parent between validation and use while keeping all test activity in temporary state.

## Duplicate check

Checked on 2026-09-08: no matching open or closed Issue was found in `etas-project/etas-core`. Closed Issues #2 through #6 and merged PR #7 cover separate reachability, command supervision, and console-budget software bugs.

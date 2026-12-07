# ETAS-0015 — Generic Path Result in a Direct Match

- Status: Local draft; software bug Mitigated locally, upstream unresolved. Not submitted or marked Upstream Ready.
- Type / severity: FRONTEND / S2, independently reviewed by TL. Preferred routing is inferred; the precise internal owner is unlocalized.
- Preferred recipient: `etas-project/etas-frontend`, if publication is later explicitly authorized.
- Technical source: [reviewed record](ETAS-0015_GENERIC_PATH_MATCH_CONTEXT.md) and [TOOL-002B final acceptance](../agent/TOOL_002B_FIRST_WRITE.md#tl-final-tool-002b-acceptance--2026-10-26).
- Duplicate search: Completed through connected GitHub on 2026-10-26; no confirmed duplicate or fix identified in the bounded returned reports. Exact queries and related-report distinctions are in [LIAISON-0015](../agent/LIAISON_0015_GENERIC_PATH_DRAFT.md). Owner preparation is delivered for PM review; public submission remains unperformed.

## Proposed Issue Title

`std.fs.path<EditableRoot>` remains generic in a direct match

## Proposed Issue Body

A retained normal `etas check --all` rejects an explicitly region-instantiated `std.fs.path` call when its result is matched directly in a Result-returning helper. Introducing an explicitly typed local allows the File caller to compile and execute. This compiler type-checking software bug is observed on the recorded graph below.

The public declaration is `path<R>(string) -> Result<WorkspacePath<R>, IOError>` with a Region constraint, and the caller declares `EditableRoot ~ Region`. The successful value should therefore be `WorkspacePath<EditableRoot>`.

The failed diagnostic retains this expression:

```etas
return match path<EditableRoot>(name) {
    Ok(value) => Ok(value),
    Err(_) => Err("edit path construction refused")
};
```

Observed: the check exits 1 before runtime. Two `type::TypeMismatch` diagnostics leave `WorkspacePath<R>` uninstantiated and report it as not assignable to `WorkspacePath<nomo.tools.edit_file.EditableRoot>`. The first also renders both the call result and expected output as the same `Result<std.fs.WorkspacePath<R>, std.fs.IOError>` while reporting a mismatch. Expected: the explicit region argument produces `WorkspacePath<EditableRoot>` in the successful arm, preserving the declared Region constraint.

The supported local form is:

```etas
let checked: Result<WorkspacePath<EditableRoot>, FileError> = path<EditableRoot>(name);
return match checked {
    Ok(value) => Ok(value),
    Err(_) => Err("edit path construction refused")
};
```

`FileError` is the local alias of `std.fs.IOError`. The typed-local form uses the same API and permits an actual preview/confirmation/journal/atomic-edit/status smoke to pass. It mitigates the call site; it does not establish an upstream fix.

Observed platform: Linux/arm64 in Docker, release/all-features `etas 0.1.0`. The retained graph is:

| Component | Revision |
| --- | --- |
| CLI | `767ea6ab8b19fed412a6057922fc1d81fa4077c1` |
| core | `56c50906e31acc7b4ee2e0ac858582684c013256` |
| frontend | `f908b216a6ef37f445ccda800bb7041e76323db6` |
| interpreter | `29db25d5e0992ffcefe30757a291cc44142c2d4f` |

Selected executable SHA-256: `b07ca3d79e7efd3ead3e6e162e3bfcfad97e7f9827da441aff79808d98e9a81f`, bound to the retained normal manifest/lock/build identity. The failed check uses the ordinary 4-GiB limit, peaks at 225,034,240 bytes and records zero limit/OOM events. The version string alone does not identify this build; behavior on other revisions has not been tested here.

Please investigate explicit generic-argument propagation through the direct-match context. Frontend routing is inferred from the public contract and diagnostics; the precise internal owner is unlocalized. These snippets are retained diagnostic/mitigation excerpts, not an independently executed portable minimal project. The complete original failing File source was not separately frozen, and the successful source's identity cannot identify it. This preparation uses existing observations only.

Bounded search found related reports about missing path construction, filesystem check/use binding and cross-package Region evidence. None establishes a duplicate or fix for this direct-match observation.

## Local Evidence and Publication Boundary

- [Original check result](../agent/evidence/tool-002b/20261026/static-initial/results.json) and [raw stderr](../agent/evidence/tool-002b/20261026/static-initial/check.stderr.bin).
- [Frozen public fs declaration](../agent/evidence/toolchain-latest-002/20261024/network-observed/upstream/core/crates/etas_std/src/modules/fs.rs).
- [Actual selected compiler observation](../agent/evidence/tool-002b/20261026/selected-identity/result.json).
- [Positive typed-local smoke](../agent/evidence/tool-002b/20261026/smoke-initial/data/edit-write-3d85sj8k/results.json).

Read-only association checked on 2026-10-26: original stderr matches its recorded SHA, the selected-identity stdout/stderr match the existing observation record, and the retained positive module matches the recorded `dfa0635b...` identity and typed-local form. The positive `applied` case has exit 0 and witnessed native confirmation, application confirmation, durable intent and APPLIED milestones. The complete failing source remains unavailable as a separately frozen input; no source identity is manufactured for it.

The original `static-initial/results.json` is a partial historical record: its top-level `status` remains `running`, while its sole recorded check command exited 1. This draft relies on that actual command/diagnostic and preserves the original record unchanged. It is not a claim that a compiler is currently running or that the package passed.

Proposed routing remains one frontend Issue. [Core #2](https://github.com/etas-project/etas-core/issues/2) describes the older absent construction/injection route; [core #8](https://github.com/etas-project/etas-core/issues/8) describes filesystem check/use binding. Both are closed and concern different software bugs. [Frontend #3](https://github.com/etas-project/etas-frontend/issues/3) and [PR #5](https://github.com/etas-project/etas-frontend/pull/5) concern cross-package std spec evidence. [Frontend #2](https://github.com/etas-project/etas-frontend/issues/2) concerns collection API/iterable typing, and [PR #1](https://github.com/etas-project/etas-frontend/pull/1) typed storage/std constructor integration. These inspected descriptions are related context, without evidence of this direct-match failure or a tested repair. Full search scope and limitations are in the local handoff.

These are local provenance links, not approved public attachments. Local evidence association and a bounded duplicate search can refine this draft without another unchanged TL confirmation. Public Issue/comment delivery, upstream contact, source attachments or fix verification require their own explicit scope. Keep the local annotation until an adopted upstream correction accepts the original direct-match form and affected File behavior remains verified.

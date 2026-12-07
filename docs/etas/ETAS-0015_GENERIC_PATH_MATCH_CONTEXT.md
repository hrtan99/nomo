# ETAS-0015: Explicit Generic WorkspacePath Remains Uninstantiated in a Match

- Registration: PM-registered as ETAS-0015 in the [defect register](DEFECT_REGISTER.md#records).
- Status: Mitigated locally for the TOOL-002B File caller; upstream unresolved.
- Type / severity: FRONTEND / S2; preferred repository routing is inferred and the precise internal owner is unlocalized.
- Nomo technical owner: ENG / TL.
- ETAS-LIAISON: [local draft/evidence and bounded duplicate-search task](../agent/LIAISON_0015_GENERIC_PATH_DRAFT.md) delivered for PM review on 2026-10-26 after the PO-authorized start notice. Connected-GitHub search found related frontend/core reports but no confirmed duplicate or fix. No public submission is authorized or performed.
- Date / work item: 2026-10-26 / TOOL-002B.

The normal compiler rejects an explicitly region-instantiated `std.fs.path` result when it is directly matched in a Result-returning helper. This stops that source check before runtime. An explicit typed local, already used by Nomo's accepted read-only workspace module, allows the new File caller to compile and execute. The local mitigation does not fix or close the upstream software bug and does not block the remaining owned-fixture implementation.

## Existing Observation and Contract

The [retained first full-root check](../agent/evidence/tool-002b/20261026/static-initial/results.json) runs `/home/nomo/.cargo/bin/etas check --all /workspace`, exits1, and reports TypeMismatch at edit_file:19. Its [raw stderr](../agent/evidence/tool-002b/20261026/static-initial/check.stderr.bin), SHA `9aae519765fdfd9cf7e6c8d4c6508314ef268f89c6e7ae6026fde5ee527b85d7`, prints an uninstantiated WorkspacePath<R> and even describes identical rendered Result types as mismatched. No File mutation ran in that package; the4GiB cap and zero limit/OOM counters are retained.

The original JSON is a partial historical record: top-level `status` is still `running`, while its sole retained check command has exit 1. This disposition relies on the actual command and raw diagnostic, not on treating the package status as completed or currently active. The record remains unchanged.

The failing expression is preserved in that diagnostic:

```etas
return match path<EditableRoot>(name) {
    Ok(value) => Ok(value),
    Err(_) => Err("edit path construction refused")
};
```

The frozen [std.fs declaration](../agent/evidence/toolchain-latest-002/20261024/network-observed/upstream/core/crates/etas_std/src/modules/fs.rs) provides `path<R>(string) -> Result<WorkspacePath<R>, IOError>`, with a Region constraint. The caller declares `EditableRoot ~ Region`. Explicit R should therefore produce WorkspacePath<EditableRoot> in the successful arm. Routing to frontend generic instantiation/context inference is a source-level inference, not localization of a particular internal function. This is distinct from the old ETAS-0003 missing-constructor software bug.

Actual selected compiler is release/all-features b07ca3d79e7efd3ead3e6e162e3bfcfad97e7f9827da441aff79808d98e9a81f, version0.1.0, on the frozen adopted002 graph and ordinary Linux/arm64 image. Version0.1.0 alone does not distinguish the affected binary; the normal manifest/lock/build identity and [selected-identity observation](../agent/evidence/tool-002b/20261026/selected-identity/result.json) remain the provenance. No compiler rebuild or environment change is performed for this finding.

## Local Mitigation and Removal

Bind the existing supported API result explicitly before matching:

```etas
let checked: Result<WorkspacePath<EditableRoot>, FileError> = path<EditableRoot>(name);
return match checked {
    Ok(value) => Ok(value),
    Err(_) => Err("edit path construction refused")
};
```

This uses the existing std.fs.IOError alias and changes no path or File authority. The [actual smoke result](../agent/evidence/tool-002b/20261026/smoke-initial/data/edit-write-3d85sj8k/results.json) passes current preview/approval/journal/atomic/status using the typed-local File source retained inside its project copy. That positive source equals the current module at SHA `dfa0635b409da5043a8bfdea29c084e8762684a609df9152e4d0432836a46b56`; this is **not** a hash of the historical failing source. The failing package did not separately freeze that whole source file, so only its witnessed expression/diagnostics are claimed.

Remove the local annotation workaround only after an approved upstream fix accepts the retained original direct-match form on the normal selected compiler and affected File behavior remains verified. Existing failure/positive evidence suffices for this local disposition; no new end-to-end reproducer campaign is assigned. [Final independent TOOL-002B acceptance](../agent/TOOL_002B_FIRST_WRITE.md#tl-final-tool-002b-acceptance--2026-10-26) confirms the local mitigation; PM integration and any future publication remain separate.

## PM Registration — 2026-10-26

PM records the existing TL-reviewed FRONTEND / S2 / Mitigated disposition without changing its technical meaning. Frontend routing is inferred; the precise native owner is unlocalized. The [local upstream Issue draft](ETAS-0015_UPSTREAM_ISSUE_DRAFT.md) distinguishes the actual failed expression/diagnostic from the successful typed-local source. It is not a submitted report or an independently executed portable minimal reproduction. Local feedback preparation proceeds separately from product coding; public delivery requires a separate explicit PO decision.

## Liaison Local Delivery — 2026-10-26

The [local handoff](../agent/LIAISON_0015_GENERIC_PATH_DRAFT.md) records verified retained diagnostic/compiler/positive-source associations and eleven bounded connected-GitHub queries. Returned core #2/#8 and frontend #2/#3 / PR #1/#5 describe different construction, Host I/O, metadata or collection concerns; no report establishes the same direct-match failure or a confirmed fix. Proposed routing remains one frontend Issue, with exact internal ownership unlocalized. The explicit failure-source retention limitation is preserved. Owner preparation is complete for PM review; local S2 / Mitigated status is unchanged and no new compiler/runtime result or public action is claimed.

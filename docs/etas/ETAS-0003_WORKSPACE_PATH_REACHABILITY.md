# ETAS-0003: WorkspacePath Cannot Be Constructed or Injected Through the Standard Etas Source Path

- Status: Verified — TL independently accepted the ETAS-010 migrated fix on 2026-09-08; QA validation and formal closure pending
- Current evidence: [ETAS-010 independent TL review](ETAS-010_TL_REVIEW.md) and [engineering migration](ETAS-010_MERGED_HOST_FIX_MIGRATION.md); earlier observations below describe the original failing baseline.
- Type: LANG-GAP / CORE-HOST
- Severity: S1
- Nomo technical owner: ENG-AGENT / TL
- ETAS-LIAISON: submitted and tracking
- Date found: 2026-09-04
- Affected milestone / Nomo work item: M1 / ETAS-004; blocks M2 / TOOL-001
- Suspected upstream repository: `etas-project/etas-core`, linking `etas-project/etas-interpreter` and `etas-project/etas`
- Upstream issue: [`etas-project/etas-core#2`](https://github.com/etas-project/etas-core/issues/2)

## Summary and Impact

The standard `std.fs` surface requires `WorkspacePath<R>` values but exposes no constructor or path factory, and the normal Etas CLI path provides no Host injection mechanism for that support value. This software bug prevents Nomo from reaching the standard File Host Service from checked Etas source. It blocks the P0 repository-understanding and file-tool path with no accepted workaround, so it is S1.

## Ownership and Routing

- Runtime / Host Service / adapter / authority implementation owner: ENG-AGENT / TL
- ETAS-LIAISON engagement: submitted and tracking
- Handoff or attribution note: the structured classification remains `LANG-GAP / CORE-HOST`. Route initially to `etas-core`, which owns the `std.fs` support type and API surface, while linking the locked `etas-interpreter` value decoder and the `etas` CLI/integration entry path.

ETAS-LIAISON owns only the standalone reproduction, duplicate search, Issue preparation/submission, and tracking. It does not own a Nomo workaround or upstream implementation.

## Reproduction Environment

| Item | Value |
|---|---|
| `etas.toml` | `examples/repros/ETAS-0003/etas.toml`; one package, one source file, no runtime profile required |
| `etas.lock` | Nomo root `etas.lock`; ETAS-003 integrated CLI lock SHA-256 `f2c001fcd3227fcedc9f6c32c83ee3c512d4fedf695f011b4f89dbfbb300d550` |
| Etas CLI / version | `etas 0.1.0`; installed integrated CLI SHA-256 `4a3c99b35f2761e0f7d77ddd3d2c4ec1a1571e340d894c740598e6a9ee90c18c` |
| Relevant upstream revision | etas-core base `a1636207a8c5c2aadbebf11543871ab058d86e00`; etas-interpreter `a5252c9c60f96327b91cb6647ef4fc4ef8404799`; Etas base `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca` |
| Rust version | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |
| OS / architecture | Ubuntu 26.04 LTS, Linux `aarch64`, canonical network-disabled container |
| Runtime profile | Not required; this is a static source-construction software bug |

The revisions are material because the experimental repositories have no sufficient release identity and the software bug spans the standard declaration, interpreter decoder, and CLI entry boundary.

## Minimal Reproduction

- Standalone path: [`examples/repros/ETAS-0003/`](../../examples/repros/ETAS-0003/README.md)
- Complete command:

```bash
./scripts/container-shell.sh /workspace/examples/repros/ETAS-0003/reproduce.sh
```

## Expected Result

Checked Etas source can obtain a workspace-relative `WorkspacePath<R>` through a reliable standard constructor/factory or an explicit Host-provided injection path, then call `std.fs` while retaining the region and runtime authority checks.

## Actual Result

The standalone checker exits `1` before execution:

```text
error[type::Mismatch]: type does not match the expected type: `{path: string}` is not assignable to `type15<app.main.ReproRoot>`
... WorkspacePath<ReproRoot> { path = "input.txt" }
EXIT: 1
ETAS-0003 reproduced: checked source cannot construct WorkspacePath
```

`std.fs` registers `WorkspacePath<R>` as a representation-less support type and exposes only consumers. The locked interpreter can decode a string or a record field named `value` or `path` once such an interpreter value exists, but the checked source and normal CLI entry cannot create or inject it.

## Specification Basis and Attribution

Nomo P0 requires workspace-bounded file reads and writes, but the locked Etas specification does not define how user source obtains the opaque path capability. The software bug is classified as `LANG-GAP`; no existing constructor behavior is claimed because no constructor exists. The public standard type and its missing creation contract belong primarily to `etas-core`; a fix may require linked changes in `etas-interpreter` and `etas`.

## Workaround

- Approach: none accepted
- Risk / SLOC cost: a downstream support-type patch or parallel Nomo file adapter would duplicate authority-sensitive upstream behavior and requires a separate TL-approved ADR before use
- Owner: ENG-AGENT / TL if a workaround is proposed
- Removal trigger / criteria: approved upstream support is locked, the standalone reproduction and ETAS-004 source-level regression pass, and no parallel project adapter remains
- Related ADR: none; no workaround is approved

## Upstream and Fix

- Duplicate search: completed 2026-09-05; no matching Issue in `etas-core`, `etas-interpreter`, or `etas`
- Upstream Issue draft: [`examples/repros/ETAS-0003/UPSTREAM_ISSUE.md`](../../examples/repros/ETAS-0003/UPSTREAM_ISSUE.md)
- Upstream issue: [`etas-project/etas-core#2`](https://github.com/etas-project/etas-core/issues/2), submitted 2026-09-05
- Submission authorization: the project user explicitly approved publishing this Issue and its reproduction details on 2026-09-05
- Upstream response / status: Liaison rechecked on 2026-09-08: Issue remains CLOSED and referenced fix PRs remain MERGED. ETAS-010 migration and regression subsequently received independent TL acceptance; QA validation and formal Nomo closure remain pending.
- Fix / release reference: merged [`etas-core#7`](https://github.com/etas-project/etas-core/pull/7) at `5406b4b`; [`etas-interpreter#2`](https://github.com/etas-project/etas-interpreter/pull/2) at `673383b`; [`etas#2`](https://github.com/etas-project/etas/pull/2) at `eb3d22b`.
- Specific revision used for fix verification: engineering regression uses core `5406b4b`, interpreter `673383b`, and CLI `eb3d22b`; full identities are in ETAS-010 migration evidence

## Regression and Closure Evidence

- Nomo regression test: `scripts/etas-004-verify.sh`, case `cli_workspace_path_constructor`
- Result before fix: reproduced, `etas check` exit `1`
- Result after fix: TL independently reran the affected regression and accepted CLI `eb3d22b` / core `5406b4b` / interpreter `673383b` / frontend `f24b445` on 2026-09-08. Full identities, actual counts and bounded conclusions are recorded in [ETAS-010 TL review](ETAS-010_TL_REVIEW.md). This supersedes the earlier engineering-only disposition; QA-REL validation and formal closure remain pending.
- QA verification: pending QA-REL appointment and independent validation
- Workaround removed: not applicable
- Closure approval: pending

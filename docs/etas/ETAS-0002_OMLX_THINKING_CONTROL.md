# ETAS-0002: omlx Thinking Control Cannot Be Expressed by the Model Adapter

- Status: Verified — merged upstream, ETAS-009 independently accepted, formal closure pending QA-REL and PM
- Type: LANG-GAP / CORE-HOST provider-option gap
- Severity: S2
- Nomo technical owner: ENG-AGENT / TL
- ETAS-LIAISON: upstream closure recorded; event tracking complete unless the merged behavior changes
- Date found: 2026-09-04
- Affected milestone / Nomo work item: M1 / ETAS-003
- Suspected upstream repository: [`etas-project/etas-core`](https://github.com/etas-project/etas-core)
- Upstream issue: [`etas-project/etas-core#1`](https://github.com/etas-project/etas-core/issues/1)

## Summary and Impact

The original `omlx-openai` adapter could not express `chat_template_kwargs.enable_thinking=false`, so Qwen thinking could not be disabled per request through Etas. The merged implementation now exposes typed thinking control, the converted regression passes, and the server-side force has been removed.

## Ownership and Routing

- Runtime / Host Service / adapter / authority implementation owner: ENG-AGENT / TL
- ETAS-LIAISON engagement: submitted and tracking
- Handoff or attribution note: ADR-0007 routes this software bug to `etas-core`. The verified fix does not change that attribution.

ETAS-LIAISON owns only the standalone reproduction, duplicate search, Issue preparation/submission, and tracking. ENG-AGENT owned the temporary omlx profile mitigation and its completed removal from Nomo integration.

## Reproduction Environment

| Item | Value |
|---|---|
| `etas.toml` | [`examples/repros/ETAS-0002/etas.toml`](../../examples/repros/ETAS-0002/etas.toml); one runtime profile, one model, one retry attempt |
| `etas.lock` | No reproduction-local lockfile; the project has no package dependencies. Nomo's CLI baseline lock is `etas.lock`, SHA-256 `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b` |
| Etas CLI / version | `etas 0.1.0` |
| Relevant upstream revision | `etas` `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca`; `etas-core` `a1636207a8c5c2aadbebf11543871ab058d86e00` |
| Rust version | `rustc 1.93.1 (01f6ddf75 2026-02-11)` |
| OS / architecture | Ubuntu 26.04 LTS, Linux `aarch64`, canonical network-disabled container |
| Runtime profile | `requires-thinking-option`; loopback `omlx-openai`, fake environment-only bearer token, one attempt |

The exact revisions are necessary because the selected source has no release tag and `etas 0.1.0` alone does not uniquely identify the adapter implementation. On 2026-09-04 the two revisions also remained the heads of their respective upstream `main` branches. The upstream integration evidence measured omlx `0.6.4` on macOS `arm64`; the minimal reproduction replaces it with a deterministic contract-checking server.

## Minimal Reproduction and Converted Regression

- Path: [`examples/repros/ETAS-0002/`](../../examples/repros/ETAS-0002/README.md)
- Preconditions: canonical Nomo container with the recorded Etas CLI; no external network, real model, or real credential is required
- Complete command:

```bash
./scripts/container-shell.sh /workspace/examples/repros/ETAS-0002/reproduce.sh
```

The original reproduction contains one `.es` agent call, one manifest profile, and a loopback-only server that accepts the request only when the required omlx extension is explicitly false. ETAS-009 converted the same harness into a regression that requires typed Etas configuration and inspects the captured body.

Artifact SHA-256 values before and after conversion:

| Artifact | Original reproduction SHA-256 | Verified regression SHA-256 |
|---|---|---|
| `etas.toml` | `70dba868503e31f590ce8234bac18f437266415362f1a410f98cce23b3571681` | `769cf76ca436c49fada4cacd9e0c13298bb82b281758e8997c7c580d7e0087d0` |
| `src/app/main.es` | `f3f9dcaa262bc653253af8f13e9f2c31f12aede9325b10fc653f35fb5f308dac` | `f3f9dcaa262bc653253af8f13e9f2c31f12aede9325b10fc653f35fb5f308dac` |
| `requires_option.py` | `2fa5adf177f4b6acff61b6af3853cca6d8529a4c7f465d4bbca9e4625371f3f8` | `2fa5adf177f4b6acff61b6af3853cca6d8529a4c7f465d4bbca9e4625371f3f8` |
| `reproduce.sh` | `17cbde35473d3d45c438fcf1172705fc2d26a23a2f3e8c0e25058ad965cd5e11` | `27b502ea25bc2b2346b1d17b55a3def6583d47e0bb0b0940a856b94f3198d761` |

## Expected Result

An OpenAI-compatible model profile can express an explicitly bounded, non-secret provider option for `chat_template_kwargs.enable_thinking=false`, or an equivalent typed omlx setting. The adapter includes it in the request and represents its effective value correctly in the runtime-profile fingerprint.

## Original Actual Result Before Fix

A clean container run reproduced the minimized result and returned Etas exit `3`; the captured request omitted `chat_template_kwargs`:

```text
error[analysis::UnhandledRuntimeError]: model host boundary failed: OpenAI-compatible endpoint returned an error status (status=422)
EXIT: 3
REQUEST_FIELD: chat_template_kwargs absent
ETAS-0002 reproduced: omlx thinking-control option cannot be expressed
```

Direct ETAS-003 measurement against omlx `0.6.4` showed that the extension disables Qwen 3.5 thinking, while the `/no_think` prompt text did not.

## Specification Basis and Attribution

This software bug was a missing provider-option capability rather than a violation of a previously promised adapter behavior. The locked [`RuntimeModelProfile`](https://github.com/etas-project/etas/blob/3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca/crates/etas_package/src/manifest/mod.rs#L223-L238) exposed no provider options. The original [`etas-core` OpenAI-compatible encoder](https://github.com/etas-project/etas-core/blob/a1636207a8c5c2aadbebf11543871ab058d86e00/crates/etas_host/src/model/openai.rs#L151-L220) serialized standard request fields with no route for `chat_template_kwargs`, while the installed [omlx implementation](https://github.com/jundot/omlx/blob/main/omlx/engine/batched.py) consumed that request field. The Host adapter contract and encoding software bug therefore belonged to `etas-core`.

## Workaround

- Approach: historical fingerprinted omlx per-model profile forcing `enable_thinking=false`; force settings removed by ETAS-009
- Risk / SLOC cost: retired local server configuration dependency; no Nomo product SLOC
- Owner: ENG-AGENT; TL technical accountability
- Removal trigger / criteria: the approved Etas adapter can express and verify the required thinking behavior per request and the ETAS-003 regressions pass without the server constraint
- Related ADR: [ADR-0007](../decisions/ADR-0007-constrain-local-model-transport-and-etas-timeout.md)

## Upstream and Fix

- Duplicate search: on 2026-09-04, `gh issue list --repo etas-project/etas-core --state all --limit 100` returned an empty list; current `main` source was also inspected and still lacks the field
- Upstream Issue draft: [`examples/repros/ETAS-0002/UPSTREAM_ISSUE.md`](../../examples/repros/ETAS-0002/UPSTREAM_ISSUE.md)
- Reproduction integration commit: `653dfb73f5ecb233821b63b9f0657b5bf6263999` (code/test-only; Markdown and project documents excluded)
- Upstream issue: [`etas-project/etas-core#1`](https://github.com/etas-project/etas-core/issues/1), submitted 2026-09-04
- Submission authorization: the PO/project user reviewed the drafts and explicitly directed ETAS-LIAISON on 2026-09-04 to submit both Issues using the current `gh` account without treating GOV-006 as a blocker for these submissions
- Upstream response / status: Issue closed on 2026-09-05 after the typed omlx option merged to `etas-core`; the runtime integration is present in merged `etas` main
- Fix / release reference: merged `etas-core` main commit `64997ee` and merged `etas` main commit `e8a38bc`
- Specific revision used for accepted mitigation: `etas-core` `b687582`, `etas` `abe813e`, combined with the ETAS-0001 sibling changes in Nomo commits `2edbefa` and `77c2a54`; merged `64997ee` / `e8a38bc` verification completed under ETAS-009

## Regression and Closure Evidence

- Nomo regression test: ETAS-003 direct API thinking-control matrix plus the converted standalone regression
- Result before fix: reproduced, Etas exit `3`, request field absent
- Result after fix: independently verified — the deterministic endpoint received typed `enable_thinking=false`; the active omlx profile contains no force settings; ETAS-001..003, clean-volume bootstrap, identity, gateway, affected boundary, and real Qwen gates passed
- QA verification: pending QA-REL appointment
- Workaround removed: yes — combined patch bundle and omlx `chat_template_kwargs`, top-level `enable_thinking`, and `forced_ct_kwargs` settings removed by ETAS-009
- Closure approval: TL approved `Verified`; formal `Closed` status remains pending QA-REL verification and PM synchronization

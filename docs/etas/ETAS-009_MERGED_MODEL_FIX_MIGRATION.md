# ETAS-009 Merged Model-Fix Migration Evidence

- Work item: ETAS-009
- Status: Closed as a migration work item; ETAS-0001 and ETAS-0002 remain Verified pending QA-REL bug closure
- PM closure date: 2026-09-08
- Owner: Agent Engineer (ENG-AGENT)
- Evidence date: 2026-09-05
- Validation environment: canonical Ubuntu 26.04 `linux/arm64` containers; real local omlx 0.6.4 / Qwen 3.5 9B path
- Code/test commit: `139ccc0aa5d798af39beef4966d50b6f954eea39`

## Locked Runtime Identity

| Item | Locked value |
|---|---|
| Etas source | `e8a38bc86ad9a5d9706da6f3c28735d29203e555` |
| Etas tree | `d6db6a20a35dd0130cfc9d4732da99e3469fc834` |
| etas-core source | `64997eedc8436e9a9124b41e2e0de4723dafa056` |
| etas-core tree | `7063d934e85499c9b74a90d4876ccdec0f31d097` |
| Cargo lock SHA-256 | `f2c001fcd3227fcedc9f6c32c83ee3c512d4fedf695f011b4f89dbfbb300d550` |
| Etas CLI | `etas 0.1.0` |
| Installed CLI SHA-256 | `ebd068ee370fbdb0f19c993300a9ba1d6ff28532a110dfb0a20e692850042182` |
| Deterministic model profile | `fnv1a64:9f032573a8961d6e` |
| Live gateway model profile | `fnv1a64:bc854d1fb5f638f3` |
| Local omlx profile SHA-256 | `1a8918c75b5fab955a6fbfd86ef24bbe51d2a3899509af09fe525f6782e0b4ed` |

The bootstrap now verifies both commit and tree identities, rejects staged or unstaged source drift, installs the reviewed lockfile, runs the Etas CLI package tests, and builds the release binary. The general `etas-cli-bootstrap.sh` entry delegates to this merged baseline, so the original and model-integration bootstrap paths can no longer install different CLI revisions.

## Temporary-Change Retirement

| Previous temporary change | Merged replacement | Result |
|---|---|---|
| `etas-cli-combined.patch.gz` | Etas merges `9866f78` and `e8a38bc` | Deleted |
| `etas-core-combined.patch.gz` | etas-core merges `7bebe74` and `64997ee` | Deleted |
| omlx profile `chat_template_kwargs.enable_thinking=false` | Etas typed `enable_thinking = false` profile field | Removed |
| omlx profile top-level `enable_thinking=false` | Etas typed request encoding | Removed |
| omlx `forced_ct_kwargs=["enable_thinking"]` | Etas typed request encoding | Removed |
| ETAS-0001 failure-only reproducer | Configurable eight-second request deadline | Converted to passing regression |
| ETAS-0002 failure-only reproducer | Typed omlx thinking control | Converted to passing regression |

The original patched etas-core tree is byte-identical to the merged tree. The Etas CLI residual comparison contains only field ordering and the merged branch's `ModelAdapterConfig` parameter grouping; no Nomo-only runtime behavior remains. The Cargo path override remains as the reproducible mechanism that binds the untagged Etas workspace to the exact reviewed etas-core checkout; it does not carry a source patch.

## Verification Results

| Gate | Result |
|---|---|
| Cached-source bootstrap | 26 unit + 109 integration tests passed; 4 explicit live-only upstream tests ignored; release build passed |
| Empty-volume networked bootstrap | Same test result and identical source/tree/lock/binary identities; temporary volume removed |
| Bootstrap identity regression | Both staged Etas and etas-core drift cases rejected |
| ETAS-001 | Package update/lock/prepare and check/check-all/phase1/run/effects passed; root lock unchanged |
| ETAS-002 | 21/21 cases passed |
| ETAS-003 deterministic | 9/9 cases passed, including 500 ms deadline and typed thinking profile |
| ETAS-0001 standalone | Exit 0 after six seconds under configured eight-second deadline |
| ETAS-0002 standalone | Exit 0; captured request contains `chat_template_kwargs.enable_thinking=false` |
| Real Qwen path | Exit 0 through constrained gateway; Agent network internal-only and upstream key absent |
| Gateway unit tests | 3/3 passed in the canonical container |
| Affected ETAS-004/005 checks | Both passed against the merged etas-core identity |

No new Etas software bug was found during the migration. The independent TL review accepted the merged baseline and moved ETAS-0001 and ETAS-0002 to `Verified`; formal closure remains pending QA-REL verification and PM synchronization.

## SLOC Report

Physical SLOC counts exclude blank lines and comment-only lines.

| Category | SLOC | Change note |
|---|---:|---|
| Core product source | 5 | Unchanged |
| ETAS-0001/0002 standalone regression artifacts | 303 | Failure assertions converted to fix assertions |
| Migration/identity/live and affected boundary automation | 494 | Consolidated bootstrap and removed forced-profile logic |
| Existing ETAS-003 deterministic fixture | 241 | Unchanged |
| Gateway implementation and unit test | 290 | Unchanged |

The code/test commit has 85 inserted and 188 deleted text lines and removes 14,177 bytes of compressed combined patches. Core Product SLOC remains 5.

## Engineering Handoff

- [x] Exact merged Etas and etas-core identities are locked and verified.
- [x] Temporary combined patches and equivalent omlx force settings are removed.
- [x] ETAS-001 through ETAS-003 and both standalone software bug regressions pass.
- [x] Clean-volume bootstrap and real Qwen verification pass.
- [x] Runtime identities, residual differences, and SLOC are recorded.
- [x] TL independently reviews and accepts the migration; ETAS-0001 and ETAS-0002 move to `Verified`.
- [x] PM synchronized the accepted result and closed ETAS-009 on 2026-09-08; evidence remains here after removal from the active queue.

## Technical Lead Review

- Review date: 2026-09-06
- Reviewer: Technical Lead (TL), independent of the ENG-AGENT author
- Result: Accepted with no blocking review finding

The TL independently reviewed commit `139ccc0aa5d798af39beef4966d50b6f954eea39` and confirmed the following:

- the cached and empty-volume builds both resolved Etas commit/tree `e8a38bc86ad9a5d9706da6f3c28735d29203e555` / `d6db6a20a35dd0130cfc9d4732da99e3469fc834` and etas-core commit/tree `64997eedc8436e9a9124b41e2e0de4723dafa056` / `7063d934e85499c9b74a90d4876ccdec0f31d097`;
- both builds produced lock SHA-256 `f2c001fcd3227fcedc9f6c32c83ee3c512d4fedf695f011b4f89dbfbb300d550` and CLI SHA-256 `ebd068ee370fbdb0f19c993300a9ba1d6ff28532a110dfb0a20e692850042182`;
- each build passed 26 unit tests and 109 integration tests, with four explicitly live-only upstream tests ignored, followed by the release build; the isolated review volume was removed afterward;
- both Etas and etas-core staged-drift regressions were rejected before build;
- reconstructing the old etas-core base plus the removed combined patch produced a tree byte-identical to merged etas-core; reconstructing the old Etas base plus its removed combined patch left only `ModelAdapterConfig` parameter grouping and field/assertion ordering differences;
- the two compressed patch bundles are deleted, the general bootstrap delegates to the merged bootstrap, and the active oMLX profile contains none of `chat_template_kwargs`, top-level `enable_thinking`, or `forced_ct_kwargs`;
- ETAS-001 passed package update/lock/prepare, check/check-all/Phase 1/run/effects with an unchanged project lock; ETAS-002 passed `21/21`; ETAS-003 passed `9/9`; gateway tests passed `3/3`; and the affected ETAS-004 and ETAS-005 matrices passed on the merged identity;
- the ETAS-0001 regression completed the six-second response under the configured eight-second deadline, and the ETAS-0002 regression captured `chat_template_kwargs.enable_thinking=false` from the typed Etas profile;
- the real Qwen path returned success through the constrained gateway with runtime fingerprint `fnv1a64:bc854d1fb5f638f3`, internal-only Agent network access, and no upstream credential in the Agent container.

PM closed ETAS-009 on 2026-09-08 after synchronizing the independently accepted migration. ETAS-0001 and ETAS-0002 remain `Verified`: their intended merged dependency state and converted regressions pass and the temporary workarounds are removed; QA-REL verification and final software bug closure remain separate follow-up work.

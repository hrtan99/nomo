# ETAS-0022: Model Encoding Override Drops Profile Model-Key Configuration

- Status: Verified — original custom-profile-key plus explicit encoding-selector preservation independently accepted on the actual009 scripted HTTP route. Formal closure pending.
- Type/severity: CLI-PKG / S2, from TL's completed source attribution and retained failed-run review.
- Discovered: 2026-10-29, on the official006 typed scripted path.
- Owners: Engineer / TL technical acceptance; PM formal closure; Liaison maintains upstream and scoped verification evidence.
- Upstream Issue: [etas #28](https://github.com/etas-project/etas/issues/28), CLOSED/completed in PM's actual2026-10-29 02:44:38UTC observation. Original creation/readback remains historical.
- Affected work: the original CLI key-preservation regression is accepted on the actual mock route. ETAS-0018 real-backend compatibility and whole typed-product acceptance remain separate; ETAS-0021/0020 scopes are unchanged.

## TL Original Configuration Acceptance on009 — 2026-10-29

TL's [independent actual scripted acceptance](../agent/evidence/resume-official009-20261029/B-scripted/tl-scripted-acceptance.json), SHA-256 `bb220d7e8bc168dbe3f3e1b7dd877a5d3fcd078953e2a132af272aaaebb20481`, accepts the [actual run](../agent/evidence/resume-official009-20261029/B-scripted/official-typed-scripted-xrm3j3ib/run.json), SHA-256 `58583a39f3e798cdf418a6a56ea3031fbb84c429d4af81d84ed07d8419e5900d`, on official009 binary `9e1e7740a6cf6be7e62220db97ac2828d8b46d08b1750b3050123e6b49b0311c`. Invocation `5181427501cd4b989a38af40add94d2d` retains the original custom-profile-key route and explicit `--model-output-encoding json-schema`; it uses neither a generic-key switch nor removed-selector workaround.

The [accepted worker record](../agent/evidence/resume-official009-20261029/B-scripted/official-typed-scripted-xrm3j3ib/worker-run.json) and [actual wire observations](../agent/evidence/resume-official009-20261029/B-scripted/official-typed-scripted-xrm3j3ib/wire-observations.json) establish7 logical/native/HTTP starts, all seven request-key matches true, and seven local200 responses, with no downstream forwarding. Full schema/context and native decoding/controller results are accepted;46 unique Host request pairs/76 confirmed operations, finali32=0 and owned cleanup are recorded by the independent review. HTTP/native association uses serialized order and consistent timestamps, without inventing a transmitted native request ID.

Reviewed official adoption plus independent actual acceptance of the original encoding-only/profile-key configuration satisfies this record's stated local verification criterion. ETAS-0022 is therefore **CLI-PKG / S2 / Verified for that configuration-preservation bug**. This is scoped to the measured mock-header route and valid scripted typed values; real-Qwen compatibility, malformed-value enforcement, actual usage/cost, application workspace/store/edit/consent/admission/atomic behavior and whole-product completion are not established here. ETAS-0018 remains Fix Available pending independently accepted real backend evidence; no later conditional/running Qwen packet is accepted by this ticket.

The [scripted summary](../agent/evidence/resume-official009-20261029/B-scripted/actual-summary.json) records a new consumed invocation with logical7/nativeHTTP63 reserved and actual7/7/7; the new63 reservation remains held. The historical failed invocation/old63 held reservation, original local400, uncaptured raw request/exact guard and two unknown outcomes remain intact. The new successful request evidence does not retroactively measure a missing header or sole cause in that old failure, reset its budget or refund either reservation.

- [x] Accept actual original custom-profile-key/explicit-selector mock routing after reviewed official009 adoption.
- [x] Apply the record's configuration-preservation criterion to scoped technical Verified; keep real-backend acceptance separate.
- [ ] Complete formal QA/PM closure; retain all original failed evidence and budget history.

## Official Fix Available — 2026-10-29

PM's [actual closure/comment snapshot](../agent/evidence/toolchain-latest-009/pm-upstream-fix-evidence.json) and [once-observed official009 freeze](../agent/evidence/toolchain-latest-009/pm-frozen-official-graph.json) are reused without another query, head sweep, reproduction or public comment. The [completion reply](https://github.com/etas-project/etas/issues/28#issuecomment-6484132162) reports [CLI PR #34](https://github.com/etas-project/etas/pull/34) merged at `cf977c89b78070192fa0d1b20464b1a407cb338b`, tested feature `630f93bbdbf06834356e91ecbe563cc9a55c401d`.

Upstream reports that merged model configuration retains its private resolved AuthConfig and shares credential resolution between profile/environment reconstruction. Non-key changes inherit the resolved key, explicit overrides retain precedence, and an explicitly selected missing new source cannot silently reuse the old identity. Secret values remain outside profile JSON/fingerprints/checkpoint format.

The author reports new measured old-code loopback failures capturing Authorization=None and a fixed753-pass CLI workspace (four existing live tests ignored), including path/header/body and checkpoint credential-rotation assertions. These are upstream-owned tests, not a Nomo replay. They do **not** retroactively establish a missing header or sole cause for the original Nomo observer400, whose raw request/exact guard remains uncaptured. No live-provider/original-application acceptance is claimed by that reply.

The [independent common009 review](../agent/evidence/toolchain-latest-009/tl-common-build-review.json), SHA-256 `329cc3376ed1e303b17a5132f31b775cfad8b4b5a9732cedfc775409abba37e7`, accepts actual unmodified009 adoption, installed binary9e1e7740/21origins and one102-source baseline. At that historical availability/adoption checkpoint, original runtime qualification was still pending and the record remained Fix Available. The later actual mock acceptance above supersedes that pending condition for the CLI configuration bug. The frozen009 CLI head includes later official changes and is distinct from PR34's merge/feature refs. Real-backend/Qwen acceptance, old failures/two unknown outcomes and all consumed/held reservations remain separate and unchanged.

- [x] Record actual upstream completion and merged profile-key preservation correction.
- [x] Record independently accepted actual009 adoption/common baseline, without treating it as runtime key preservation.
- [x] Qualify the original configuration after reviewed official009 adoption and obtain independent actual mock acceptance, as recorded above.

## Expected and Source-Proven Behavior

The legal trigger is a model profile whose custom `api_key_env` resolves to a nonempty key, with generic `ETAS_HOST_MODEL_API_KEY` and `ETAS_HOST_OMLX_API_KEY` absent, followed by the documented `--model-output-encoding json-schema` flag. An encoding-only selection should preserve the resolved profile model key, including when the selected encoding already matches the profile.

TL's [independent failure/static review](../agent/evidence/official-fixes-20261029/tl-official-typed-failure-review.json) establishes that the profile resolves the custom key correctly, but the encoding flag triggers a replacement adapter whose model-key lookup reads only the two generic variables. Their absence selects `AuthConfig::None`; the previously resolved profile key is lost. Other model overrides share this reconstruction path, so the whole underlying merge flaw is not attributed solely to the new selector.

## Exact Official Source Chain

Retained official006 CLI is `cfd497493ed5b13406c46aeb8df409e8e6b8ef0e`, core `4b305be0e04e372a34ef1b64c78022e06aa6a964`, selected binary SHA-256 `78bf43442dee7d10222d8de1ad5ba1f5c65854f42bee53680d159b77f3714861`. No new graph sweep, build or reproduction is needed for this source finding.

1. `host_config.rs:170–188` captures nonempty environment variables; `391–396` applies profiles before the final environment overlay. This is not a key-not-captured diagnosis.
2. The [profile loader](https://github.com/etas-project/etas/blob/cfd497493ed5b13406c46aeb8df409e8e6b8ef0e/crates/etas_cli/src/command/interpreter/host_config.rs#L1164-L1172) initially resolves the custom `api_key_env`.
3. The [encoding flag](https://github.com/etas-project/etas/blob/cfd497493ed5b13406c46aeb8df409e8e6b8ef0e/crates/etas_cli/src/command/interpreter/host_config.rs#L1017-L1022) inserts `model_output::ENV_KEY`, [triggering model reconstruction](https://github.com/etas-project/etas/blob/cfd497493ed5b13406c46aeb8df409e8e6b8ef0e/crates/etas_cli/src/command/interpreter/host_config.rs#L599-L611).
4. The [replacement lookup](https://github.com/etas-project/etas/blob/cfd497493ed5b13406c46aeb8df409e8e6b8ef0e/crates/etas_cli/src/command/interpreter/host_config.rs#L1240-L1245) reads only generic key variables, with no resolved-key/custom-profile fallback. `CliModelConfig` has no separate key/custom-name field carried into this reconstruction. At lines1301/1370, missing key becomes `AuthConfig::None` and is passed through `with_auth`.
5. Core [AuthConfig::None](https://github.com/etas-project/etas-core/blob/4b305be0e04e372a34ef1b64c78022e06aa6a964/crates/etas_host/src/transport/auth.rs#L8-L17) supplies no headers. This is a static conditional result, not a dynamically captured missing request header.

## Actual Failed Run and Limits

The [original scripted packet](../agent/evidence/official-fixes-20261029/typed-production/official-typed-scripted-vkujza1m/) records one logical stage, one native Model start and one received local HTTP POST, with zero downstream forwarding and no Qwen/provider invocation. Native request4 ends ProviderRejected/status400 through the local observer failure path; top-level interpreter is cancelled/Terminate. Two related operation outcomes remain unknown despite settled local cleanup.

An anonymous AssertionError occurs before raw path, headers, framing, request bytes/body/hash or decoded context/schema are retained. The exact failing stop/path/model-key/size/body guard is unknown. Missing Authorization was not measured, and this observer-generated400 is not a real provider/schema rejection. The static finding is consistent with the failure without proving its sole cause. Native Record response-schema entry does not establish emitted wire data, typed decode/repair, semantic projection or backend compatibility; six later stages remain unexecuted. The short elapsed time establishes early fail-stop, not exhaustion of the170s native deadline.

In that historical006 bucket, the scripted invocation is consumed: logical7/nativeHTTP63 reservation retained, actual1/1/1. No refund, reset, retry or transfer follows. Qwen was unused with its scripted-success prerequisite unmet at that checkpoint; the later new009 scripted acceptance has its own bucket and does not rewrite the old result. No private profile/key value was read or published by Liaison.

## Upstream Report and Resolution

PM confirmed ETAS-0022 and CLI-PKG/S2 registration, closed [local preparation and four-query duplicate/fix review](../agent/LIAISON_CLI_ENCODING_AUTH_DRAFT.md), and approved the [exact final body](../agent/evidence/liaison-0022/pm-approved-body.md) with title **Model output encoding override drops profile model-key configuration**. The [approval record](../agent/evidence/liaison-0022/pm-publication-approval.json) binds the final body; earlier proposed authentication wording is historical. No matching report or confirmed fix was found in that bounded review; old CLI#1 concerns deadlines/profile examples.

Report the original custom-key plus explicit encoding-selector configuration faithfully. Preserve resolved profile configuration for non-key overrides while retaining explicit key precedence and masked diagnostics; require focused upstream regressions and reviewed official adoption/original local acceptance. No generic-key switch, removed flag, local CLI/Host patch, avoidance fixture or additional Model trial is an acceptance route.

## Verified Publication — 2026-10-29

After Triaged registration, one existing-account gh creation supplied the final approved title/body and returned [CLI #28](https://github.com/etas-project/etas/issues/28). [Actual readback](../agent/evidence/liaison-0022/publication-readback.json) verifies the exact title/body, author hrtan99 and OPEN state. Both the source-proven finding and missing dynamic request/guard evidence retain their qualifications. No retry, attachment, comment, authentication change, new test or Model request occurred. Actual delivery supports Submitted, without a fix or runtime acceptance claim.

- [x] Retain TL-supported static attribution and separate uncaptured wire/guard evidence.
- [x] Obtain PM final ID, classification and exact publication approval; register Triaged before delivery.
- [x] Publish the exact approved Issue and verify title/body/author/state before Submitted.
- [x] Review official adoption and independently accept the original CLI configuration behavior on the actual mock route.

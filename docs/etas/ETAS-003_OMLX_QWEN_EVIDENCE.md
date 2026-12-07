# ETAS-003 Local omlx and Qwen 3.5 9B Evidence

- Work item: ETAS-003
- Status: Accepted and closed; ETAS-009 independently verified the merged fixes and removed the temporary combined patch and server force settings
- Owner: Agent Engineer (ENG-AGENT)
- Evidence date: 2026-09-04
- Canonical client environment: Ubuntu 26.04 `linux/arm64` container
- Local model host: macOS 26.6.2 `arm64`

## 1. Outcome

The selected local omlx service and Qwen 3.5 9B model are installed and now complete a real Etas-to-Qwen request through the ADR-0007 transport-only gateway. The Agent-side container joins only the internal model network, the gateway alone joins the fixed upstream route, the real omlx key is mounted only into the gateway, and the runtime profile names `Qwen3.5-9B-MLX-4bit` explicitly.

The original locked Etas `omlx-openai` adapter could not complete the real Qwen 3.5 9B request in this environment. Two measured constraints combined:

1. The adapter does not encode omlx's `chat_template_kwargs.enable_thinking` request extension, so Qwen's default thinking output remains enabled.
2. The locked HTTP transport uses fixed 500 ms connect, 2 s read, and 2 s write limits as a single approximately 4.5-second request timeout, with no runtime-profile timeout field.

With a 64-token Agent limit, the live response exhausts the run-owned token budget. Raising the Agent limit to 256 avoids that first boundary, but generation in default thinking mode does not complete within the fixed transport window and Etas exits 3 with a response-read failure.

Both upstream fixes were validated and combined from their feature branches because neither is merged and each repository's two fixes are sibling commits. The integration uses a reproducible Nomo patch bundle against the locked source, a pinned Cargo lock, an explicit bounded deadline, typed per-request thinking control, and the approved gateway. Section 11 records the final identities and results.

## 2. Recorded Identities and Configuration

| Item | Recorded value |
|---|---|
| omlx CLI | `0.6.4` |
| omlx API | OpenAI-compatible `/v1/chat/completions` and `/v1/models` |
| Host bind | `127.0.0.1:8848` |
| Authentication | Bearer API key required for `/v1/*`; key configured locally |
| Health endpoint | `/health`, unauthenticated, HTTP 200 |
| Health-reported default model | `GLM-4.7-Flash-4bit` |
| Selected explicit model | `Qwen3.5-9B-MLX-4bit` |
| Model type | `qwen3_5`, `Qwen3_5ForConditionalGeneration` |
| Quantization | 4-bit affine, group size 64 |
| API-reported maximum model length | 262144 |
| Etas CLI/source | `etas 0.1.0` / `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca` |
| Etas model adapter | `omlx-openai`, OpenAI-compatible chat completions |
| Container gateway used by spike | `host.docker.internal:8848` on Docker Desktop bridge networking |

The service default is not the selected P0 model, so every Nomo request must name `Qwen3.5-9B-MLX-4bit` explicitly. Model selection must never rely on the omlx default.

## 3. Real omlx API Matrix

The prompts below contain only fixed public probe strings.

| Case | Expected | Actual |
|---|---|---|
| Health on host loopback | HTTP 200 | HTTP 200; healthy |
| Model list without API key | Authentication failure | HTTP 401, `authentication_error` |
| Model list with runtime-only key | Target model present | HTTP 200; `Qwen3.5-9B-MLX-4bit` present |
| Default Qwen request, 32 output tokens | Measure default thinking | HTTP 200; `finish_reason=length`; output began with a thinking process; 61 total tokens, about 2.14 s |
| Prompt containing `/no_think`, no extension | Determine whether prompt-only suppression works | HTTP 200; thinking remained enabled and output again ended by length |
| `chat_template_kwargs.enable_thinking=false` | Short non-thinking response | HTTP 200; `finish_reason=stop`; exact `ETAS003_OK`; 37 total tokens |
| SSE with thinking disabled | Measure streaming support | HTTP 200; five JSON `data:` events and one `[DONE]` event |
| Unknown model | Clear unavailable-model failure | HTTP 404, `not_found_error` |
| Restricted container direct API request | Prove container gateway and explicit model | HTTP 200; exact `ETAS003_CONTAINER_OK`; 28 total tokens |

The answer to the specific thinking-control question is therefore **yes at the omlx API layer**:

```json
{
  "chat_template_kwargs": {
    "enable_thinking": false
  }
}
```

The `/no_think` prompt token did not disable thinking for this installed Qwen 3.5 model and omlx configuration. The locked Etas baseline does not expose or send `chat_template_kwargs`; the validated feature-branch integration now sends the typed `enable_thinking=false` option, while the dedicated omlx profile also forces the value against request override.

## 4. Deterministic Etas Matrix

Run without network access:

```bash
./scripts/container-shell.sh /workspace/scripts/etas-003-verify.sh
```

The script starts a loopback-only deterministic OpenAI-compatible fixture inside the canonical network-disabled container. It uses a fake sentinel token, never the real omlx key, and checks that the sentinel does not appear in command or server output.

| Case | Expected exit | Actual exit | Distinguishing result |
|---|---:|---:|---|
| Project check | 0 | 0 | One file checked; stderr empty |
| Host-agnostic Phase 1 check | 1 | 1 | `RuntimeRequiredInPhase1`; requires `{Agentic}` |
| Runtime-profile fingerprint | 0 | 0 | Adapter endpoint present only in `adapter_transport_endpoints`; `program_network_endpoints` empty; secret is `None` |
| Model success | 0 | 0 | Mock response consumed; main returns `i32` 0; six events |
| Missing authentication | 3 | 3 | Model boundary reports provider rejection with status 401 |
| Unavailable model | 3 | 3 | Model boundary reports provider rejection with status 404 |
| Malformed JSON response | 3 | 3 | `OpenAI-compatible response is not valid JSON` |
| Response timeout | 3 | 3 | Typed deadline diagnostic after 527 ms for an explicit 500 ms profile limit |
| Connection failure | 3 | 3 | `HTTP request failed`; fail-closed exit |

Final transcript marker:

```text
ETAS-003 deterministic matrix passed: 9 cases
```

## 5. Initial Locked-Baseline Live Etas-to-Qwen Results

The live spike injected only these runtime values:

- `ETAS_HOST_OMLX_API_KEY`: real key, process environment only;
- `ETAS_HOST_MODEL_BASE_URL=http://host.docker.internal:8848/v1`;
- `ETAS_HOST_MODEL_NAME=Qwen3.5-9B-MLX-4bit`.

It used the same read-only image, non-root UID, dropped Linux capabilities, `no-new-privileges`, read-only project/Cargo mounts, bounded PID/CPU/memory, and tmpfs paths as the canonical environment. Bridge networking was used only for the disposable feasibility spike because the default `dev` service correctly has `network_mode: none`.

| Agent token limit | CLI token budget | Exit | Actual diagnostic |
|---:|---:|---:|---|
| 64 | 64 and 256 | 3 | `run-owned execution token budget is exhausted` |
| 256 | 512 | 3 | `failed to read HTTP response` after approximately 4.5 seconds |

The direct no-thinking API request from the same container completed in under one second. This separates the model/server and Docker-gateway capability from the locked Etas adapter limitation.

## 6. Transport and Authority Boundary

The test runtime profile correctly keeps the model URL in `adapter_transport_endpoints` and leaves `program_network_endpoints` empty. Source effects therefore do not receive general network authority merely because the Host model adapter can reach an endpoint.

However, Docker bridge networking gives the disposable container a broader transport surface than the eventual Nomo runtime should receive. It is accepted here only as measurement evidence, not as a product environment change. ADR-0007 defines the approved narrow container-to-local-omlx route, including:

- only the selected omlx host/port as an allowed destination;
- no implicit general internet or host-service authority;
- runtime-only key injection and output/trace redaction;
- an explicit Linux/native-host equivalent or a documented Docker Desktop-only development boundary;
- fail-closed behavior when the relay, authentication, or selected model is unavailable.

The approved design keeps the default service offline and gives only a trusted transport gateway the fixed upstream route. The Agent-side service joins only the gateway's internal network. The gateway is not an adapter or a timeout workaround: it narrows destination, path, and credential exposure, while the client-side Etas deadline remains an explicit separate fix.

## 7. Technical Lead Review and Disposition

TL independently reran the documented deterministic matrix on 2026-09-04 in the canonical network-disabled container. All nine cases passed. The verification script passed `bash -n`; all four repository artifact hashes matched Section 9; the fixture and script counts remained 190 and 135 nonblank, non-comment physical lines; and root `etas.lock` remained `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b`.

Locked-source inspection confirms that:

- `OpenAiProtocolAdapter` serializes model, messages, sampling, tools, and response format, but no `chat_template_kwargs` or thinking-control field;
- `RuntimeModelProfile` accepts adapter, model, base URL, API-key environment name, private-resolution, and retry fields, but no timeout or provider-option field;
- `HttpTransport` constructs `TimeoutConfig::local()` as 500 ms connect plus 2 s read plus 2 s write and enforces their sum as the request timeout; the CLI applies auth and retry but does not apply a timeout override; and
- the locked design calls for a small local omlx model with short live-test timeouts but does not specify a runtime-profile model-timeout field; and
- the installed omlx 0.6.4 implementation supports per-model `enable_thinking`, `forced_ct_kwargs`, and the required precedence to keep a request from overriding a forced value.

TL classification and decision:

1. The fixed, non-configurable Etas model deadline is a probable upstream `LANG-GAP` / `CLI-PKG` configuration gap and an S1 blocker for Nomo's selected 9B live path, not a demonstrated violation of the locked specification. A relay cannot fix a caller-enforced deadline. ADR-0007 approves only a minimal, bounded, fingerprinted downstream Etas timeout patch pending upstream support.
2. Missing omlx thinking control is a probable upstream `LANG-GAP` / `CORE-HOST` provider-option gap, S2 after mitigation. ADR-0007 approves an omlx per-model profile that forces `enable_thinking=false`; prompt conventions and reliance on the server default remain rejected.
3. Docker bridge access is measurement evidence only. ADR-0007 approves a transport-only fixed-destination gateway on an opt-in internal network; the default service remains offline, the real omlx key remains outside the Agent container, and native-Linux gates continue to use the deterministic model boundary.
4. ADR-0006 remains valid and is not rewritten or superseded. ADR-0007 refines its integration and removal boundaries.
5. ETAS-LIAISON receives two separate upstream handoffs after independent minimization and duplicate search. No upstream submission is claimed by this review.

This disposition unblocked the implementation now recorded in Section 11. The final integration review and its blocking bootstrap-identity finding are recorded in Section 12.

## 8. Redaction and Persistence Result

- The real API key was read into process memory and passed by environment only.
- No real key value was printed, written under the repository, placed in a command argument, runtime profile, trace, fixture, or durable session.
- The committed-style profile refers only to `api_key_env`; the deterministic fixture token is an obvious fake sentinel.
- Runtime-profile output contains endpoint/model/capability metadata but reports `"secret": "None"` and does not serialize the API key.
- The verification harness fails if its sentinel appears in stdout or stderr.
- No model request or response was persisted by Nomo; ETAS-003 used ephemeral command output only.

## 9. Artifact Integrity and Size

| Artifact | SHA-256 |
|---|---|
| `scripts/etas-003-verify.sh` | `492530072d57b7e75c54a15d2321e5f122a7757fc010b583fc7c23b122923cc2` |
| `tests/fixtures/etas003/mock_omlx.py` | `c0d843cd0492d3b814fb589f112f9af6652c28879d0b40978d33833458eff2c2` |
| `tests/fixtures/etas003/model_project/etas.toml` | `12f519cfba3ed2be8d712ea48285719d414e0bcba6c82ccefc1f43cc942c6153` |
| `tests/fixtures/etas003/model_project/src/app/main.es` | `2b907c5dd80464ad3160998032c30db0d51131a4c0829b98052c70022081d611` |
| Installed Qwen config (local evidence only) | `a96942cb6a8a1d3f1d17514d81a1925d04362a6a3233b389d13012211baaa9f8` |

ETAS-003 adds no product source, so Core Product SLOC remains 5. The ETAS-003 fixture set contains 241 nonblank, non-comment physical lines, the gateway test contains 125, and its engineering automation contains 746 after the bootstrap-identity correction; these remain outside the core product limit and are reported separately.

## 10. Engineering Handoff

- [x] Actual omlx endpoint, version, authentication, model identifier, default-model mismatch, and streaming behavior are recorded.
- [x] Real host and restricted-container API success paths are demonstrated with Qwen 3.5 9B.
- [x] Thinking enabled, API-level thinking disabled, and prompt-only `/no_think` behavior are measured.
- [x] Deterministic Etas success, authentication, unavailable-model, malformed-response, timeout, connection-failure, and redaction cases pass.
- [x] Live Etas token-budget and transport-timeout incompatibilities are reproduced without adding a workaround.
- [x] TL defines/approves the narrow container transport and classifies the adapter findings.
- [x] TL keeps ADR-0006 in force and records the server-profile, gateway, bounded Etas patch, upstream-handoff, and removal decisions in ADR-0007.
- [x] ETAS-LIAISON submits separate upstream Issues for the deadline and thinking-control gaps with standalone reproductions.
- [x] ENG-AGENT validates the reported upstream feature-branch fixes against both reproductions and this matrix.
- [x] ENG-AGENT completes the gateway/runtime-profile integration, demonstrates the real Qwen path, and reruns ETAS-001 through ETAS-003.
- [x] ENG-AGENT integrates the accepted code/test artifacts and records the commit and dependency identities.
- [x] TL reviews the final integration and regression evidence; changes requested because the bootstrap identity check is not fail-closed against staged source drift.
- [x] TL approves the corrected bootstrap and refreshed integration evidence.
- [x] PM synchronizes the accepted result and closes ETAS-003 on 2026-09-04.

## 11. Final Engineering Integration and Regression Handoff

### Integrated identities

| Item | Identity |
|---|---|
| Nomo code/test-only commit | `2edbefae08f7acfcefa460258e9fa9c353babb70` |
| Etas locked base | `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca` |
| Etas deadline feature | `1f8ee64fa5acbd450be37cd7044ac926213c76b5` |
| Etas thinking feature | `abe813eb17b761e008af24858467b03ae739618f` |
| etas-core locked base | `a1636207a8c5c2aadbebf11543871ab058d86e00` |
| etas-core deadline feature | `3d5097062549fcd6ad07000f52ce386fb492e56d` |
| etas-core thinking feature | `b687582271e18cf878125af8d8f8a87ba5a23797` |
| Combined Etas patch SHA-256 | `bfb47a7127c2cd212aeb69267858e078896d5eec557736cb63e75facaa25334c` |
| Combined etas-core patch SHA-256 | `88f59a984be92faad7e83e0812568f1c42ae8efe93f17646aab35135ca3770e7` |
| Integrated Cargo lock SHA-256 | `f2c001fcd3227fcedc9f6c32c83ee3c512d4fedf695f011b4f89dbfbb300d550` |
| Installed integrated CLI SHA-256 | `4a3c99b35f2761e0f7d77ddd3d2c4ec1a1571e340d894c740598e6a9ee90c18c` |
| omlx profile SHA-256 | `4126e59c5fc0665dcf2207058bcc0d97d4e8c8cb18e40f8a0ff498bc8960685f` |
| Etas runtime-profile fingerprint | `fnv1a64:bc854d1fb5f638f3` |
| Gateway image | `nomo-omlx-gateway:0.1.0`, `sha256:f51663ef85cd8d4d14319e944ccd24fe3e59b68167e5819926c944d3516f8f1b` |

At ETAS-003 approval, the deadline and thinking commits in each upstream repository were separate siblings from the same locked base. Combining them required one semantic conflict resolution in the etas-core OpenAI adapter and three overlapping-file resolutions in the Etas CLI/package layer. Both Issues were open and neither pair had merged into upstream `main`, so Nomo retained the reviewed combined patch bundle with the ADR-0007 removal criteria instead of claiming an upstream release.

### Verification results

- The complete etas-core combined workspace passed. The integrated Etas CLI suite passed 109 tests with four live-model tests intentionally ignored; its deadline and typed-thinking tests passed explicitly.
- The broader upstream Etas workspace exposed seven `etas_tests::cli_boundary` assertions that still expect older integer JSON. The same seven failures reproduce on the clean locked Etas base, so they are recorded as baseline drift rather than an ETAS-003 regression.
- ETAS-0001's original reproduction inverted from the expected fixed-timeout failure to Etas exit 0 after the six-second response. ETAS-0002's same reproduction service returned Etas exit 0 when its temporary profile supplied `enable_thinking=false`, proving the field reached the service.
- ETAS-003's network-disabled deterministic matrix passed all nine cases. Its explicit 500 ms deadline failed with the typed timeout diagnostic after 527 ms, retry attempts remained one, and the mock rejected requests without the typed non-thinking option.
- ETAS-001's check, check-all, Phase 1 check, run, and effects gates passed. ETAS-002 passed all 21 cases. The default container smoke retained `network_mode: none`, read-only root, non-root UID/GID, dropped capabilities, bounded resources, and no Docker socket.
- The gateway unit suite passed three cases covering header replacement, wrong auth/path/method/model/streaming, and unavailable upstream behavior.
- The live Etas request completed through `model-integration` → `model-gateway` → `host.docker.internal:8848` with exact model selection and main return value 0. An attempted per-request `enable_thinking=true` override returned exact `ETAS003_OVERRIDE_BLOCKED`, demonstrating that the omlx profile's forced false value was effective.

The gateway publishes no host port, runs non-root with read-only root, `no-new-privileges`, all capabilities dropped, PID/CPU/memory bounds, request/response bounds, fixed method/path/model/upstream checks, and redacted metadata-only logs. The Agent service joins only `model-internal`; only the gateway joins the separate upstream network. The real omlx key is mounted only into the gateway, while the Agent receives a distinct ephemeral gateway token. Repository and gateway-log scans found neither credential.

The integration commit and follow-up correction commit are local only. They were not pushed because the PM/PO-tracked license and remote-branch decisions remain unresolved. The independent TL review in Section 12 requested changes, Section 13 records the completed engineering correction, Section 14 records TL approval, and the header/checklist record PM closure.

## 12. Final Technical Review

TL completed the independent review on 2026-09-04 and requested changes. The gateway, timeout, thinking-control, runtime-profile, regression, secret-redaction, and workaround-removal evidence is acceptable, but the source-identity gate in `scripts/etas-003-cli-bootstrap.sh` is not fail-closed and therefore blocks approval.

Independent review reproduced the live Etas-to-Qwen success and forced-thinking override neutralization, the nine-case ETAS-003 matrix, all 21 ETAS-002 cases, the ETAS-001 gates, the default-container isolation smoke, the three gateway unit tests, and the integrated Etas CLI suite (`109 passed`, `4 ignored`). Script syntax and the recorded combined-patch and Cargo-lock hashes matched. The currently cached Etas and etas-core checkouts had clean indexes, so this finding does not show that the recorded CLI binary was contaminated.

The blocking defect is in `prepare_checkout`: `git checkout --detach` preserves compatible staged changes; `git diff --quiet --` and the later `git diff --binary --` compare the worktree with the index, not the index with the locked base. A pre-existing staged change can therefore remain in either cached checkout, participate in compilation, and remain absent from the verified patch hash. The bootstrap may consequently emit the expected source-diff hash while building source other than the recorded base plus patch.

The review required ENG-AGENT to make the bootstrap reject tracked index and worktree drift relative to locked `HEAD` before applying the patch, verify the post-apply diff relative to that base, add a negative regression proving that a staged harmless modification is refused, rebuild from clean source caches, refresh affected identities, and rerun the affected gates. At that review point, TL approval and PM closure remained unchecked; Sections 13 and 14 and the checklist record their later completion.

## 13. Bootstrap Identity Correction Handoff

ENG-AGENT completed the requested correction in code/test-only commit `77c2a54329319d2cef55a1315d8c88551f85c86c`. The bootstrap now checks the index against the locked `HEAD` before accepting either cached checkout, compares all tracked worktree content with that same base, accepts only an already-applied diff whose SHA-256 equals the reviewed patch identity, and computes the post-apply identity relative to `HEAD`. Fresh checkouts no longer incorrectly require the optional generated Etas `Cargo.lock` to exist before the reviewed lock is installed.

The new `scripts/etas-003-bootstrap-identity-verify.sh` regression stages a harmless change in a clean tracked file in each cached checkout, invokes the real bootstrap, requires a nonzero exit and the exact `refusing tracked index drift from locked HEAD` diagnostic, and restores the test change. Both etas-core and Etas CLI rejection cases passed before and after the clean rebuild.

The two source cache directories were removed and recloned from their recorded origins. The bootstrap checked out the locked bases, applied the unchanged reviewed patches, ran the CLI suite (`109 passed`, `4 ignored`), built release, and installed a binary with unchanged SHA-256 `4a3c99b35f2761e0f7d77ddd3d2c4ec1a1571e340d894c740598e6a9ee90c18c`. Final cache audit found clean indexes; worktree-to-`HEAD` hashes remained `f6645ad702a04f11d571ab18fa5d81b34093fedd858d788f5eb5bcd93ad089a2` for etas-core and `aa0c96adb30b68f1f39883fa544f150b3d652195daf9204b59f5982d3e824bb6` for Etas.

Affected gates rerun after the clean build all passed: ETAS-001 check/check-all/Phase 1/run/effects, ETAS-002 `21/21`, ETAS-003 deterministic `9/9`, gateway unit `3/3`, the default container isolation smoke, and the live Etas-to-Qwen path with forced per-request thinking override neutralization. The gateway image remained `sha256:f51663ef85cd8d4d14319e944ccd24fe3e59b68167e5819926c944d3516f8f1b`, and the live runtime-profile fingerprint remained `fnv1a64:bc854d1fb5f638f3`.

Correction artifact identities and size:

| Artifact | Identity / size |
|---|---|
| Follow-up code/test commit | `77c2a54329319d2cef55a1315d8c88551f85c86c` |
| `scripts/etas-003-cli-bootstrap.sh` | SHA-256 `7375acfa49d9afeb6172924c38584ce96df0b9e4d887d060bcec27337100a0f7`; 146 lines |
| `scripts/etas-003-bootstrap-identity-verify.sh` | SHA-256 `60095045cbc176015eb1db87c830a574f062512648c82ec8c2dc6ce3d6bc790e`; 93 lines |
| Follow-up diff | 2 files, 106 insertions, 4 deletions |

This is the requested engineering re-handoff. ENG-AGENT did not self-approve it; the independent TL approval is recorded in Section 14 and PM closure is recorded in the work-item checklist.

## 14. Technical Lead Re-review and Approval

TL independently reviewed commit `77c2a54329319d2cef55a1315d8c88551f85c86c` on 2026-09-04 and approves the corrected ETAS-003 integration. The correction closes the Section 12 finding: both cached checkouts now reject index drift relative to locked `HEAD`, worktree and post-apply identities are computed relative to the same base, and the dedicated negative regression exercises the real bootstrap against staged changes in both repositories.

Independent re-review results:

- script syntax and the two recorded correction-artifact SHA-256 values matched;
- the staged-drift regression passed `2/2` with the required fail-closed diagnostic;
- the regression cleanup left both source-cache indexes clean, with etas-core diff `f6645ad702a04f11d571ab18fa5d81b34093fedd858d788f5eb5bcd93ad089a2` and Etas diff `aa0c96adb30b68f1f39883fa544f150b3d652195daf9204b59f5982d3e824bb6`;
- the installed CLI SHA-256 remained `4a3c99b35f2761e0f7d77ddd3d2c4ec1a1571e340d894c740598e6a9ee90c18c`, and the offline integrated CLI suite passed `109` tests with four intentional live-model ignores;
- the deterministic ETAS-003 matrix passed `9/9`, including the typed 500 ms deadline failure; gateway unit tests passed `3/3`; and
- the live Etas-to-Qwen path passed again, an attempted thinking override was neutralized, the Agent network remained internal-only, the upstream key remained absent from the Agent container, and the pinned gateway image and runtime-profile fingerprint were unchanged.

No new blocker was found. ADR-0007's gateway, deadline, thinking-control, identity, regression, redaction, and removal gates are satisfied for ETAS-003. At the time of this approval, the two upstream fixes had not merged; the approval also did not waive the later ETAS-005/006 credential-isolation or ENV-003 native-Linux/independent-validation gates. PM synchronization is complete and ETAS-003 is closed.

Post-review update on 2026-09-05: upstream closed both Issues after merging the fixes into `etas` `e8a38bc` and `etas-core` `64997ee`. ETAS-009 migrated Nomo to those revisions, refreshed the runtime identity, removed the equivalent temporary changes, and passed independent TL review. ETAS-0001/0002 are now `Verified`; formal software bug closure remains pending QA-REL and PM.

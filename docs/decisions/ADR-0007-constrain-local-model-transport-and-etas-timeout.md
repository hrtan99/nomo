# ADR-0007: Constrain Local Model Transport and Make the Etas Model Deadline Explicit

- Status: Accepted
- Date: 2026-09-04
- Owner: Technical Lead (TL)
- Approver: Technical Lead (TL)
- Related goals: G-01, G-04, G-06, G-08
- Related work items: ETAS-003, ETAS-005, ETAS-006, ENV-003, AGENT-002
- Related risks: R-02, R-07, R-08, R-13, R-14
- Related decisions: ADR-0005, ADR-0006
- Supersedes / superseded by: none; refines ADR-0005 and ADR-0006

## Context

ETAS-003 proved that omlx 0.6.4 serves the explicitly selected `Qwen3.5-9B-MLX-4bit` model and that a restricted Docker Desktop container can reach it. The same evidence found two independent compatibility boundaries in the locked Etas CLI:

1. the `omlx-openai` adapter does not send omlx's `chat_template_kwargs.enable_thinking` request extension; and
2. the model transport uses a fixed approximately 4.5-second aggregate request deadline that cannot be configured by a runtime profile.

omlx 0.6.4 supports a persisted per-model `enable_thinking` setting and can prevent a request from overriding that key. That provides a narrow P0 mitigation for thinking behavior. It does not repair the Etas-side deadline. A network relay also cannot extend a deadline enforced by the Etas client.

The default Nomo container intentionally has no network. Enabling Docker bridge networking for the Agent would expose more destinations than the selected local model and would conflict with ADR-0005's least-authority contract.

## Decision Drivers

- Restore a usable local Qwen 3.5 9B path without granting general network access to Agent-controlled work.
- Keep model identity, request deadline, authority, and secret handling explicit and reviewable.
- Avoid a permanent fork or a custom non-Etas model protocol implementation.
- Keep deterministic model tests as the merge gate and treat macOS omlx as a development-only integration path.
- Give every temporary upstream workaround an Issue handoff, identity, regression suite, and removal condition.

## Options Considered

### Change only the prompt or token budget

Rejected. `/no_think` did not disable thinking, and a larger token budget only moved the failure to the fixed transport deadline.

### Use only an omlx server profile

Rejected as the complete solution. It can disable thinking but cannot change the Etas client's deadline.

### Use a relay as a protocol and timeout workaround

Rejected. A relay can constrain destinations and isolate the upstream credential, but it cannot extend the caller's deadline. Adding custom response semantics would create a second model adapter and a larger removal burden.

### Patch only the locked Etas model deadline and constrain omlx thinking server-side

Selected, together with a transport-only gateway. This is the smallest combination that addresses the measured incompatibilities while preserving clear ownership boundaries.

## Decision

ADR-0006 remains in force: P0 retains local omlx with explicit `Qwen3.5-9B-MLX-4bit` for controlled integration testing and uses a deterministic model stub for repeatable gates.

### omlx model profile

- The dedicated Qwen 3.5 9B test profile must set `enable_thinking=false` and mark `enable_thinking` as forced against per-request override.
- Every request and Etas runtime profile must name `Qwen3.5-9B-MLX-4bit`; the server default is never authoritative.
- ENG-AGENT records a secret-free export or hash of the effective per-model settings and proves both the disabled-thinking response and rejection or neutralization of an attempted override.
- This is a provider-specific P0 constraint, not a claim that the Etas adapter supports thinking control.

### Container-to-omlx transport

- The default `dev` service retains `network_mode: none`.
- A dedicated, opt-in model-integration service may join only an internal Docker network shared with a trusted transport gateway. It must not join the ordinary dependency-acquisition service or a general outbound network.
- Only the gateway may reach the fixed upstream `host.docker.internal:8848` destination on Docker Desktop. The gateway is transport-only: it may allowlist the chat-completions path, bound request/response size, apply a connection deadline, strip an inbound authorization header, inject the upstream key from a runtime-only mounted secret, and redact logs. It must not synthesize model responses or claim to fix the Etas response deadline.
- The Agent-side runtime profile points to the gateway, keeps `program_network_endpoints` empty, and names the selected model explicitly. A distinct ephemeral gateway credential is used if client authentication is required; the real omlx key is not injected into the Agent container.
- The gateway image and configuration must be pinned, run non-root and read-only with dropped capabilities and bounded resources, publish no host port, and fail closed for wrong method/path, authentication, model service failure, or upstream destination mismatch.
- This real-model route is explicitly a Docker Desktop/macOS development adapter. Native-Linux acceptance uses the deterministic model service on the same internal-boundary shape; it does not claim that macOS-only omlx runs on native Linux.

ETAS-005 and ETAS-006 must prove that model-requested commands cannot obtain the gateway or upstream credential. If process-environment inheritance defeats that boundary, the integrated model path remains blocked until the Host adapter is separated from command execution or an equivalent least-authority design is approved.

### Temporary Etas timeout patch

- ENG-AGENT may prepare a minimal downstream patch against the locked Etas source that exposes an explicit model request deadline through the runtime profile and includes the effective non-secret value in the runtime-profile fingerprint.
- The setting must be bounded, reject invalid values, preserve cancellation, and remain distinct from Agent token budgets and retry counts. Nomo's local-model profile uses an explicit bounded value; no global silent timeout increase is accepted.
- Model generation retries remain at one attempt unless a later decision proves idempotent retry semantics.
- The build record must include the upstream revision, upstream Cargo lock hash, patch hash, resulting CLI binary hash, and affected regression results. ETAS-001, ETAS-002, and ETAS-003 must be rerun before integration.
- No broader adapter fork, custom model protocol, or non-Etas product implementation is approved by this decision.

## Upstream Classification and Handoff

The two findings require separate upstream records and reproductions:

1. **Configurable model request deadline** — probable `LANG-GAP` / `CLI-PKG` configuration gap, S1 while it blocks the P0 live model path. The locked design asks live tests to use a small local model and a short timeout but does not promise a runtime-profile timeout setting, so this is not presented as an implementation violation. The locked core owns `TimeoutConfig`, while the locked CLI manifest/runtime-profile layer does not expose or apply it for models. Preferred initial Issue repository: `etas`, linking `etas-core` where required.
2. **omlx thinking-control option** — probable `LANG-GAP` / `CORE-HOST` provider-option gap, S2 because the forced omlx model profile is an approved narrow mitigation. Preferred Issue repository: `etas-core`.

ETAS-LIAISON must minimize each issue independently, search for duplicates, and complete the defect-register evidence before submission. This accepted ADR is the technical approval for both handoffs, so no second TL submission review is required while the Issue content remains within the classifications and scope above. A material change discovered during minimization or duplicate search returns to TL. This ADR does not claim that either Issue has been submitted.

## Consequences

### Benefits

- The Agent does not receive general internet or host-network authority for model testing.
- The upstream omlx credential remains outside the Agent container.
- Thinking behavior and the model deadline are explicit, testable configuration rather than prompt conventions.
- The deterministic path remains portable to native Linux and independent of local-model availability.

### Costs and Risks

- The temporary Etas patch changes the accepted CLI identity and adds compatibility maintenance until upstream support is available.
- The trusted gateway becomes development infrastructure that requires pinning, negative tests, and secret/log review.
- The omlx per-model profile is local state and must be fingerprinted to prevent silent drift.
- Command-process secret isolation is not yet verified; the real integrated path remains gated by ETAS-005 and ETAS-006.

### Follow-up Actions and Owners

- ENG-AGENT implements the bounded Etas timeout configuration, omlx profile verification, and transport-only gateway artifacts under ETAS-003, then reruns the affected ETAS matrices.
- ETAS-LIAISON prepares and submits two independent upstream records and Issues after minimization and duplicate search, using this accepted ADR as the approval gate.
- QA-REL validates network, credential, failure, cancellation, and native-Linux deterministic-boundary cases under ENV-003 and the later integration gates.
- PM tracks the implementation, upstream records, risk state, and ETAS-003 closure.

## Verification and Removal Criteria

ETAS-003 may close only after the real Etas-to-Qwen call succeeds through the approved gateway with thinking forced off, the configured deadline and profile fingerprints are recorded, negative transport/authentication/model/timeout/redaction cases pass, the default container remains offline, and the deterministic matrix remains green.

Remove the downstream Etas patch when an approved upstream Etas revision exposes an equivalent bounded model deadline, the Nomo runtime profile and fingerprint migrate successfully, and the ETAS-001 through ETAS-003 regressions pass without the patch. Remove the omlx server constraint only when the approved Etas adapter can express and verify the required thinking behavior per request. Reconsider ADR-0006 if either workaround cannot meet these gates without adding material non-Etas product logic or weakening the environment boundary contract.

## Upstream Merge Event

On 2026-09-05, upstream closed `etas#1` and `etas-core#1` after merging the model deadline and typed omlx option into `etas` `e8a38bc` and `etas-core` `64997ee`. ETAS-009 subsequently validated those merged revisions, updated the runtime fingerprint, reran ETAS-001 through ETAS-003 and both standalone software bug regressions, and removed each equivalent temporary change. TL independently accepted the migration; the workaround provisions in this decision are now historical and reopen only if the supported dependency state regresses.

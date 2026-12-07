# ADR-0006: Use Local omlx with Qwen 3.5 9B for Model Testing

- Status: Accepted
- Date: 2026-09-03
- Owner: Technical Lead (TL)
- Facilitator: Project Manager (PM)
- Approver: Project Sponsor / Product Owner (PO)
- Approval Date: 2026-09-03
- Related work items: GOV-003, ETAS-003, AGENT-002
- Related goals: G-01, G-04, G-06
- Supersedes / superseded by: none

## Context

Nomo needs one model path for P0 feasibility and integration testing. Supporting several Providers would add configuration, compatibility, and failure-handling work before the basic Etas agent loop is proven.

The PO has selected a local `omlx` service hosting Qwen 3.5 9B as the initial model-testing path.

## Decision

- Use local `omlx` with Qwen 3.5 9B for P0 model integration and manual testing.
- Keep a deterministic model stub for repeatable unit and end-to-end tests.
- Treat the exact `omlx` endpoint, protocol behavior, model identifier, timeout behavior, streaming support, and error format as ETAS-003 verification work rather than assumptions.
- Keep remote Providers and multi-Provider compatibility outside P0 unless the PO approves a scope change.
- Do not persist model requests or responses without applying the project's session bounds and redaction rules.

## Consequences

- P0 can test the model loop without requiring a remote model account.
- Local model availability and performance become development-environment dependencies that must be recorded by ETAS-003.
- Results from one local 9B model do not establish compatibility or quality claims for other models or Providers.
- The deterministic test path remains independent of local model nondeterminism and availability.

## Verification

ETAS-003 must record the actual `omlx` configuration used by Nomo and demonstrate:

- a successful model request and response through the selected local interface;
- timeout, connection failure, malformed response, and unavailable-model behavior;
- clear separation between deterministic stub tests and local-model integration tests;
- no secrets or unredacted private content in committed configuration, traces, or durable sessions.

Revisit this decision if `omlx` cannot provide the minimal request/response behavior required by the Etas agent loop or if the 9B model cannot run acceptably in the approved development environment.

# Architecture Decision Records

ADRs record material technical or governance decisions that are difficult to reverse. An accepted conclusion is not rewritten; a later change is recorded in a new ADR that explicitly supersedes the earlier decision.

## Status Values

`Proposed → Accepted → Superseded`; a record may also be `Rejected` or `Deprecated`.

## Index

| ADR | Title | Status | Date | Owner |
|---|---|---|---|---|
| [ADR-0001](ADR-0001-repository-layout.md) | Separate project documents, product code, tests, and reproductions | Accepted; partially superseded by ADR-0002 | 2026-09-02 | PM |
| [ADR-0002](ADR-0002-local-agent-documents.md) | Keep local development and agent documents untracked | Accepted | 2026-09-02 | PM |
| [ADR-0003](ADR-0003-continuous-flow-and-upstream-liaison.md) | Use continuous milestone flow and lightweight upstream Issue reporting | Accepted | 2026-09-02 | PM |
| [ADR-0004](ADR-0004-p0-resumable-sessions-and-line-terminal-ui.md) | Include reliable local session resume and a line-oriented terminal UI in P0 | Accepted | 2026-09-03 | PM |
| [ADR-0005](ADR-0005-linux-first-containerized-development.md) | Use a Linux-first OCI development and acceptance environment | Accepted | 2026-09-03 | TL |
| [ADR-0006](ADR-0006-use-local-omlx-qwen35-9b-for-model-testing.md) | Use local omlx with Qwen 3.5 9B for model testing | Accepted | 2026-09-03 | TL |
| [ADR-0007](ADR-0007-constrain-local-model-transport-and-etas-timeout.md) | Constrain local model transport and make the Etas model deadline explicit | Accepted | 2026-09-04 | TL |
| [ADR-0008](ADR-0008-nomo-session-store-and-operation-boundaries.md) | Nomo-owned sessions and serial operation boundaries | Proposed; ETAS-012 assessment closed; D-09 approved; ETAS-013 partial isolated execution delivered; independent review, remaining coverage and contract/QA/ENV evidence pending; ETAS-015 source/plan review closed | 2026-09-08 | TL |
| [ADR-0009](ADR-0009-foundation-step-validation.md) | Bounded foundation step validation | Accepted local workaround; independently verified | 2026-09-10 | TL |
| [ADR-0010](ADR-0010-foundation-sloc-counter.md) | Pin the foundation SLOC counter | Accepted for TL D-10 review; QA confirmation pending | 2026-09-10 | TL |
| [ADR-0011](ADR-0011-isolated-session-store-product-package.md) | Isolated session store product package | Accepted; package, counter v2 and bounded runtime independently verified | 2026-10-03 | TL |
| [ADR-0012](ADR-0012-session-publication-versioned-cas.md) | Versioned CAS for session publication | Accepted scoped workaround; independently verified, ETAS-0013 Mitigated | 2026-10-03 | TL |

Create new ADRs from the [template](../templates/ADR_TEMPLATE.md) using a four-digit sequential number. Each ADR should link to relevant goals, work items, risks, Etas defects, and superseded decisions.

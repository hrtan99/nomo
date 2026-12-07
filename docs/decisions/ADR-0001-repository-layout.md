# ADR-0001: Separate Project Documents, Product Code, Tests, and Reproductions

- Status: Accepted; project-document classification partially superseded by [ADR-0002](ADR-0002-local-agent-documents.md)
- Date: 2026-09-02
- Owner: Project Manager (PM)
- Approver: Project Sponsor, based on the explicit initiation requirement to separate documents from code
- Related goals: G-04, G-05, G-06

## Context

Nomo began as an empty directory. The project must both develop a minimal Etas coding agent and manage Etas defects, project plans, risks, and engineering evidence. Product implementation, management documents, automated tests, and upstream minimal reproductions have different owners, lifecycles, and SLOC-accounting rules. Mixing them would obscure responsibility and weaken the credibility of the 10,000-line constraint.

## Decision

Adopt these top-level boundaries:

- `docs/`: formal project, planning, team, architecture, quality, ADR, and Etas feedback documents. The treatment of local development and agent documents is defined by ADR-0002.
- `src/`: Nomo Etas product code.
- `tests/`: tests, fixtures, and golden data.
- `examples/repros/`: minimal, independent, executable Etas defect reproductions.
- `scripts/`: build, CI, measurement, and other engineering automation.

The repository root contains only project entry points and repository-level configuration. Runtime product logic counts toward Core Product SLOC regardless of its actual path or implementation language, preventing directory placement from evading the 10,000-line gate.

## Responsibility Boundaries

- The PM maintains formal project, planning, and team documents and does not modify product, test, reproduction, or script implementation.
- The TL approves architecture, ADRs, and product implementation.
- QA-REL maintains tests and quality/release evidence.
- ENG-AGENT and the TL own runtime integration and dependency decisions. ETAS-LIAISON maintains minimal reproductions and upstream Issue content only.

## Consequences

Benefits:

- Project documents and code are clearly separated, with explicit ownership and review paths.
- SLOC, tests, and Etas minimal reproductions can be reported independently.
- Upstream problems retain minimal evidence without contaminating product implementation.

Costs and constraints:

- Behavior changes may require synchronized evidence across multiple linked directories.
- The team must prevent product logic from moving into `scripts/` or `examples/` to evade accounting.
- Git does not track empty directories, so `.gitkeep` files are used during bootstrap and may be removed once real content exists.

## Alternatives Considered

- Mix all content under one `project/` directory: rejected because responsibility and SLOC boundaries would be unclear.
- Put Etas defect reproductions directly in product tests: rejected as the default because standalone upstream reproductions and Nomo regression tests serve different purposes, although they should link to each other.

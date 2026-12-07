# ADR-0002: Keep Local Development and Agent Documents Untracked

- Status: Accepted
- Date: 2026-09-02
- Owner: Project Manager (PM)
- Approver: Project Sponsor, through the explicit instruction dated 2026-09-02
- Supersedes: ADR-0001 only where it previously treated development-process and agent-working documents as tracked project documents
- Related goals: G-04, G-06

## Context

The initial repository baseline tracked both formal project documents and working instructions for developers and coding agents. The Project Sponsor subsequently required all documents to be written in English and requested that development and agent working documents be grouped under `docs/agent/` and excluded from version control, while the remaining directories retain formal project documents.

## Decision

- All formal project documents tracked by this repository are written in English.
- Local developer and coding-agent working agreements, handoffs, scratch notes, prompt drafts, command notes, and similar operational material belong under `docs/agent/`.
- `docs/agent/` is designated local-only and listed in `.gitignore` for any future version-control setup. It is not part of the shared project-document baseline.
- The tracked root `AGENTS.md` and tracked `docs/process/DEVELOPMENT_WORKFLOW.md` are removed. English local equivalents may exist under `docs/agent/`.
- Formal project documents must not link to or depend on ignored files. Project goals, scope, status, risks, decisions, quality gates, release evidence, and Etas defect records remain tracked in their domain directories.

## Consequences

Benefits:

- The tracked repository contains only formal English project documents and project artifacts.
- Local development and agent material can evolve without creating project-history noise.
- Formal sources of truth remain clearly separated from temporary operational notes.

Costs and constraints:

- If version control is initialized later, other copies will not automatically receive local agent instructions or the local development workflow.
- Tooling that discovers only a root `AGENTS.md` will not automatically receive the local instructions; each environment must load `docs/agent/AGENTS.md` when needed.
- No build, review, release, or governance decision may rely exclusively on `docs/agent/`.

## Verification

- `.gitignore` contains `docs/agent/` for any future Git initialization.
- No root `AGENTS.md` or tracked-process directory is required for the formal project-document layout.
- Formal Markdown documents contain no links to `docs/agent/`.
- All Markdown documents, including local ignored files, contain no Chinese prose.

# Nomo Project-Document Index

Only formal, shared project documents belong outside `docs/agent/`. This project directory is not currently initialized as a version-control repository.

| Area | Content | Owner | Primary Approver |
|---|---|---|---|
| `project/` | Goals, scope, and success criteria | PM | Product Owner |
| `team/` | Roles, responsibilities, and RACI | PM | Product Owner |
| `planning/` | Roadmap, status, backlog, and risks | PM | Product Owner / Technical Lead |
| `architecture/` | Technical architecture and boundaries | Technical Lead | Technical Lead |
| `decisions/` | Architecture and governance decision records | Decision owner | Defined by each ADR |
| `quality/` | Testing, SLOC, quality, and release gates | QA/Release | Technical Lead |
| `etas/` | Upstream reference, defect process, and register | TL for technical reference; ETAS-LIAISON for upstream Issue records | Technical Lead; PM oversees completeness |
| `templates/` | Reusable formal project-document templates | PM | Relevant domain owner |

`docs/agent/` is designated local-only and listed in `.gitignore` for any future version-control setup. It is not a formal source of truth and must never be the only location for project scope, status, decisions, risks, quality evidence, or defect records. Formal project documents must not link to files in that directory.

## Document Status

Every controlled project document should identify its status, owner, approver, last-updated date, and review triggers near the beginning.

- `Draft`: under development and not a commitment baseline.
- `Proposed`: awaiting approval.
- `Approved`: the current baseline.
- `Superseded`: replaced by a newer document, which must be linked.
- `Archived`: retained for historical reference only.

## Event-Driven Updates

- `planning/STATUS.md`: update whenever milestone state, staffing, scope, or a decision changes.
- `planning/RISK_REGISTER.md`: update whenever a risk trigger, assumption, issue, or dependency changes.
- `etas/DEFECT_REGISTER.md`: update after reproduction, upstream submission, fix availability, or verification.
- Goals, scope, and quality gates: changed only through formal change review.
- ADRs: an accepted conclusion is not overwritten; a changed decision requires a new ADR with an explicit supersession link.

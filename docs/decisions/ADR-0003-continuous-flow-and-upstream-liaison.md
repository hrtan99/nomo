# ADR-0003: Use Continuous Milestone Flow and Lightweight Upstream Issue Reporting

- Status: Accepted
- Date: 2026-09-02
- Owner: Project Manager (PM)
- Approver: Project Sponsor, through the explicit instruction dated 2026-09-02
- Related goals: G-05, G-06

## Context

The initial plan introduced a dedicated ETAS/Runtime Engineer, a multi-repository SHA matrix, and calendar-based milestone dates. The project operates continuously, wants a small team, and does not need heavyweight source-revision governance for normal development.

## Decision

- Remove the dedicated ETAS/Runtime engineering seat.
- Keep an optional, part-time `ETAS-LIAISON` role whose only responsibilities are preparing minimal reproductions, submitting upstream Issues, and tracking upstream responses.
- Assign runtime profiles, Host Services, authority, model integration, file/command integration, and Etas dependency updates to ENG-AGENT under TL technical accountability.
- Manage Etas dependencies through the normal project manifest and lockfile. Record the Etas CLI version and relevant environment for routine evidence; capture a specific revision only when it is materially required to reproduce an issue.
- Manage work as a continuous ordered milestone flow. Roadmaps and work queues define sequence, dependencies, state, and exit criteria, but do not contain duration estimates, target dates, business-day SLAs, or periodic reporting schedules.
- Document `Last Updated` dates remain as audit metadata and are not delivery estimates.

## Consequences

Benefits:

- The team has fewer roles and clearer implementation ownership.
- Normal development avoids unnecessary multi-repository hash administration.
- Work can progress continuously whenever capacity is available, without artificial calendar commitments.

Constraints:

- Upstream reports must still include enough version and environment information to reproduce the issue.
- Milestone exit criteria, queue priority, and blockers become the primary progress controls.
- ETAS-LIAISON must not become the implicit owner of runtime implementation or dependency maintenance.

## Verification

- Team and RACI documents contain no ETAS/Runtime Engineer implementation seat.
- Upstream Issue templates request only the active Etas version/environment plus an optional relevant revision.
- The roadmap contains no dates or duration estimates.
- Status, risk, defect, and local development documents use event-driven updates rather than daily, weekly, or business-day SLAs.

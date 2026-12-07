# ADR-0005: Use a Linux-First OCI Development and Acceptance Environment

- Status: Accepted
- Date: 2026-09-03
- Approval Date: 2026-09-03
- Owner: Technical Lead
- Facilitator: Project Manager (PM)
- Approver: Project Sponsor / Product Owner (PO)
- Related goals: G-03, G-04, G-06, G-07, G-08
- Related work items: ENV-001, GOV-005, ENV-002, ENV-003, ETAS-001
- Related risks: R-03, R-05, R-07, R-11, R-13
- Supersedes / superseded by: none

## Context

Running an experimental Coding Agent and its command tools directly on the developer's macOS host exposes more host state than the MVP needs. Before this decision, the PO had expressed a preference for Linux as the first product and acceptance platform, with macOS serving only as the development host for a containerized Linux environment, but the canonical backend had not yet been selected.

Both Docker Desktop and Apple `container` can run Linux container images on macOS. Docker Desktop provides the more established Dockerfile, build, and CI workflow, while Apple `container` uses a lightweight virtual machine per container and consumes OCI-compatible images. Apple `container` is limited to Apple silicon and macOS 26, and its official project describes the tool as under active development. An OCI-compatible image does not by itself make Docker-specific and Apple-specific command-line launchers interchangeable.

A container is also not an absolute host boundary. A writable host bind mount allows the guest workload to change the mounted host files, and access to a container-engine socket can provide much broader control. The environment design must therefore minimize shared host state rather than relying on the word “container” as a containment claim.

## Decision Drivers

- Keep Nomo and its command-execution tests off the macOS host environment by default.
- Produce repeatable Linux build, test, and acceptance evidence.
- Keep the environment portable to native Linux CI and avoid a macOS-only product commitment.
- Minimize writable host exposure, engine control, credentials, and network authority.
- Maintain one canonical acceptance path instead of two subtly different supported backends.
- Avoid making an experimental isolation feature a required P0 dependency.

## Options

### Option A: Canonical OCI/Docker workflow with native Linux acceptance

Define the environment as an OCI image built from a Dockerfile-compatible recipe, use Docker as the canonical local development backend, and run final gates in native Linux CI. Apple `container` may be evaluated as an optional local compatibility backend against the same image and QA matrix.

### Option B: Apple Container as the canonical backend

Use Apple `container` as the required local backend. This provides a per-container lightweight-VM model but restricts the required developer environment to Apple silicon and macOS 26 and does not provide a Docker CLI or Compose compatibility commitment.

### Option C: Treat Docker and Apple Container as equal P0 backends

Maintain and support two launch paths from the beginning. This increases the environment, testing, documentation, and failure-diagnosis surface without improving Nomo's core Coding Agent capability.

### Option D: Run directly on macOS

This is the simplest setup but does not address the PO's host-risk concern and would turn macOS behavior into an implicit product dependency.

## Decision

Select Option A, with the following boundaries:

- The proposed product and acceptance target is Ubuntu 26.04 LTS on `linux/arm64`. The Docker Official Image is pinned to the arm64 manifest digest recorded in the [environment architecture](../architecture/ENVIRONMENT.md). macOS is a development host only and is not a supported Nomo runtime for 0.1.
- One OCI image definition is the portable environment artifact. Docker-specific or Apple-specific launch commands remain thin adapters and must not define product behavior.
- Docker is the canonical local backend because it aligns with the intended native Linux CI workflow. Apple `container` is optional until it independently passes the same environment and QA matrix.
- A Docker Sandbox or another private-clone workflow may be evaluated in M1 for untrusted Agent execution, but no early-access isolation feature becomes a required P0 dependency.
- Final product, boundary, and compatibility claims come from the selected native Linux acceptance environment, not merely from launching a Linux image on macOS.
- The first local implementation uses Docker Desktop on Apple-silicon macOS. Final acceptance requires the same image definition and source to pass on a clean native Ubuntu 26.04 LTS arm64 host.

## Minimum Environment Boundary Contract

- Do not mount the macOS root, home directory, SSH configuration, cloud credentials, keychain data, or container-engine control socket into the Agent environment.
- Do not use privileged mode, host PID/network namespaces, device mounts, or additional Linux capabilities unless a separately approved test requires them.
- Run as a non-root user, drop unnecessary capabilities, prohibit privilege escalation, constrain CPU/memory/PIDs, and use a read-only container root filesystem with explicit writable volumes or temporary filesystems where feasible.
- Keep the working copy in a container-managed volume or private clone by default. Export a reviewed patch or artifact to the host. If a host workspace is intentionally bind-mounted read-write for an approved workflow, expose only that workspace and treat it as writable by the Agent.
- Keep dependency acquisition separate from ordinary Agent command execution. Model-provider network access does not grant network access to model-requested commands.
- Inject secrets only at runtime through an approved narrow path. Do not store them in image layers, build logs, environment snapshots, traces, fixtures, or durable sessions.
- Bind any required published port to loopback explicitly and do not expose host integration, SSH-agent forwarding, or host services by default.
- Pin the base image by digest for acceptance, record the normal tool versions, and verify the same source and image definition in native Linux.
- Forward cancellation and termination correctly so the container and all Agent-owned child processes are cleaned up.

## Consequences

### Benefits

- Development and acceptance use Linux while the Mac remains a limited orchestration host.
- The portable artifact and native Linux gate reduce dependence on one macOS container implementation.
- The boundary contract directly limits the host paths, sockets, credentials, and networks exposed to Agent-controlled commands.
- Apple `container` can still be evaluated without committing the release to two backends.

### Costs and Risks

- A developer container adds image maintenance, UID/GID, signal, volume, cache, and cross-architecture concerns.
- A container-owned working copy requires an explicit reviewed path for bringing changes back to the host.
- Docker Desktop use is subject to Docker's subscription terms; project and organization eligibility must be confirmed.
- Local Apple-silicon results do not prove compatibility with every Linux architecture.

### Follow-up Actions and Owners

- TL completes ENV-001: risk model, Linux distribution/architecture, canonical backend recommendation, filesystem/network/secret contract, and ADR review.
- PO accepted GOV-005 and the Linux/arm64 plus Docker baseline on 2026-09-03.
- ENG-AGENT completes ENV-002: reproducible OCI environment and the canonical launcher, without broad host mounts or engine-socket access.
- QA-REL completes ENV-003: independent isolation checks and clean native-Linux reproduction evidence.
- PM assigns and tracks these items after the PO appoints the role holders; the PM does not implement the environment.

## Verification and Reversal Criteria

The decision is verified only when a clean canonical container build and a clean native Linux run reproduce the Etas and Nomo gates, the negative isolation checks pass, and no product behavior depends on macOS or an optional backend. Reconsider the backend if its license is incompatible with the project, required Etas functionality is unavailable, the boundary contract cannot be enforced, or the environment cannot be reproduced in native Linux.

## Official References

- [Apple container project, requirements, OCI support, and status](https://github.com/apple/container)
- [Apple container volume documentation](https://github.com/apple/container/blob/main/docs/volumes.md)
- [Docker Desktop installation, platform support, and subscription notice](https://docs.docker.com/desktop/setup/install/mac-install/)
- [Docker bind-mount behavior and host-write risk](https://docs.docker.com/engine/storage/bind-mounts/)
- [Docker Engine documentation](https://docs.docker.com/engine/)
- [Docker Sandboxes documentation](https://docs.docker.com/ai/sandboxes/)

# Linux Development and Acceptance Environment

- Status: Accepted baseline; local Docker path implemented and awaiting independent verification
- Owner: Technical Lead (TL)
- Approver: Product Owner (platform/backend decision); QA/Release Lead (independent boundary and native-Linux evidence)
- Last Updated: 2026-09-03
- Related work items: ENV-001, GOV-005, ENV-002, ENV-003, ETAS-001
- Related decision: [ADR-0005](../decisions/ADR-0005-linux-first-containerized-development.md)
- Review triggers: base-image update, toolchain change, container-backend change, failed isolation check, or M1 exit review

## 1. Selected Baseline

The approved P0 product and acceptance baseline is Ubuntu 26.04 LTS on `linux/arm64`. Docker Desktop is the canonical local backend on Apple-silicon macOS. macOS is an orchestration host only and is not a supported Nomo runtime. Final acceptance requires the same image definition and source to pass on a clean native Ubuntu 26.04 LTS arm64 host.

The base is the Docker Official Image for Ubuntu 26.04 LTS, pinned to the arm64 manifest digest:

```text
ubuntu:26.04@sha256:61b65dc6bddff5e68c552f22126fe77496395f956ff2e983e05d8a52efd63e55
```

The moving `latest`, `26.04`, and `resolute` tags are not used as the effective build identity. Updating the digest is an explicit dependency change that requires rebuild and regression evidence.

## 2. Environment Artifacts

| Artifact | Responsibility |
|---|---|
| `/Dockerfile` | Pinned Ubuntu base, build tools, Rust/Cargo, and the non-root `nomo` user |
| `/compose.yaml` | Runtime isolation, resource limits, workspace mount, offline and explicit-network profiles |
| `/scripts/container-build.sh` | Canonical local image build |
| `/scripts/container-shell.sh` | Default offline shell; `--networked` selects the explicit dependency-acquisition profile |
| `/scripts/container-smoke.sh` | OS, architecture, user, toolchain, root-filesystem, capability, privilege, socket, and network checks |

Canonical commands:

```bash
./scripts/container-build.sh
./scripts/container-smoke.sh
./scripts/container-shell.sh
```

Dependency acquisition is intentionally separate from ordinary Agent command execution:

```bash
./scripts/container-shell.sh --networked
```

The networked profile is for deliberate dependency retrieval only. It is not authority for model-requested commands and must not be used as the default Agent runtime.

## 3. Risk Model

The protected assets are host files outside this repository, Docker-engine control, user credentials and secret stores, host services, the network, and host compute availability. The primary risk is accidental or model-directed code executing commands with more host authority than the current Nomo task requires.

The local Docker boundary reduces exposure but is not treated as an absolute containment layer. Docker Desktop and its VM remain trusted infrastructure. A failure of the Docker daemon or Docker Desktop is outside this environment's containment claim.

## 4. Boundary Contract

### Filesystem

- The container root filesystem is read-only.
- The only host bind mount is this repository at `/workspace`, intentionally read-write for approved development. Container code can therefore modify or delete files in this repository.
- Cargo cache data is stored in the Docker-managed `nomo-cargo-cache` volume, not in a host home-directory mount.
- `/tmp` and the user cache are bounded `tmpfs` mounts with `nosuid`, `nodev`, and `noexec`.
- Host root, home, SSH, cloud credentials, keychain, Docker socket, devices, and unrelated repositories are not mounted.

### Privilege and process ownership

- Processes run as fixed non-root UID/GID `10001:10001`.
- All Linux capabilities are dropped and `no-new-privileges` is enabled.
- Privileged mode, host PID/network namespaces, device mounts, and engine-socket access are absent.
- Docker Compose injects its init process as PID 1 for signal forwarding and child reaping.
- The runtime is limited to 4 CPUs, 4 GiB memory, and 256 PIDs, with a 10-second stop grace period.

### Network and secrets

- The default `dev` service uses `network_mode: none` and publishes no ports.
- The separately selected `dependency` service uses a bridge network only for deliberate dependency acquisition.
- No secret is built into the image or declared in Compose. The selected local `omlx` test path requires no repository-stored credential; if the actual endpoint uses authentication, ETAS-003 must define a runtime-only injection path and verify redaction.
- Docker daemon proxy settings are inherited by image builds and remain part of the trusted local Docker configuration; they are not made available to the offline runtime.

## 5. Current Evidence

Verified locally on 2026-09-03 before committing this proposal:

- Host: Apple-silicon macOS 26.6.2 (`arm64`).
- Backend: Docker Desktop 4.43.1, Docker Engine/CLI 28.3.0, LinuxKit arm64 VM.
- Official Ubuntu base: Ubuntu 26.04 LTS (Resolute Raccoon), `aarch64`.
- Ubuntu repository candidate for Rust and Cargo: 1.93.1, above the currently documented Etas minimum Rust version of 1.85.
- Canonical local image build: passed; local image tag `nomo-dev:ubuntu-26.04-arm64`.
- ENG-AGENT ownership verification: a `docker compose --file compose.yaml build --pull --no-cache dev` rebuild passed from the pinned Ubuntu base without using the prior package-install layer; resulting local image ID `sha256:fd69c8a6dcf422f2509e8eb14baa04639049f685a997679fbf7499b632a0ae75`.
- Offline boundary smoke: passed for read-only root, Docker-provided PID 1 init, non-root UID/GID, no effective capabilities, `no-new-privileges`, absent Docker socket, disabled network, and configured CPU/memory/PID limits.
- Explicit dependency-acquisition profile: passed an outbound HTTPS reachability check.
- Installed toolchain: Rust/Cargo 1.93.1, Clang 21.1.6, CMake 4.2.3, Git 2.53.0, and ripgrep 15.1.0.

The direct package versions observed in that no-cache build were:

```text
bash=5.3-2ubuntu1
build-essential=12.12ubuntu2.26.04.2
ca-certificates=20260601~26.04.1
cargo=1.93.1ubuntu1
clang=1:21.1.6-71
cmake=4.2.3-2ubuntu2
curl=8.18.0-1ubuntu2.4
file=1:5.46-5build2
git=1:2.53.0-1ubuntu1
jq=1.8.1-4ubuntu2
less=668-1build1
libssl-dev:arm64=3.5.5-1ubuntu3.5
pkg-config:arm64=2.5.1-4
procps=2:4.0.4-9ubuntu1
python3=3.14.3-0ubuntu2
ripgrep=15.1.0-1ubuntu1
rustc=1.93.1ubuntu1
tini=0.19.0-6
xz-utils=5.8.3-1
```

These results are local Docker Desktop evidence only. They do not satisfy ENV-003 or the native-Linux M1 exit gate.

## 6. Open Verification and Limitations

- Docker Desktop reports a daemon-level raw-iptables warning. The default container has no network, but QA must assess this warning before ENV-003 acceptance.
- The Ubuntu base and Dockerfile frontend digests are fixed, and the direct package versions from the owner-verified build are recorded above. The `apt` indexes and transitive packages are not snapshot-pinned, so future clean builds are not claimed to be bit-for-bit identical; M1 acceptance must either adopt a stable snapshot or explicitly accept and regression-test dependency refreshes.
- Docker Desktop evidence is not native-Linux evidence. A clean Ubuntu 26.04 LTS arm64 host must run the same build and smoke checks before M1 exit.
- Nomo now has an accepted Etas project manifest, lockfile, and verified CLI baseline from ETAS-001. ETAS-009 must refresh that baseline against merged `etas` `e8a38bc` and `etas-core` `64997ee` before the temporary model changes are retired.
- Provider access, secret injection, Etas Host Services, durable sessions, TTY behavior, and controlled command execution remain separate M1 spikes.
- Docker Desktop subscription eligibility and the project license remain PO decisions.

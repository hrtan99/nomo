# ETAS-001 CLI and Project Baseline Evidence

- Work item: ETAS-001
- Status: Accepted and closed
- Owner: Agent Core Engineer (ENG-AGENT)
- Evidence date: 2026-09-03
- Closure date: 2026-09-03
- Validation environment: canonical Docker environment, Ubuntu 26.04 LTS, `linux/arm64`

## 1. Delivered Baseline

- Root project manifest: `etas.toml`
- Root project lockfile: `etas.lock`
- Minimal deterministic entry: `src/nomo/main.es`
- CLI bootstrap: `scripts/etas-cli-bootstrap.sh`
- Read-only-workspace bootstrap launcher: `scripts/etas-cli-bootstrap-container.sh`
- Generated package materialization: `.etas/` (local and ignored; not source of truth)

The manifest declares the `nomo` 0.1.0 package with Etas edition 2026 and one `nomo.main::main` binary entry. The project has no package dependencies yet, so `etas.lock` contains zero locked packages. The lockfile is still required and is the source of truth for this dependency state.

The entry is intentionally deterministic and requests no actions or Host Services. ETAS-001 proves the manifest, package-lock, CLI, static-check, Phase 1 readiness, and checked-HIR execution path. Console, model, file, command, approval, trace, checkpoint, and terminal behavior remain assigned to ETAS-002 through ETAS-008 and are not claimed by this evidence.

## 2. CLI Identity and Dependency Resolution

The official Etas repository has no release tag or committed Cargo workspace lockfile at the selected source state. The CLI was therefore built from the official repository through the bootstrap script, using the following recorded identity:

| Item | Recorded value |
|---|---|
| Etas CLI | `etas 0.1.0` |
| Etas source | `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca` |
| Generated CLI Cargo lock SHA-256 | `20ea8b50fcaf509cc85fed81d8a0191fe5f2a74be3d406ef502a3fd8cda4dfdf` |
| `etas-core` resolved source | `a1636207a8c5c2aadbebf11543871ab058d86e00` |
| `etas-frontend` resolved source | `12ec1aa27e215e750d8cc9eb26633743609788e2` |
| `etas-interpreter` resolved source | `a5252c9c60f96327b91cb6647ef4fc4ef8404799` |
| Installed CLI SHA-256 | `f4afc8c082b4b89add63dee38c4448000feba15fef56040ff95b162576ff7eb7` |
| Rust / Cargo | `1.93.1` / `1.93.1` |
| Canonical local image ID | `sha256:fd69c8a6dcf422f2509e8eb14baa04639049f685a997679fbf7499b632a0ae75` |

`scripts/etas-cli-bootstrap.sh` rejects local Cargo patch/config files and modified source, checks out and verifies the exact recorded Etas source, creates the missing Cargo lockfile when necessary, rejects a lock whose hash differs from the reviewed dependency graph, uses system-owned Git/Cargo/install/hash tools with a controlled build `PATH`, builds with `cargo build --locked`, and installs the CLI into the Docker-managed Cargo volume. `scripts/etas-cli-bootstrap-container.sh` launches this through the explicit networked profile while replacing the project mount with a read-only mount. Normal project checks and execution run through the default network-disabled profile.

## 3. Reproduction Commands

Acquire and build the CLI deliberately through the networked dependency profile:

```bash
./scripts/etas-cli-bootstrap-container.sh
```

The clean-volume verification used the same read-only project mount and a disposable Cargo volume:

```bash
docker volume create nomo-etas-bootstrap-check
docker compose --file compose.yaml --profile networked run --rm --no-deps \
  --tty=false \
  --volume "$PWD:/workspace:ro" \
  --volume nomo-etas-bootstrap-check:/home/nomo/.cargo \
  dependency /workspace/scripts/etas-cli-bootstrap.sh
docker volume rm nomo-etas-bootstrap-check
```

Generate and materialize the normal Etas project dependency state:

```bash
./scripts/container-shell.sh /bin/bash -lc \
  'etas pkg update . && etas pkg lock . && etas pkg prepare .'
```

Run the baseline gates without network access:

```bash
./scripts/container-shell.sh /bin/bash -lc \
  'etas check . && etas check --all . && etas check --phase1 . && etas run . && etas effects .'
```

Rebuild the CLI from the resolved dependency graph without network access:

```bash
./scripts/container-shell.sh /bin/bash -lc \
  'cargo build --manifest-path /home/nomo/.cargo/etas-src/Cargo.toml --locked --offline --release --package etas_cli --all-features'
```

## 4. Results

| Check | Result |
|---|---|
| Bootstrap from an empty temporary Cargo volume | Passed; lock hash and installed binary hash matched the recorded values |
| `etas pkg update .` | Passed; zero dependencies and zero locked packages |
| `etas pkg lock .` repeated | Passed; stable `etas.lock` SHA-256 |
| `etas pkg prepare .` | Passed; local package index materialized |
| `etas check .` | Passed; one file checked |
| `etas check --all .` | Passed; one file checked |
| `etas check --phase1 .` | Passed; one file checked |
| `etas run .` | Passed; returned `i32` value `0`, two events, zero checkpoints |
| `etas effects .` | Passed; no escaping effects or requested/default actions; deterministic and locally supported |
| Offline `cargo build --locked` | Passed |

Every command reported above exited with status 0. The secret-free key transcript from the final offline project verification was:

```text
etas 0.1.0
wrote /workspace/etas.lock with 0 locked packages
pkg-lock exit=0
materialized /workspace into /workspace/.etas/package-index.json with 0 dependencies
pkg-prepare exit=0
checked 1 file
check exit=0
checked 1 file
check-all exit=0
checked 1 file
check-phase1 exit=0
run value: {"kind":"number","type":"i32","value":"0"}
events: 2, checkpoints: 0
run exit=0
effects 1 item
flow main
  escaping effects: []
  requested actions: []
  default actions: []
  determinism: Deterministic
  support: local
effects exit=0
```

The final hardened scripts were used for the clean-volume run, and the temporary Docker volume was removed after verification. No secret, credential, model request, or undeclared network access was used.

## 5. Project Artifact Hashes and SLOC

| Artifact | SHA-256 |
|---|---|
| `etas.toml` | `5d9403b56cb29826ac026230f773634ef2baa43cfb5a209adf6ac91d6c6ae8f0` |
| `etas.lock` | `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b` |
| `src/nomo/main.es` | `f7cf3b02e25cfe3f431d069584461aa3b116da4a1b2a002dc47042125e2e1bc0` |
| `scripts/etas-cli-bootstrap.sh` | `fda9217c15b376e785030f86133fc106979e9ab03528e2157562c1606850d66d` |
| `scripts/etas-cli-bootstrap-container.sh` | `2a8b63ba0af5927730e988b67343cdc7f06413663ffa78ee4c9adb9ad9693a25` |

Core product physical SLOC after this change is 5. The bootstrap script is engineering automation and is reported separately from core product SLOC.

## 6. Review Notes and Limitations

- The selected upstream source state does not commit a Cargo workspace lockfile. The bootstrap's generated-lock hash makes unexpected resolution drift fail closed, but an intentional CLI dependency refresh must update the source identity, expected lock hash, resolved repository identities, binary hash, and regression evidence together.
- The installed CLI and source checkout live in the Docker-managed Cargo volume and are generated operational state, not repository source artifacts.
- The networked bootstrap receives the repository as a read-only mount. It can write only to the Docker-managed Cargo volume and container temporary/cache paths; the normal dependency profile remains broader and must not be treated as Agent command authority.
- This is local Docker Desktop evidence. Native-Linux equivalence and independent container validation remain under ENV-003.
- ETAS-001 does not validate Host Service behavior. In particular, a Console-using exploratory entry made `etas check --phase1` report `RuntimeRequiredInPhase1` even though `etas run` could use the default Console implementation. The committed baseline avoids that unrelated authority surface; ETAS-002 and ETAS-006 must measure the intended check/runtime-profile contract before broader capability claims are made.
- The accepted offline rebuild claim is scoped to the canonical Ubuntu 26.04 LTS `linux/arm64` target and the selected `etas_cli` build. A TL review probe using `cargo metadata --locked --offline` requested an uncached Windows-only crate (`anstyle-wincon`); all required arm64 `cargo build --locked --offline` and Etas project gates still passed. ETAS-001 does not claim an all-target offline Cargo metadata closure.

## 7. Technical Lead Review

- Review date: 2026-09-03
- Result: Approved within the ETAS-001 scope; no blocking finding
- Reviewer: Technical Lead (TL), independent of the ENG-AGENT author

The TL independently confirmed:

- all five committed artifact hashes match the owner evidence;
- the canonical image identity is `sha256:fd69c8a6dcf422f2509e8eb14baa04639049f685a997679fbf7499b632a0ae75` and runs as Ubuntu 26.04 LTS `linux/arm64` with Rust/Cargo 1.93.1;
- the installed CLI reports `etas 0.1.0`, its binary hash is `f4afc8c082b4b89add63dee38c4448000feba15fef56040ff95b162576ff7eb7`, and the source checkout is clean apart from the intentionally generated `Cargo.lock` at Etas commit `3e4a0b0757d24ef9a9325ae8d7ce59d1720bffca`;
- the generated CLI Cargo lock hash and the resolved `etas-core`, `etas-frontend`, and `etas-interpreter` commits match the recorded identities;
- repeated project package update/lock/prepare leaves `etas.lock` unchanged;
- `etas check`, `etas check --all`, `etas check --phase1`, `etas run`, and `etas effects` pass in the default network-disabled container;
- a fresh, explicitly named disposable Cargo volume reproduced the bootstrap, lock hash, binary hash, and then the complete locked offline arm64 rebuild and project gates; the temporary volume was removed after review;
- ETAS-001 remains a deterministic manifest/CLI baseline only and makes no Host Service, model, authority, trace, checkpoint, or terminal capability claim.

The observed Console `RuntimeRequiredInPhase1` behavior remains correctly deferred to ETAS-002/ETAS-006. The target-specific Cargo metadata cache limitation above is not an Etas defect and does not block the accepted arm64 baseline.

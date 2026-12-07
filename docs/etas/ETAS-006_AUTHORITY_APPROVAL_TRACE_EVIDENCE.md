# ETAS-006 Authority, Approval, and Trace Evidence

- Work item: ETAS-006
- Status: TL accepted on 2026-09-08; independent QA-REL validation and PM closure pending
- Owner: Agent Engineer (ENG-AGENT)
- Evidence date: 2026-09-05
- Validation environment: canonical Ubuntu 26.04 `linux/arm64` network-disabled container
- Primary code/test commit: `7bb8781a7417eeccc50ea39324f5647ad00eaf7f`
- Merged-baseline alignment commit: `0b4b6976db855a560514640d18db4145c8a0d263`

## Scope and Runtime Identity

ETAS-006 validates runtime authority, policy, approval, current-grant enforcement, checkpoint revalidation, and trace redaction. It does not implement or exercise ETAS-0004's filesystem path race.

| Item | Locked value |
|---|---|
| Etas source/tree | `e8a38bc86ad9a5d9706da6f3c28735d29203e555` / `d6db6a20a35dd0130cfc9d4732da99e3469fc834` |
| etas-core source/tree | `64997eedc8436e9a9124b41e2e0de4723dafa056` / `7063d934e85499c9b74a90d4876ccdec0f31d097` |
| etas-interpreter | `a5252c9c60f96327b91cb6647ef4fc4ef8404799` |
| Cargo lock SHA-256 | `f2c001fcd3227fcedc9f6c32c83ee3c512d4fedf695f011b4f89dbfbb300d550` |
| Runtime profile fingerprint | `fnv1a64:33fb41b1dda70612` |

## Verification Results

The single canonical command `scripts/etas-006-verify.sh` passed 15 scripted cases plus 9 host-probe cases.

| Boundary | Verified result |
|---|---|
| Scoped authority | Exact and prefix grants allow only their action/resource; wrong action and resource deny |
| Missing authority | Unmatched local-static rule denies before the Console effect executes |
| Approval modes | Auto allows; deny rejects; non-TTY prompt denies without hanging; invalid mode is rejected |
| Stale approval | A historical `ApprovalGrant` record in approvals alone does not authorize; only a current grant does |
| Approval precision | Request ID and trace context are preserved; requested grant is limited to `Command.run` |
| Unknown policy/provider | Both fail closed with explicit denial/error behavior |
| Checkpoint resume | Approval is revalidated under current authority rather than replayed from stale state |
| Denied tool call | Interpreter stops the host tool call when policy approval is denied |
| Command trace | argv, environment, and stdin values are absent; keyed digest remains payload-sensitive |
| Approval trace | Approval reason and requested grants are omitted from trace metadata |
| Policy trace | Policy reference and subject attributes are omitted from trace metadata |
| CLI trace | Public structure remains usable; sensitive/secret field values are `null`; sentinel is absent |
| Trace schema validation | Public values remain; duplicate field names are rejected as `InvalidRequest` |

Selected upstream interpreter regressions also passed: six `policy_approval` tests, replayed-grant rejection, checkpoint-resume approval revalidation, and denied-approval host-call suppression. No new Etas software bug was found.

## Artifact Integrity and Size

| Artifact | SHA-256 |
|---|---|
| `scripts/etas-006-verify.sh` | `7aaea1b22871e455408c9980b0a29f6c15c1eb85e350e25cc4a992178d232b76` |
| `tests/fixtures/etas006/host_probe/Cargo.toml` | `6ba6c81360dcf7b1cdedf62cc3268a62f621e5f19527b9ad9a8de4c8451a18d7` |
| `tests/fixtures/etas006/host_probe/src/main.rs` | `096bd26e89a8e13267f34cb7d839eb09e975aae0293b59d77c2c2ae4f03fbef4` |
| `tests/fixtures/etas006/policy_project/etas.toml` | `4871467c5162ddcfebc399e6008f4c1ccc801461d85c45c0c0ac0304be1afc3c` |
| `tests/fixtures/etas006/policy_project/src/app/main.es` | `ad428e2fa568732da89e2a20d4ab3ac7f11a1143475ea4b773d6e0d81b97b4e9` |

The five artifacts contain 635 physical lines and 570 nonblank, non-comment SLOC. The fixture directory is 12,907 bytes. Core Product SLOC remains 5 because ETAS-006 adds validation infrastructure, not product source.

## Engineering Handoff

- [x] Granted, missing, rejected, and unknown authority paths are covered.
- [x] Stale approval records cannot substitute for current scoped grants.
- [x] Checkpoint resume revalidates approval under current authority.
- [x] Sensitive command, approval, and policy trace payloads are redacted.
- [x] All cases pass on the ETAS-009 merged runtime baseline.
- [x] ETAS-0004 remains outside this implementation task.
- [x] TL independently reviews the code and evidence. Accepted 2026-09-08; scope and rerun evidence below.
- [ ] QA-REL independently validates the authority and trace matrix after appointment.
- [ ] PM closes or requeues ETAS-006.

## Independent TL Review — 2026-09-08

Decision: accept the engineering result in `7bb8781` / `0b4b697` for QA-REL validation. No implementation correction or new Etas software bug was identified in the reviewed scope. This is technical acceptance of the validation spike, not QA sign-off, product authority approval, or PM closure.

### Independent execution and integrity

TL ran the following in the canonical network-disabled container, with an outer 300-second limit:

```bash
./scripts/container-shell.sh timeout 300 bash scripts/etas-006-verify.sh
```

- Exit `0`: all 15 scripted checks and 9 Host probes passed. The four interpreter filter invocations actually executed `6 + 1 + 1 + 1 = 9` tests, with zero failures and zero ignored tests; these invocations are included in the 15 scripted checks, not additional top-level cases.
- Profile fingerprint matched `fnv1a64:33fb41b1dda70612`; CLI trace was 4,154 bytes, with the sentinel absent and sensitive/secret values null. Denial paths returned `3`; invalid approval mode returned `2`.
- The script verified merged source/tree identities, clean tracked source/index state, interpreter revision, Cargo lock, and resolved interpreter dependency identity. TL separately verified CLI SHA-256 `ebd068ee370fbdb0f19c993300a9ba1d6ff28532a110dfb0a20e692850042182` against the accepted ETAS-009 binary.
- All five artifact hashes above matched; their contents match `0b4b697`. Shell syntax validation, `etas check --all /workspace`, and `etas check --phase1 /workspace` passed. Nomo lock SHA-256 remained `f127a6476f3e3295be20913c92c2d45d32a6d84625d33ac8d530b7cf5e78c33b`.
- Confirmed 635 physical lines / 570 nonblank, non-comment validation-artifact SLOC and 12,907 fixture bytes. This review changes documentation only: product, test, example, and engineering-script SLOC deltas are zero; Core Product SLOC remains 5.

### Accepted meaning and downstream constraints

1. `AuthorityContext::allows` consults current grants, not historical approval records. Interpreter approval validation rejects mismatched response/grant IDs and grants outside the request before the checked Host call. The replayed-ID case demonstrates rejection of a different originating request ID; it does not establish a global, durable replay registry.
2. The upstream later-boundary regression deliberately preserves grants within one invocation. The resume regression starts with fresh authority, requests approval again, omits the previous grant from the new policy request, links the new trace to its parent, and executes only `second`. ARCH-001 and ETAS-007 must retain this distinction: persisted approval history is audit data, not authority for a new operation.
3. The Host probe verifies grant matching as implemented. String prefixes are lexical (`starts_with`), not canonical filesystem containment. Local-static approval requests are scoped to the action (`Command.run`) but do not bind argv/resource arguments. Neither result approves these fixtures as Nomo's final per-operation authorization design; File Host containment and precise command authorization retain their separate gates.
4. Redaction acceptance covers the tested request metadata and CLI trace fields. It does not establish persistence guarantees for arbitrary application transcripts, tool results, errors, or checkpoint artifacts. Nomo must separately redact its session envelope before storage. Console stdout intentionally contains the test sentinel and is not a redacted trace artifact.
5. Non-TTY prompt denial is accepted here. Interactive TTY approval and cancellation remain ETAS-008 review scope. ETAS-0004's static call-chain bug remains separately tracked; no end-to-end reproducer is required or added by this review. Existing File/Command/Console software bug gates are unchanged.

QA-REL should independently rerun this matrix on the recorded identity after appointment, retain actual interpreter test counts, and apply these bounded conclusions when validating ETAS-007/008 and the durable-session/terminal gates. No QA or PM checkbox is authorized by this TL acceptance.

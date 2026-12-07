# ARCH-001-S1 — Independent TL Review and Architecture Revision

- Date: 2026-09-08
- Reviewer: Technical Lead (TL), not the fixture author
- Disposition: engineering evidence accepted as bounded feasibility; **full architecture admission refused**
- Decision: [ADR-0008](../decisions/ADR-0008-nomo-session-store-and-operation-boundaries.md) remains Proposed
- Engineering record: [ARCH-001-S1 evidence](ARCH-001_S1_STORAGE_OWNERSHIP_EVIDENCE.md)

## Independent Verification

TL read the complete Etas fixture, Python harness, manifest and launcher and independently executed `scripts/arch-001-storage-verify.sh` in the network-disabled Linux/arm64 container with a read-only project mount. Installed CLI SHA-256 `0dead4ce2fd435a2c711629a7197bc0da041ed7ad2ff241f2f4f9b3ef17fbaad` and integration lock SHA-256 `3e8bfec4e09a57b52bcf4bb29f9e8c394eb91e23eadf1eb8287de9a2ff8e60d1` match the handoff. Source check and **17 assertion groups pass**, and negative admission observations reproduce. Log: `/home/nomo/.cargo/nomo-tl-011-arch.RGAuhg/arch-001-storage.log`.

Fixture/launcher hashes match engineering. TL also read the SQLite transaction/decode implementation, public Memory/Command registrations, retained-root fields, command launch environment and checkpoint codec. No product code, fixture, dependency or runtime helper was changed by this review.

| Case | TL disposition | Accepted extent / remaining condition |
|---|---|---|
| S1-01 | Bounded pass | Nested value equality, absence and policy denial through source; not the complete product schema |
| S1-02 | Bounded pass | Intent visible before writer exit and after SIGKILL; no power-loss claim |
| S1-03 | Partial | Two readers, sequentially released CAS writers, one winner, typed stale conflict, generations 1/2/3 and negative version cases pass. Busy refusal reproduced at 0.001 s; no universal blocking bound, dynamic generation codec or out-of-band version mismatch detector |
| S1-04 | Partial | Four source barriers preserve pending/completed state and marker count. Reader has no dispatch branch, so this is not an application recovery engine. Unconsumed stdout is not a lost SQLite-to-Host response |
| S1-05 | Partial | Small corrupt/read-only/malformed/schema/generation cases refuse; full disk, encoded caps, pre-allocation bounds and terminal headroom unproven |
| S1-06 | Not proven | CAS does not exclude a live/paused owner across an external effect or prove stopped descendants |
| S1-07 | Not proven | Private in-process directory/same-file handles are not a durable source-visible root identity API |
| S1-08 | Admission failure reproduced | Same-UID allowlisted command opens fixture DB read-only and read/write despite 0700/0600 modes. Only a separate marker is written, not DB content. Production mount lifecycle, sidecar and override protections untested |
| S1-09 | Partial | Consumed/reserved fields round-trip; malformed current row refuses. Memory stores the public fake credential verbatim. Latest selection, unknown-state gating, settlement and redaction remain application work |
| S1-10 | Not proven | Synchronous command execution and Host Future-drop cleanup do not demonstrate source cancel/stop/drain/finalize/next-input ownership |

Readiness barriers, watchdogs and process-group cleanup belong to the harness. No active command is cancelled at the crash barriers; per-case descendant enumeration is absent. `synchronous=2` describes the Python inspection connection, not the Host connection. Engineering correctly preserves these limitations; neither test exit 0 nor 17 assertion groups means ten architecture gates passed.

## Concrete Revision and Required Contracts

Retain typed SQLite Memory as the **storage candidate**, the one-record envelope, intent/outcome protocol, cumulative reservations, no raw checkpoint restore, fresh approval and no automatic uncertain-effect replay. Do not switch to File Host storage: that retains the ownership, identity and command-visibility requirements.

Reject the shared-UID/shared-state-mount layout for product state. This is a demonstrated proposed-architecture admission failure, not a confirmed new Etas contract-violation software bug: inspected LocalCommandClient clears environment and checks commands but does not promise an independent filesystem/UID domain. The fixture is not a Nomo production storage boundary. No new upstream software bug or Liaison submission is approved.

Revise the architecture to separate the **trusted Etas controller/Memory Host from command execution**. The contracts below are requirements, not implemented API names:

| Contract | Minimum required semantics | Evidence before more runtime tests |
|---|---|---|
| Protected state | Command worker cannot reach SQLite/sidecars, inherited state descriptors, controller credentials or process-inspection interfaces; bounded result transport only | Actual adapter/config and mount/process policy. Different UID or environment clearing alone is insufficient |
| Lifetime owner | One dispatcher per root; owner and owned activity proved stopped before recovery; stale owner cannot continue effects | Acquire/dispatch/stop/release and Host-enforced fencing. Lease expiry, PID alone, CAS or user click cannot prove stopped work |
| Persistent root identity | Trusted opaque identity with format and filesystem/reuse assumptions; current identity checked before resumed effects | Source-visible round-trip/comparison or an approved extension; no path hash, writable marker or pathname reacquisition substitution |
| Bounded storage | Bound encoded data before allocation/decode, write size and blocking time; failure stops dispatch with reserved finalization resources | Host limit/error contract and source route. Post-`get` length checking cannot bound the current full-String read |
| Cancellable turn | Interrupt active model/command/input, stop/join owned activity, commit known/unknown outcome, reset input routing before next turn | Concrete source/runtime cancellation and finalization entry points; raw SIGINT exit/test kill cannot pass |

The worker is an isolation boundary for the existing serial operation model, not parallel product agents. No non-Etas supervisor, agent-mounted Docker socket, unrestricted Docker command or added privilege is authorized. Runtime helpers must not be hidden in test/script SLOC exclusions.

## Next Action and Authority

1. **TL delivery complete:** revise ADR-0008 with the contracts above. Accept this spike as evidence with unresolved conditions, not as a demand for an impossible blanket all-green rerun.
2. **PM/PO route decision required:** current source evidence does not establish protected execution, lifetime ownership, persistent identity and cancellable-turn integration. TL recommends a bounded upstream-maintained Host/CLI capability-extension design assessment while retaining Etas product logic. PM/PO must authorize/assign that additional work before implementation or external coordination. This is a capability design request, not an evidenced software-bug submission. A Nomo-owned non-Etas adapter instead requires a PO-approved ADR defining boundary, ownership, removal criteria and inclusive SLOC; reduced P0 scope also requires PO approval.
3. **ENG after that decision:** map the selected source/config/API route and reopen only corresponding S1 cases. Do not repeat the same 17 assertions as a substitute for missing contracts or start SESSION/UI product implementation.
4. **Later application evidence:** dynamic bounded generation-to-version conversion with overflow refusal, safe latest-compatible catalog selection, budget settlement, seeded-secret redaction, unknown-state gating and exact approval remain application responsibilities after architectural entry gates. No inference that these all require upstream changes is made.
5. **QA/ENV/PM:** independent validation and parent architecture acceptance remain open; PM owns summary synchronization and closure. This review grants neither M1 exit nor implementation entry.

## SLOC and Sign-off

Independent count matches engineering: product 5 / 6 raw; tests 2,505 / 2,816 raw; examples 572 / 670 raw; scripts 1,581 / 1,810 raw, using the documented provisional physical-line convention. Spike increment is 339 test and 6 script SLOC; review increment is zero. ADR allocation stays 8,900 + 1,100 = 10,000. Any selected runtime adapter must fit this budget and language policy.

- [x] TL independently reviews evidence and preserves case-level limits.
- [x] TL revises ADR-0008 and gives a concrete implementation-route decision handoff, without asserting an unevidenced upstream software bug.
- [ ] Route authority, contract evidence, independent QA/ENV and final ARCH-001 acceptance.

Technical review completion is distinct from successful architecture admission.

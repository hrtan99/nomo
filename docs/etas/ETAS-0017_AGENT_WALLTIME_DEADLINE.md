# ETAS-0017: Accepted Agent WallTime Does Not Tighten the Model Deadline

- Status: **Triaged**
- Type: CORE-HOST / INTERPRETER
- Severity: S2
- Technical owner: TL, with ENG-AGENT for any future Nomo integration
- Register owner: PM
- ETAS-LIAISON: LIAISON-0017 local preparation delivered/reviewed/PM-closed; public submission separately undecided
- Date found: 2026-10-28
- Affected work: NATIVE-TYPED-MODEL-001 policy audit and possible later Model integration
- Preferred upstream recipient: etas-core, coordinating etas-interpreter
- Upstream Issue:10 bounded official queries find no confirmed duplicate/fix; local draft prepared, no public submission or Issue URL

PO's [full-batch release](../agent/NEXT_BATCH_TYPED_WORK_TERMINAL_002.md#verified-full-batch-release--2026-10-28) authorizes LIAISON-0017 local draft and bounded duplicate/fix check. The notice succeeds and Laision verifies the exact human reply/acknowledges start. Accepted static technical review is complete; no repeated TL confirmation or new runtime reproduction. Fix matching also uses Engineer's newly observed core32855a23/interpreter1f9b32a0 graph, without claiming this old pinned finding persists or is fixed before new evidence. No completed draft/search, changed bug disposition or public submission is inferred.

## Summary and Impact

The reviewed Model path accepts a tighter Agent WallTime and intersects the exposed time limit, but keeps the original shared budget state. Model time checks and the adapter deadline still read the deadline initialized for that state. A tighter Agent bound can therefore remain unenforced when the earlier run/transport deadlines are looser.

This is a source-level software bug finding. It is not an observed timeout overrun, normal-binary reproduction, or explanation of the earlier Model reply-format failures. The two released source tasks remain unblocked; the typed pilot stays unwired.

## Evidence Mode and Environment

**Static call-chain bug; no end-to-end reproducer required.** TL records this disposition in the [static audit](../agent/evidence/source-batch-20261028-tl/agent-walltime-static-audit.json). No reproduction program, Model call, runtime profile execution or new test lifetime is assigned.

| Item | Retained basis |
|---|---|
| Core source | 02878852ba3d8f8e67fe45e0dbbf6a74b05ec92a |
| Interpreter source | 0e5cda5cf33f3be05d56763847a717a279deaf79 |
| Source evidence | [Pinned excerpts and source locations](../agent/evidence/source-batch-20261028-tl/pinned-source-evidence.json) |
| Nomo manifest/lock | [etas.toml](../../etas.toml), [etas.lock](../../etas.lock); normal adoption of the newly inspected graph is still pending |
| CLI/binary and Rust | No normal-binary reproduction or new version/build result is claimed by this record |
| Intended Nomo platform | Linux/arm64 Docker; this finding is from source inspection, not platform execution |

The two revisions identify the implementation actually inspected. Current Nomo manifests and an old selected binary cannot by themselves identify this newly reviewed source before normal adoption is verified. This record does not require per-edit revision collection.

## Expected and Actual Behavior

Expected: an accepted stricter Agent WallTime must constrain the effective Model-boundary deadline without widening the outer deadline or resetting shared usage. This is the implementation expectation supported by accepted limit application and the stricter-limit intersection; no independent specification clause is cited.

Actual in the inspected path: with_limits intersects limits.time but clones state. check_time and deadline delegate to that state, whose ledger deadline was initialized at start. The Model driver and adapter consume that old deadline; the HTTP transport clips its configured deadline against the supplied outer deadline, without restoring the missing tighter Agent bound.

This does not establish that all Agent paths or requests exceed their limits. Existing shorter run/transport deadlines may still end a request sooner.

## Static Call Chain and Evidence Coverage

| Step | Source location | Retained coverage |
|---|---|---|
| Accept WallTime and apply policy time | Interpreter eval/agent.rs:212–214,342–372; eval/limit.rs:151–153 | TL-cited locations; these sections are not included in the frozen excerpt collection |
| Apply annotated budget to Model request | Interpreter eval/agent/inference.rs:191–197,224–235 | Retained excerpts |
| Intersect limits but share state | Core context/budget/execution.rs:103–107,449–454 | Retained source/excerpts support the core finding |
| Read the original ledger deadline | Same file:155–160,485–493,558–592 | Retained excerpts; initialization is at start |
| Check Model request time | Interpreter driver/dispatch/model.rs:36–39 | Retained excerpt |
| Forward request and select adapter deadline | CLI command/interpreter/host.rs:415–429; Core model/openai.rs:159–173 | TL-cited locations, not complete frozen excerpts; the retained CLI733–760 section is not this forwarding evidence |
| Apply transport deadline | Core transport/http.rs:92,264–269 | Retained excerpts |

Keep the [static audit](../agent/evidence/source-batch-20261028-tl/agent-walltime-static-audit.json) and [policy/accounting audit](../agent/evidence/source-batch-20261028-tl/native-policy-audit.json) together. The coverage distinction above is intentional; PM does not claim every cited section was independently frozen or executed.

## Local Control and Current Scope

Keep the native typed pilot unwired. Do not treat Agent-local WallTime as a verified tighter Model deadline or use it to stand in for typed-repair/call accounting. Any future reliance on a run-wide deadline or transport timeout needs its own concrete review within the future runtime scope.

No Nomo workaround code, new configuration, resource increase or reproduction task is introduced. This planned control is not an implemented mitigation, so status stays Triaged rather than Mitigated. Source coding and non-admitting checks continue under their existing release.

## Upstream and Closure

Duplicate search, public preparation and submission have not been performed. No upstream Issue/fix link, normal adoption success or runtime verification is claimed. Local registration does not authorize a Liaison notice or publication.

A future correction must make Model checks and transport respect the intersected deadline while retaining shared usage and the outer bound. Closure requires focused source review, any separately authorized regression, verified normal adoption and the applicable project acceptance process. No end-to-end reproducer is required as a new gate.

- Nomo regression: not run or assigned by this registration
- Before-fix runtime result: not performed
- Fix/after-fix result: unknown
- QA/formal closure: pending; no fix or acceptance-as-limitation decision



## Local Feedback Preparation Closure — 2026-10-28

[Reviewed LIAISON-0017 handoff](../agent/LIAISON_0017_AGENT_WALLTIME_DRAFT.md#pm-local-preparation-closure--2026-10-28) is PM-closed. Ten bounded official queries return only related core11, not a confirmed duplicate/fix. Comparison/overlapping reads reuse observed core32855a23/interpreter1f9b32a0 and find the relevant mechanism unchanged; this is not complete new CLI/adapter-chain or runtime timeout verification. Original frozen/cited-only limits remain.

S2/Triaged and register totals are unchanged; no mitigation, fix, public submission or new reproduction is claimed. PUB-0017 retains only a separate exact-title/body decision. Completed local preparation is removed from the queue; A/B implementation proceeds independently. Earlier preparation/start wording is retained provenance, not an outstanding task.

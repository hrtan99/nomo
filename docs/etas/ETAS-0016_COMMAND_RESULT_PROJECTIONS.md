# ETAS-0016: CommandResult Has No Confirmed Source-Level Projections

- Registration: PM-registered in the [defect register](DEFECT_REGISTER.md#records).
- Status: Fix Available — unmodified normal008 adoption and original positive source/effects qualification accepted; actual runtime field projection and the concrete verification-command consumer remain pending.
- Type / severity: LANG-GAP / CORE-HOST / INTERPRETER; S1 for the unreleased P0 verification-command result consumer, following TL's independent disposition.
- Technical owner: ENG / TL for official adoption and original verification; Liaison tracks the core report and coordinated CLI/core/frontend/interpreter correction. PM coordinates the concrete command-consumer slice.
- Date / work item: 2026-10-27 / HARNESS-WORK-001A source-only CommandResult check; future TOOL-003 verification caller.
- ETAS-LIAISON: [etas-core #27](https://github.com/etas-project/etas-core/issues/27) is CLOSED/completed at2026-10-28T19:13:45Z (2026-10-29 03:13:45 HKT), from PM's actual fresh remote read at19:29UTC. The original delivery/readback and connector-specific App403 remain historical. S1 classification is unchanged; remote completion supports Fix Available, without local extraction success or Verified status.

## Official008 Adoption and Source Qualification — 2026-10-29

TL's [independent common build/source-qualification review](../agent/evidence/toolchain-latest-008/tl-common-build-review.json), SHA-256 `536dfcdd431650c34a87873e30614c05deced1eff795daa8fe88fa92a86710c4`, accepts the actual unmodified008 release/all-features build, installed binary `659056d0c5ea805cd82f72215bbc2da4660735881414602ffa9b629f72b886bf`, all21 selected package origins and the102-source accepted baseline. The selected four official refs match the frozen graph below. PM reports common3 delivered in commit `852350f` and propagated to primary and the command-feature branch; feature implementation and runtime acceptance remain separate.

The same review accepts [the original positive source controls](../agent/evidence/toolchain-latest-008/original0016-positive-static/command-result008-static-fq0vrsag/results.json), SHA-256 `e3619be7e578a757b120384879ae6d73d4b1138b3a10bed7508030bc2d0733d1`. All four retained inputs (two manifests/two source files) were copied byte-for-byte. Both identity/fields checks and the four identity/exit_value/stdout_value/stderr_value effects commands exit0 with empty stderr; every effects report is action-free, Deterministic/local. The original fields now check with `exit_code: i32` and `stdout/stderr: bytes`. The historical negative observer was neither edited nor invoked; its earlier normal002 refusal remains preserved.

**Actual runtime field projection is NOT_EXECUTED.** These six controls perform no Command, Model or HTTP action; they do not establish returned exit values or arbitrary stdout/stderr byte preservation. The empty original main was not run and would not prove extraction. Engineer is implementing the released concrete command consumer; local Verified requires its actual affected runtime evidence and independent acceptance. This is scoped adoption/source progress, with no lifecycle promotion or additional Liaison query/run/comment.

## Official Fix Available — 2026-10-29

PM's event-driven actual remote read confirms core#27 CLOSED/completed and the coordinated CommandResult correction merged across all four official repositories. PM observed the next graph once and recorded the exact refs in the [normal008 official freeze](../agent/evidence/toolchain-latest-008/pm-frozen-official-graph.json); Liaison reused that record and handoff without another remote query or head sweep.

| Official correction | Frozen official revision |
|---|---|
| [CLI PR #29](https://github.com/etas-project/etas/pull/29) | `ca6620a62f760f3b705d951508269753f51e9e97` |
| [Core PR #28](https://github.com/etas-project/etas-core/pull/28) | `4be610b2d8b93e81e91103fc42be03acf6c911a6` |
| [Frontend PR #19](https://github.com/etas-project/etas-frontend/pull/19) | `44f40854a20372598a7d616ba46821d30a8738c2` |
| [Interpreter PR #42](https://github.com/etas-project/etas-interpreter/pull/42) | `65f1161675a2b498502faf6ce69dcd956a032303` |

At this availability checkpoint, normal008 adoption, original field regression and the concrete command consumer were still pending. The later adoption/source qualification above supersedes build/selection and static-check waits only; runtime projection and command-result acceptance remain pending. This availability update supplies no runtime result or upstream test count. Original normal002 identity/refusal observations below remain unchanged; completed normal007 E17 acceptance is not replayed or reassigned.

ETAS-0020 remains Verified from its independent original007 acceptance;0021/0022 remain Submitted from their actual reports. ETAS-0018 typed-wire acceptance and B's consumed/held reservations/Qwen0 remain separate. No new query, reproduction, public comment, compiler/Command invocation, workaround, authentication change or quota reset accompanies this register update.

- [x] Track actual upstream completion and the PM-frozen official correction refs.
- [x] Update ETAS-0016 to S1 / Fix Available while preserving original evidence and delivery history.
- [x] Verify actual unmodified008 adoption and original positive source/effects controls, with their runtime limits retained.
- [ ] Verify actual runtime result-field projection and exact exit/output values with independent acceptance.
- [ ] Accept the separately released concrete verification-command consumer and complete formal closure.

## Actual Delivery and Source Freshness — 2026-10-29

The originally PO-approved **Expose typed CommandResult exit status and output bytes** report is published as [core #27](https://github.com/etas-project/etas-core/issues/27), created `2026-10-28T17:53:11Z` / 2026-10-29 01:53:11 HKT. [Actual readback](../agent/evidence/liaison-0016-current-publication/publication-readback-issue27.json) matches the unchanged [approved body](../agent/evidence/liaison-0016-current-publication/pm-approved-body.md), title, OPEN state and author `hrtan99`.

Three current targeted queries found no exact title, only the distinct core #5 construction report for CommandResult Issues, and no CommandResult PR. Exact official006 API/projection source still supplies no public result getter or inspected field/HostValue/cast route; [the publication receipt](../agent/PUB_0016_COMMAND_RESULT.md#verified-existing-account-publication--2026-10-29) records the pins/limits. This was read-only source freshness. **No official006 compiler or Command execution was performed**; the original four check/effects results remain normal002 observations.

One existing-account gh creation succeeded without retry or authentication change. The earlier one GitHub App403 remains connector-specific history; delivery no longer waits for its permission restoration. No attachments, additional public comments, new reproduction, local compiler patch or application workaround occurred.

At that delivery checkpoint, local status changed Triaged → Submitted only from the actual URL/readback. The later official-fix inventory above supersedes its reporting state; result extraction, focused official checker/runtime verification and a separately released verification-command consumer remain pending. No mitigation, Verified or Closed claim follows from publication or remote closure. Prior dated publication-wait notes below retain their checkpoint history.

## Impact and Attribution

On the retained affected graph, an ETAS controller can receive `std.host.command.CommandResult`, but no supported source path for extracting its exit status and exact stdout/stderr bytes was confirmed. The new official correction now requires local verification; the bounded verification-command consumer and full P0 command-result acceptance remain unaccepted. Independently released read/edit work and other unaffected coding continue.

The affected pinned public command module registers CommandResult as an opaque Support type and exposes construction/run without result getters. Rejecting ordinary fields is consistent with that old contract. This finding concerns the public standard API/runtime projection and was **not independently attributed as a frontend type-checker software bug**; the coordinated official frontend change does not rewrite that original attribution. The application requirement is typed exit/output access after an already authorized result. Liaison performs no Command execution.

## Existing Source-Only Observation

TL independently ran one ordinary serial container at 16:08 Hong Kong on 2026-10-27: four compiler commands across two retained one-file projects, zero Command dispatches. [Exact results](../agent/evidence/harness-work-001a/20261027/command-result-source/results.json) and the [TL disposition](../agent/HARNESS_WORK_001A_READ_EDIT.md#tl-commandresult-source-only-finding--2026-10-27) retain argv, inputs, raw streams and limits.

The [identity control](../agent/evidence/harness-work-001a/20261027/command-result-source/identity/src/app/main.es) imports CommandResult and returns it unchanged. Both `check --all` and `effects --flow identity` exit0; escaping/requested/default sets are empty and support is local/Deterministic.

The [field project](../agent/evidence/harness-work-001a/20261027/command-result-source/fields/src/app/main.es) only receives the same type:

```etas
import std.host.command.CommandResult;

public flow exit_value(result: CommandResult) -> i32 { return result.exit_code; }
public flow stdout_value(result: CommandResult) -> bytes { return result.stdout; }
public flow stderr_value(result: CommandResult) -> bytes { return result.stderr; }
```

Both its check and effects commands exit1 with all three `type::UnknownField` diagnostics. Effects prints an empty-action report before the errors; that stdout is **not** a passing check/effects result. The outer observation package passes because it verifies this control/refusal distinction, not because field access succeeds. No Command is constructed or executed by either project.

Retained compiler: normal `/home/nomo/.cargo/bin/etas`, release/all-features0.1.0, SHA `b07ca3d79e7efd3ead3e6e162e3bfcfad97e7f9827da441aff79808d98e9a81f`, adopted002 graph: CLI767ea6ab, core56c50906, frontendf908b216, interpreter29db25d5. Resources:4GiB/4CPU/256PID, swap0, peak223,649,792bytes and zero limit/OOM events. Four recorded input hashes and all eight stdout/stderr streams were read-only matched to the result record during PM registration; no new invocation or per-edit tracking scheme is introduced.

## Source Basis and Workaround Status

Frozen sources support TL's attribution:

- [Public command registration](../agent/evidence/toolchain-latest-002/20261024/network-observed/upstream/core/crates/etas_std/src/modules/host/command.rs): opaque CommandResult and construction/env/cwd/stdin/run, without registered result getters.
- [Field solver](../agent/evidence/toolchain-latest-002/20261024/network-observed/upstream/frontend/crates/etas_types/src/solver/field.rs): field access on the non-record type is refused.
- [Interpreter field access](../agent/evidence/toolchain-latest-002/20261024/network-observed/upstream/interpreter/crates/etas_interpreter/src/eval/field_access.rs): no CommandResult branch.
- [Message cast](../agent/evidence/toolchain-latest-002/20261024/network-observed/upstream/interpreter/crates/etas_interpreter/src/eval/method/message.rs) first projects its payload; [HostValue projection](../agent/evidence/toolchain-latest-002/20261024/network-observed/upstream/interpreter/crates/etas_interpreter/src/eval/host_value/projection.rs) lacks CommandResult encoding. Static review therefore supplies no cast workaround; merely typechecking a cast would not prove executable extraction.

Rust tests/formatting of internal result fields are not ETAS source-access evidence. The original observation established no extraction workaround or runtime result-access success; the later official008 candidate still awaits its own actual local acceptance.

## Requested Correction and Closure

Provide documented typed accessors such as `exit_code(CommandResult) -> i32` and `stdout/stderr(CommandResult) -> bytes`, or supported source fields with matching checker/interpreter projection. Preserve exact arbitrary output bytes; text decoding belongs to the caller. Upstream may identify an existing supported path instead.

The affected verification caller remains pending until the official supported source path has focused checker/runtime coverage and is adopted/verified under the PM-released command slice. Engineer/TL own that concrete008 work. No automatic workaround, local compiler patch, new reproduction campaign or Liaison Command execution is assigned. [Local Liaison preparation](../agent/LIAISON_0016_COMMAND_RESULT_DRAFT.md) and PUB-0016 delivery are PM-closed. The actual official correction above supports Fix Available; local Verified and formal closure require the later actual acceptance evidence.

## Liaison Local Delivery — 2026-10-27

Read-only verification matched all four retained input identities and eight raw streams with the observation record. Identity check/effects exit 0, field check/effects exit 1 with all three UnknownField diagnostics, and zero Command dispatches remain the actual outcomes. Failed effects stdout and the overall observer pass are explicitly distinguished from successful extraction. No new compiler/runtime check or per-edit tracking was introduced.

The [handoff](../agent/LIAISON_0016_COMMAND_RESULT_DRAFT.md) records fourteen connected-GitHub queries and related-report inspection. Core #5 concerns Command construction, core #3 bounded Host capture, interpreter #1 Console occurrence replay, and interpreter #6/#10/#13 / PR #16 generic value/projection work. None of the inspected material establishes typed CommandResult access, a duplicate or a confirmed repair. Preferred recipient remains one core API Issue with interpreter coordination. Owner preparation is complete for PM review; exact public posting remains a separate PO decision. S1 / Triaged and the limited command-consumer impact are unchanged.

## Authorized Publication Attempt — 2026-10-27

PO subsequently approved the exact title/body/recipient and notice; this supersedes the earlier publication-decision wait for this one report. [PUB-0016](../agent/PUB_0016_COMMAND_RESULT.md#actual-publication-attempt--2026-10-27) records three bounded pre-post queries and exactly one structured connected-GitHub `create_issue` attempt. The tool explicitly returned HTTP 403 / FORBIDDEN, `Resource not accessible by integration`, without an Issue URL/number. No retry, other account/channel, permission expansion or public comment followed. The blocker is the integration's repository write access, not an unchanged technical-review or PO-approval requirement. Local status stays S1 / Triaged and counts remain unchanged; filing, source extraction, workaround and fix are not claimed.

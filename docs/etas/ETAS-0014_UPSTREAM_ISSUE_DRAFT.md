# ETAS-0014 — Compiler Check Stack Overflow on Generated Concatenation

- Status: Mitigated locally; upstream unresolved. This is a local Issue draft, not a submitted Issue or an Upstream Ready disposition.
- Type: FRONTEND, preferred routing inferred; the native Rust frame and final owning component are not localized.
- Severity: S2, as recorded by TL.
- Technical owners: ENG-AGENT / TL; ETAS-LIAISON prepares local feedback only.
- Found: 2026-10-26, HARNESS-SESSION-001B pure verification.
- Preferred recipient: a single Issue in `etas-project/etas-frontend`, if PO later authorizes publication. Frontend routing remains inferred; the actual native owning component is unconfirmed. Bounded connected-GitHub search completed on 2026-10-26; no confirmed duplicate identified.
- Upstream Issue: not submitted; public submission requires a separate explicit PO decision.
- Source disposition: [TL compiler-failure review](../agent/HARNESS_SESSION_001B_CONTINUATION.md#tl-actual-pure-check-compiler-failure--scoped-disposition--2026-10-26) and [final independent acceptance](../agent/HARNESS_SESSION_001B_CONTINUATION.md#tl-final-harness-session-001b-acceptance--2026-10-26). These provide the existing technical disposition; unchanged draft preparation does not need another TL approval.

## Proposed Issue Title

`etas check` aborts with stack overflow on a generated fixture containing deep string concatenation

## Summary and Impact

An actual normal `etas check --all` of a retained generated pure-test project aborts with a stack overflow before any assertion executes. The first generated source is 68,811 bytes. Nomo can complete the same 160 logical checks using equivalent balanced literal construction, so current product delivery is unblocked; the compiler software bug remains unresolved upstream.

## Expected and Actual Results

Expected: the compiler checks the project successfully or reports an ordinary bounded diagnostic for an unsupported input. It should not abort the native compiler process.

Observed: the first check exits **-6**, is not a timeout and has empty stdout. Its stderr is:

```text
thread 'main' (40) has overflowed its stack
fatal runtime error: stack overflow, aborting
```

All 160 assertions remain unobserved in that failed package. No effects or `observe` execution follows the failed check. This is a compiler-check abort, not a failed product assertion or a container memory-limit kill.

## Existing Observation and Environment

The already retained command is:

```sh
/home/nomo/.cargo/bin/etas check --all \
  /feature/pure-validated/data/harness-successor-contract-obl0ntft/batches/000/project
```

This command describes the existing owned fixture under its original container mount. It is not a new standalone minimized reproduction or a request to rerun the failed batch.

| Item | Observed value |
|---|---|
| Platform | Linux/arm64, existing Nomo development container |
| CLI version | `etas 0.1.0` |
| Actual selected executable | Normal adopted002 `/home/nomo/.cargo/bin/etas`, SHA-256 `b07ca3d79e7efd3ead3e6e162e3bfcfad97e7f9827da441aff79808d98e9a81f` |
| Dependency identity | Existing project manifest/lock and [accepted normal graph record](../agent/SOURCE_LAYOUT_001_DOMAIN_MODULES.md#toolchain-latest-002--small-fresh-follow-up-first); CLI version alone does not distinguish this adopted graph |
| Relevant frontend source | `f908b216`, the frontend selected by that recorded graph; included because source-level trigger attribution concerns parser/HIR lowering |
| Resources | 4 GiB memory, four CPUs, 256 PIDs |
| Recorded container peak | 69,513,216 bytes; zero memory-limit, OOM and OOM-kill events |
| Generated first source | `batches/000/project/src/app/contract_probe.es`, 68,811 bytes |
| Native backtrace | Not captured; no particular Rust frame is claimed |

The frozen normal graph is core `56c50906e31acc7b4ee2e0ac858582684c013256`, frontend `f908b216a6ef37f445ccda800bb7041e76323db6`, interpreter `29db25d5e0992ffcefe30757a291cc44142c2d4f`, CLI `767ea6ab8b19fed412a6057922fc1d81fa4077c1`. Retained failed and successful packages bind the same executable identity and frozen graph inputs. This preparation does not perform a new latest-main check or claim behavior on an untested graph.

The retained fixture's manifest SHA-256 is `bc69b2f354a3b5231cf56613e7d8330bb83867ffa22510d31842850688977430`: source root `src`, module `app.contract_probe`, flow `observe`, Console-only local-static profile and approval deny. Its copied project includes ten Nomo product modules. The root lock is provenance-only in this generated package. These are the actual original inputs; they are not a self-contained public minimal reproduction and are not approved attachments.

## Evidence Already Retained

- [Failed batch results](../agent/evidence/harness-session-001b/20261026/pure-validated/data/harness-successor-contract-obl0ntft/results.json): command, exit, original input identities and empty observed-check list.
- [Native check stderr](../agent/evidence/harness-session-001b/20261026/pure-validated/data/harness-successor-contract-obl0ntft/batches/000/check.stderr.bin) and [generated first source](../agent/evidence/harness-session-001b/20261026/pure-validated/data/harness-successor-contract-obl0ntft/batches/000/project/src/app/contract_probe.es).
- [Original controller/resource result](../agent/evidence/harness-session-001b/20261026/pure-validated/actual-controller.json): failed check and actual no-OOM resource observations.
- [Balanced-construction qualification](../agent/evidence/harness-session-001b/20261026/construction-balanced/qualification-result.json), [pure audit](../agent/evidence/harness-session-001b/20261026/pure-audit/qualification-result.json), and [balanced actual results](../agent/evidence/harness-session-001b/20261026/pure-balanced/data/harness-successor-contract-xec639jh/results.json).
- [Final delivery index](../agent/evidence/harness-session-001b/20261026/final-delivery.json) binds the retained packages. Original failure evidence remains immutable.

No new end-to-end reproduction campaign is required for this local feedback assignment. The retained actual check already witnesses the compiler abort. If public feedback needs a smaller source excerpt, state that limitation and use the existing reviewed construction evidence; do not invent a separately executed minimal result.

## Trigger Inference and Ownership

Read-only source analysis finds the inherited literal emitter building long left-associated `+ slash() +` chains. Representative frozen raw-golden expressions contain 276 or 372 additions. The parser constructs left-nested Binary nodes and HIR lowering recursively visits them; its inspected balancing applies to boolean chains. This supports frontend routing as a **source-level inference**. It is not proof of the native crash frame or a final root-cause attribution.

The strongest controlled comparison changes only local test-literal construction to balanced concatenation, reducing the maximum expression depth **across the full generated set** from 388 to 9. The failed first batch's own maximum depth is 372; 388 is not its measured depth or a demonstrated universal crash threshold. All 160 case dictionaries, labels, verdicts and independent raw-wire goldens match, including all 13,968 logical literal arguments. The balanced run completes all 160 checks once in ten batches/30 commands, with 36 accepted and 124 rejected cases. Product predicates, compiler source, the old 001A helper and resource limits remain unchanged.

## Local Workaround and Removal

Use the feature-local balanced literal emitter for the affected generated tests. This changes test construction, not product semantics or the compiler. It mitigates the observed trigger; it does not fix, verify or close ETAS-0014 upstream.

Keep the workaround until an upstream correction is adopted and the retained original construction is verified without native abort under the ordinary resource limits. Any such verification is a future scoped task, not part of this local draft. Preserve the current balanced 160-case pass and original failed package as separate observations.

## Local Preparation Outcome — 2026-10-26

[LIAISON-0014](../agent/LIAISON_0014_COMPILER_STACK_DRAFT.md) records the completed retained-evidence audit, exact connected-GitHub searches and proposed routing. The audit verified 406 input-hash bindings, 62 raw-stream bindings and 228 existing pure-audit artifact bindings with zero mismatches; these are overlapping bindings, not distinct-file counts. Only the local literal-emitter runner differs between the two frozen input sets. Original failures remain unchanged. No compiler, fixture, container or product test was executed for this preparation.

No confirmed duplicate or fix was identified within the bounded search. [Frontend #6](https://github.com/etas-project/etas-frontend/pull/6) and [#7](https://github.com/etas-project/etas-frontend/pull/7) concern semantic graph retention and HIR revision ownership; [CLI #6](https://github.com/etas-project/etas/pull/6) concerns one-shot retention and deep runtime checkpoint files. Their descriptions do not establish this native check-time stack-overflow report as a duplicate. [Frontend #2](https://github.com/etas-project/etas-frontend/issues/2) concerns iterable/API typing and map-key parsing; [#3](https://github.com/etas-project/etas-frontend/issues/3) concerns dependency spec bindings. Their inspected bodies/replies do not establish the same failure. These links provide related context, not a confirmed common cause or fix.

Remaining limits: one retained original actual crash, no native backtrace, no isolated failing Rust frame, no independently executed portable public reproducer, no tested failure-depth boundary and no candidate-fix verification. Preferred frontend ownership and long-concatenation attribution remain source-level inferences. No material change to the accepted TL disposition was found.

The text below is a concrete local publication proposal. Public submission still requires a separate explicit PO decision; no new technical reapproval is requested for unchanged preparation. Internal evidence links, absolute paths and full Nomo sources above are local only and are excluded from the proposed public body. Any later need for additional executed diagnostics or a distributable fixture must have its own scope; no such campaign is a prerequisite for completing this preparation.

## Proposed Outgoing Body — Local Only, Not Submitted

### Summary

An actual `etas check --all` of a generated pure-verification project aborts with a native stack overflow before any assertion executes. The first generated source file is 68,811 bytes. This compiler software bug is locally mitigated by balancing string-literal concatenation; the compiler itself is unchanged.

### Observed environment and failure

Observed on Linux/arm64 in Docker, using `etas 0.1.0` with this exact source graph:

| Component | Revision |
| --- | --- |
| core | `56c50906e31acc7b4ee2e0ac858582684c013256` |
| frontend | `f908b216a6ef37f445ccda800bb7041e76323db6` |
| interpreter | `29db25d5e0992ffcefe30757a291cc44142c2d4f` |
| CLI | `767ea6ab8b19fed412a6057922fc1d81fa4077c1` |

The selected CLI SHA-256 is `b07ca3d79e7efd3ead3e6e162e3bfcfad97e7f9827da441aff79808d98e9a81f`. The container limits were 4 GiB, four CPUs and 256 PIDs. Peak cgroup memory was 69,513,216 bytes; memory-limit, OOM and OOM-kill counters were all zero.

The retained command is `etas check --all <generated-project>` (project path redacted here). Its subprocess return code is `-6`, not a timeout, with empty stdout and:

```text
thread 'main' (40) has overflowed its stack
fatal runtime error: stack overflow, aborting
```

Here `-6` is the captured subprocess result, not a shell exit-code claim. The first batch fails before observation; all 160 planned assertions remain unobserved, and no effects-report or observation command follows it. Expected behavior is successful checking or an ordinary diagnostic for unsupported input, without a native abort.

### Controlled construction comparison

The original literal emitter creates long left-associated string `+` chains around escaped components. A source-level reading suggests nested Binary construction and recursive HIR lowering may be relevant; no native crash frame has been captured, so frontend ownership and that trigger attribution remain inferences.

Changing only the local test-literal emitter to balanced parenthesized concatenation preserves all 160 logical cases, labels, verdicts, independent raw-wire goldens and 13,968 logical literal arguments. Across the full set, maximum expression depth changes from 388 to 9. The failed first batch's maximum is 372; this is not a measured universal failure threshold.

With the same compiler and resource limits, the balanced package completes all 160 checks in ten batches/30 commands: 36 accepted cases and 124 expected rejections. This avoids the observed trigger; it does not establish an upstream fix.

### Evidence limits and requested investigation

The original failure and balanced execution are retained, but no self-contained public reproducer or native backtrace is attached. The generated project also imports application modules; no independently executed minimal example is claimed. This report concerns the exact graph above, not arbitrary newer revisions.

Please investigate check-time handling of deeply nested string-concatenation expressions, including recursive construction/lowering or an ordinary diagnostic when input exceeds supported bounds. The actual native failure location is still unlocalized. Related semantic-memory and checkpoint changes do not currently establish a duplicate or a fix for this observation.

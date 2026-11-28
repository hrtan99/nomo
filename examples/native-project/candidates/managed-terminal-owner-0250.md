# Managed-terminal owner: full consumer observation on official 0.25.0

This is an unselected implementation snapshot, not a working PTY delivery.
The official `managed_pty` example and all 112 baseline Nomo files passed on the
same SDK before this implementation. The patch adds the actual application-owned
TerminalControl/TerminalRepository contracts, resident owner, sole cursor collector,
merged-byte archive and user/model routes. It contains no credentials or user data.

Apply `managed-terminal-owner-0250.patch` to Nomo commit `46821a5`, then run the
ordinary cache-off whole-package check using the configured official SDK:

```sh
/home/nomo/.cargo/etas-0250-release/install/bin/etas --no-config --cache off check --format json .
```

`managed-terminal-owner-0250.json` retains the exact graph reference, source
hashes, patch hash and actual diagnostics. The full consumer fails in 40.433s:
`effect::IncompleteEffectFacts`, captured callable has no checked free-parameter
binding for `Native(SymbolId(13966))`, at the ordinary `std.task.run` callback.
A derived InvalidTryCapture and the unhandled TerminalOperations row follow.
No native PTY or model operation ran for this consumer.

Earlier implementation mistakes (an incorrect CLI local name, non-public
Scheduler.cancel and omitted public effect acknowledgement) were corrected before
this captured-binding snapshot. A callback-array/try_join form independently
reported a missing checked latent summary for `list`; the current patch uses
public task.run with an outer source-Error result boundary. No shared cause with
previous reports or a verified isolated minimum is asserted.

The application result is raised through the Run-owned scope so its public
cancellation barrier can cancel/drain pending collectors before returning the
Nomo status. Live handles remain transient; there is no Python process backend,
serialized PtyHandle, invented reconnect/EOF operation, compiler patch or policy
bypass. The implementation is still being completed; runtime, approval and
lifecycle acceptance remain open.

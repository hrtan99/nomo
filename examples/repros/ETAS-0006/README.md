# ETAS-0006 Reproduction: Command Cancellation Ownership

## ETAS-010 Merged-Baseline Regression

Run `bash examples/repros/ETAS-0006/reproduce.sh --verify-fixed` from the Nomo checkout inside its canonical Linux container after the current CLI bootstrap. This mode uses the maintained Nomo regression against core `5406b4b`, interpreter `673383b`, and CLI `eb3d22b`; it does not submit an upstream Issue. The default reproduction mode and the original evidence below are historical and must not be cited as fix acceptance on the merged runtime. See [ETAS-010 engineering evidence](../../../docs/etas/ETAS-010_MERGED_HOST_FIX_MIGRATION.md) for the resolved lock, results, and remaining review gates.

This standalone Host-layer probe aborts a task while `LocalCommandClient::execute` awaits a direct child. The caller is cancelled, but the process remains live; the harness then terminates it so the reproduction itself leaves no orphan.

Run in the canonical container:

```bash
./scripts/container-shell.sh /workspace/examples/repros/ETAS-0006/reproduce.sh
```

See the [defect record](../../../docs/etas/ETAS-0006_COMMAND_CANCELLATION_PROCESS_OWNERSHIP.md) and [upstream Issue draft](UPSTREAM_ISSUE.md).

# ETAS-0007 Reproduction: Command Source and CLI Reachability

## ETAS-010 Merged-Baseline Regression

Run `bash examples/repros/ETAS-0007/reproduce.sh --verify-fixed` from the Nomo checkout inside its canonical Linux container after the current CLI bootstrap. This mode uses the maintained Nomo regression against core `5406b4b`, interpreter `673383b`, and CLI `eb3d22b`; it does not submit an upstream Issue. The default reproduction mode and the original evidence below are historical and must not be cited as fix acceptance on the merged runtime. See [ETAS-010 engineering evidence](../../../docs/etas/ETAS-010_MERGED_HOST_FIX_MIGRATION.md) for the resolved lock, results, and remaining review gates.

This standalone reproduction separates two ways a checked Etas program could obtain the standard `Command` support value. Record construction fails its type check, while selecting a valid `Command`-typed wrapper as the CLI entry fails the CLI's fixed entry-signature check.

Run in the canonical container:

```bash
./scripts/container-shell.sh /workspace/examples/repros/ETAS-0007/reproduce.sh
```

See the [defect record](../../../docs/etas/ETAS-0007_COMMAND_REACHABILITY.md) and [upstream Issue draft](UPSTREAM_ISSUE.md).

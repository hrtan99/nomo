# ETAS-0005 Reproduction: Command Resource Bounds

## ETAS-010 Merged-Baseline Regression

Run `bash examples/repros/ETAS-0005/reproduce.sh --verify-fixed` from the Nomo checkout inside its canonical Linux container after the current CLI bootstrap. This mode uses the maintained Nomo regression against core `5406b4b`, interpreter `673383b`, and CLI `eb3d22b`; it does not submit an upstream Issue. The default reproduction mode and the original evidence below are historical and must not be cited as fix acceptance on the merged runtime. See [ETAS-010 engineering evidence](../../../docs/etas/ETAS-010_MERGED_HOST_FIX_MIGRATION.md) for the resolved lock, results, and remaining review gates.

This standalone Host-layer probe shows both sides of the command resource-bounds contract: a 50 ms run-owned execution budget does not stop a 300 ms process, and 1 MiB on each output stream is fully buffered because neither the request nor the implementation exposes an output bound.

Run in the canonical container:

```bash
./scripts/container-shell.sh /workspace/examples/repros/ETAS-0005/reproduce.sh
```

See the [defect record](../../../docs/etas/ETAS-0005_COMMAND_RESOURCE_BOUNDS.md) and [upstream Issue draft](UPSTREAM_ISSUE.md).

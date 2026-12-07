# Task dependency-record capture on official Etas 0.30.0

Tracked upstream: [etas-frontend #113](https://github.com/etas-project/etas-frontend/issues/113).

This standalone synthetic package reproduces a compiler `IncompleteEffectFacts` diagnostic at the generic task-service boundary. It performs no model request, command, filesystem operation or access to Nomo data. Runtime execution was not reached.

```sh
etas --no-config --cache off compile . --flow main -o /tmp/task-record-capture.artifact
```

The observed exit status is 1. See [the submitted report](UPSTREAM_ISSUE.md) for the exact release graph, expected contract and diagnostics. The source is embedded in that report so maintainers do not need an uncommitted downstream refactor.

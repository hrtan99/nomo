module app.callable_negative;
import nomo.application.harness.ports.ProgressSink;
flow bad(value: string) -> bool ~ ProgressSink = true;
public flow observe(args: Array<string>) -> i32 = 0;

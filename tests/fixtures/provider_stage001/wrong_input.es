module app.callable_negative;
import nomo.application.harness.ports.TextModelStage;
flow bad(context: string) -> string ~ TextModelStage = context;
public flow observe(args: Array<string>) -> i32 = 0;

module app.callable_negative;

import std.fs.Region;
import nomo.domain.conversation.State;
import nomo.domain.harness.loop.LoopTurn;
import nomo.domain.harness.loop.fresh_loop;
import nomo.application.harness.ports.ChatChildStage;

type FixtureRoot;
impl FixtureRoot ~ Region;
flow bad(task: string, files: Array<string>, selected: State) -> LoopTurn ![Error<string>] ~ ChatChildStage<FixtureRoot> {
    if task != "" { perform Error<string>::raise("intentional outside-bound error"); }
    return LoopTurn { state = fresh_loop(), status = 4 };
}
public flow main(args: Array<string>) -> i32 {
    let prior = fresh_loop();
    let value = bad("T", ["a.txt"], prior.history);
    return 0;
}

module app.callable_negative;
import nomo.application.sessions.chain.InspectAuthority;
flow bad(id: string, workspace: string, path: string) -> bool ~ InspectAuthority = true;
public flow observe(args: Array<string>) -> i32 = 0;

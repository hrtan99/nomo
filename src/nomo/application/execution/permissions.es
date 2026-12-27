module nomo.application.execution.permissions;

import nomo.domain.permissions.{Level, Rules, backend, basename, canonical, defaults, floor, forbidden, label, observations, program_path};
import nomo.domain.commands.{CommandMode, CommandRequest};
import std.text.{join, split, split_whitespace};

// One instance per workspace window. A session may tighten the project
// defaults but cannot add a Host executable or make an arbitrary argv automatic.
public agent Access = {
    programs: Array<string>,
    prompt_host: bool,
    project: Rules,
    denied: Array<string>,
    reviewed: Array<string>
};

public flow open(programs: string, in_app: bool) -> Access {
    return Access {
        programs = split(programs, "\n").retain(path => path != ""),
        prompt_host = !in_app,
        project = defaults(), denied = [], reviewed = []
    };
}

flow names(programs: Array<string>) -> Array<string> {
    return observations().push("write_files").extend(programs.iter().map(path => basename(path)).collect());
}

flow usage() -> string = "/permissions allow|ask|deny NAME  ·  /permissions reset [NAME]";

impl Access {
    public flow configure(var self, rules: Rules) -> unit {
        let programs = self.programs;
        self.project = rules {
            ask = rules.ask.iter().map(key => canonical(programs, key)).collect(),
            deny = rules.deny.iter().map(key => canonical(programs, key)).collect()
        };
    }

    public flow resolve(self, name: string) -> string = program_path(self.programs, name);

    flow minimum(self, key: string) -> Level {
        let base = floor(self.project, key);
        if base == Level::Deny { return base; }
        match backend(key) {
            Some(program) => {
                if !self.executable(program) { return Level::Deny; }
                if self.prompt_host { return Level::Ask; }
            },
            None() => (),
        }
        return base;
    }

    public flow level(self, key: string) -> Level {
        if self.denied.iter().any(item => item == key) { return Level::Deny; }
        let base = self.minimum(key);
        if base == Level::Allow && self.reviewed.iter().any(item => item == key) { return Level::Ask; }
        return base;
    }

    public flow executable(self, program: string) -> bool {
        let name = basename(program);
        return self.programs.iter().any(item => item == program)
            && !self.denied.iter().any(item => item == name)
            && !self.project.deny.iter().any(item => item == name);
    }

    public flow permits(self, program: string, arguments: Array<string>) -> bool {
        return self.executable(program) && !forbidden(basename(program), arguments);
    }

    public flow command(self, mode: CommandMode, request: CommandRequest) -> Level {
        if !self.programs.iter().any(item => item == request.program) { return Level::Deny; }
        match mode {
            CommandMode::Mutating => {
                return if self.permits(request.program, request.arguments) { Level::Ask } else { Level::Deny };
            },
            CommandMode::Observation(name) => {
                // The fixed stdin codecs must work before project rules exist.
                if name == "project_configuration" || name == "configuration_entries" {
                    return if self.prompt_host { Level::Ask } else { Level::Allow };
                }
                if !self.executable(request.program) { return Level::Deny; }
                let level = self.level(name);
                if level == Level::Deny { return level; }
                // Only search from the real root. rg follows explicit path
                // arguments even when recursive symlink following is off.
                if name == "find_files" || name == "search_project" {
                    if request.arguments.iter().last() != Some(".") { return Level::Ask; }
                }
                return level;
            },
        }
    }

    public flow manage(var self, request: string) -> string {
        let parts = split_whitespace(request).collect();
        let action = parts.get(0).unwrap_or("");
        let known = names(self.programs);
        if action == "" {
            var lines = ["Permissions · this workspace"];
            for level in [Level::Allow, Level::Ask, Level::Deny] {
                let keys = known.retain(key => self.level(key) == level);
                var row = "";
                for key in keys {
                    if row.length + key.length > 56 {
                        lines = lines.push(label(level) + "  " + row);
                        row = "";
                    }
                    row = if row == "" { key } else { row + ", " + key };
                }
                if row != "" { lines = lines.push(label(level) + "  " + row); }
            }
            if self.prompt_host { lines = lines.push("Host confirmation still applies to commands."); }
            for key in self.project.automatic {
                if !observations().iter().any(item => item == key) { lines = lines.push("Cannot auto-allow " + key); }
            }
            for key in self.project.ask.extend(self.project.deny) {
                if !known.iter().any(item => item == key) { lines = lines.push("Unknown permission  " + key); }
            }
            return join(lines.push("Other programs denied. Changes last until restart.").push(usage()), "\n");
        }
        if action == "reset" && parts.len() == 1 {
            self.denied = [];
            self.reviewed = [];
            return "Restored project permissions.";
        }
        if parts.len() != 2 { return usage(); }
        let key = canonical(self.programs, parts.get(1).unwrap());
        if !known.iter().any(item => item == key) { return "Unknown or unavailable permission. Use /permissions to list names."; }
        let base = self.minimum(key);
        if action == "allow" && base != Level::Allow {
            return "Cannot auto-allow " + key + ". Minimum review level: " + label(base);
        }
        if action == "ask" && base == Level::Deny { return "The project denies " + key + "."; }
        if action != "ask" && action != "deny" && action != "allow" && action != "reset" { return usage(); }
        self.denied = self.denied.retain(name => name != key);
        self.reviewed = self.reviewed.retain(name => name != key);
        if action == "deny" { self.denied = self.denied.push(key); }
        if action == "ask" { self.reviewed = self.reviewed.push(key); }
        return label(self.level(key)) + " · " + key + " · this workspace";
    }
}

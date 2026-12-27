module nomo.domain.permissions;

import std.text.{contains, split, starts_with};

public enum Level {
    Allow,
    Ask,
    Deny
}

public type Rules = {
    automatic: Array<string>,
    ask: Array<string>,
    deny: Array<string>
};

public flow observations() -> Array<string> = [
    "read_file", "stat_file", "list_directory", "project_instructions", "search_files",
    "count_file", "find_files", "search_project"
];

public flow defaults() -> Rules {
    return Rules { automatic = observations(), ask = [], deny = [] };
}

public flow basename(path: string) -> string = split(path, "/").iter().last().unwrap_or("");

public flow program_path(programs: Array<string>, name: string) -> string {
    if contains(name, "/") || name == "" { return name; }
    return programs.iter().find(path => basename(path) == name).unwrap_or(name);
}

public flow canonical(programs: Array<string>, key: string) -> string {
    return if programs.iter().any(path => path == key) { basename(key) } else { key };
}

public flow backend(key: string) -> Option<string> {
    return match key {
        "count_file" => Some("/usr/bin/wc"),
        "find_files" => Some("/usr/bin/rg"),
        "search_project" => Some("/usr/bin/rg"),
        _ => None(),
    };
}

public flow floor(rules: Rules, key: string) -> Level {
    if rules.deny.iter().any(item => item == key) { return Level::Deny; }
    if rules.ask.iter().any(item => item == key)
        || !observations().iter().any(item => item == key)
        || !rules.automatic.iter().any(item => item == key) {
        return Level::Ask;
    }
    return Level::Allow;
}

public flow label(level: Level) -> string {
    return match level {
        Level::Allow => "Allow",
        Level::Ask => "Ask",
        Level::Deny => "Deny",
    };
}

// Reject explicit escapes and destructive targets even when a binary is
// installed. This checks direct argv, not code interpreted by a child.
flow outside(value: string) -> bool {
    return starts_with(value, "/") || split(value, "/").iter().any(item => item == "..");
}

public flow forbidden(program: string, arguments: Array<string>) -> bool {
    if program == "git" {
        let subcommand = arguments.iter().find(item => !starts_with(item, "-"));
        if subcommand == Some("clean")
            || (subcommand == Some("reset") && arguments.iter().any(item => item == "--hard")) {
            return true;
        }
    }
    if arguments.iter().any(value => outside(value) || contains(value, "=/") || contains(value, "=../")) {
        return true;
    }
    if program == "rm" || program == "mv" {
        return arguments.iter().any(value => split(value, "/").iter().all(part => part == "" || part == "."));
    }
    return false;
}

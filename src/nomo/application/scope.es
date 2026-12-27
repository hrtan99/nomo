module nomo.application.scope;

import nomo.domain.settings.Settings;
import nomo.domain.changes.FilePreview;

public effect SettingsContext {
    action current() -> Settings;
}

public effect SessionContext {
    action current() -> string;
}

// A prompting Host owns the terminal between begin/file and end. With a
// static Host the adapter collects a decision before the operation instead.
public effect NativeInteraction {
    action access() -> nomo.application.execution.permissions.Access;
    action review(description: string) -> bool;
    action file(preview: FilePreview) -> bool;
    action begin(description: string) -> bool;
    action end() -> unit;
}

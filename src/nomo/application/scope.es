module nomo.application.scope;

import nomo.domain.settings.Settings;
import nomo.domain.changes.FilePreview;

public effect SettingsContext {
    action current() -> Settings;
}

public effect SessionContext {
    action current() -> string;
}

// Application operations release interactive terminal ownership before entering
// native Host policy/approval, then resume the presentation afterward.
public effect NativeInteraction {
    action file(preview: FilePreview) -> unit;
    action begin() -> unit;
    action end() -> unit;
}

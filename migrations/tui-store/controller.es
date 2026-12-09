module nomo.adapters.tui.controller;

import nomo.adapters.tui.workspace.Pane;

public type Draft = {
    left: string,
    right: string,
};

public type ModelSubmission = { session: string, service: string, model: string, text: string };

public type ScheduledQueue = { session: string, model: string, messages: Array<string> };

public type ModelTransfer = { session: string, service: string, model: string, pane: Pane, scroll: usize, queues: Array<ScheduledQueue> };

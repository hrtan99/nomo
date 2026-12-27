module nomo.adapters.tui.io.application;

import std.memory.{MemoryConflict, StorageError};
import nomo.application.conversation.ports.ApplicationEvent;
import nomo.application.conversation.ports.ApplicationEvents;
import nomo.adapters.tui.runtime.ports.ApplicationHandlers;
import nomo.application.conversation.ports.ApplicationRequests;
import nomo.domain.changes.ChangeStatus;
import nomo.domain.commands.CommandOutput;
import nomo.application.conversation.ports.ConversationWriter;
import nomo.adapters.tui.core.ports.Event;
import std.io.IOError;
import nomo.adapters.tui.runtime.ports.InterruptTurn;
import nomo.adapters.tui.core.ports.InterruptedLookup;
import std.json.JsonValue;
import nomo.adapters.tui.runtime.mailbox.Mailbox;
import nomo.application.scope.NativeInteraction;
import nomo.adapters.tui.runtime.ports.SessionApplication;
import nomo.application.execution.attempts.complete_attempt;
import std.text.from_i32;
import std.text.from_i64;
import nomo.adapters.tui.runtime.mailbox.lend_terminal;
import nomo.adapters.tui.runtime.mailbox.next_answer;
import nomo.adapters.tui.runtime.mailbox.next_request;
import std.io.println;
import nomo.adapters.tui.runtime.mailbox.publish;
import nomo.application.execution.attempts.returned;
import nomo.domain.attempts.wire_attempt;
import nomo.domain.changes.wire_change_outcome;
import nomo.domain.archives.wire_copy;
import nomo.domain.changes.wire_journal;

public flow exit_error(operation: string, output: CommandOutput) -> Option<string> {
    if output.exit_code == 0 || (output.exit_code == 126 && output.stderr == nomo.domain.commands.PermissionNotGranted) { return None(); }
    let reason = std.text.split_iter(std.text.trim(output.stderr), "\n").nth(0).unwrap_or("");
    return Some(operation + " exited with code " + std.text.from_i32(output.exit_code) + "."
        + (if reason == "" { "" } else { " " + nomo.adapters.tui.render.canvas.clipped(reason, 180) }) + " See Activity for the output.");
}

public flow request_error(event: ApplicationEvent) -> Option<string> {
    return match event {
        ApplicationEvent::Git(output) => exit_error("Git", output),
        ApplicationEvent::CommandResult(output) => exit_error("Command", output),
        ApplicationEvent::Discovery(output) => if output.exit_code > 1 { exit_error("Project search", output) } else { None() },
        ApplicationEvent::Check(check) => match check.output.iter().find(item => item.exit_code != 0) {
            Some(output) => exit_error("Check", output),
            None() => None(),
        },
        ApplicationEvent::EditResult(change) => match change.status {
            ChangeStatus::Applied => None(),
            ChangeStatus::Undone => None(),
            ChangeStatus::RolledBack => None(),
            ChangeStatus::RecordedResultRetained => None(),
            _ => Some(change.message),
        },
        _ => None(),
    };
}

public flow application_handlers<W ~ ConversationWriter>(channel: Mailbox, history: W, interrupted: InterruptTurn, turn_worker: bool, in_app: bool, access: nomo.application.execution.permissions.Access) -> ApplicationHandlers ![] {
    let active = ApplicationRun { session = match channel.turn_control().workbench_cursor() { Some((id, _)) => id, None() => "" } };
    let output: ![ApplicationEvents => Console, Memory, Error<StorageError>, Error<MemoryConflict>, Error<BudgetExceeded>, Error<std.io.IOError>] = handler {
        ApplicationEvents::show(event) => match event {
            ApplicationEvent::ManagedTerminal(view) => { if !channel.collect_view(view) { show(event); } },
            ApplicationEvent::TerminalOutputPage(page) => { if !channel.collect_page(page) { show(event); } },
            ApplicationEvent::TurnInterrupted(id) => interrupted(id),
            ApplicationEvent::Workbench(frame) => {
                active.select(frame.session);
                nomo.adapters.tui.runtime.mailbox.publish_workspace(channel, frame)
            },
            _ => {
                match event {
                    ApplicationEvent::Git(result) => {
                        if result.stdout != "" { std.io.println(result.stdout); }
                        if result.stderr != "" { std.io.println(result.stderr); }
                        if result.exit_code == 0 && result.stdout == "" && result.stderr == "" {
                            std.io.println("Git completed with no output.");
                        }
                    },
                    _ => show(event),
                }
                match request_error(event) {
                    Some(message) => {
                        let session = active.id();
                        if session != "" { history.append(session, "error", "operation", message, -1); }
                    },
                    None() => (),
                }
            },
        };
    };
    let input: ![ApplicationRequests => []] = handler {
        ApplicationRequests::next() => next_request(channel);
    };
    let console: ![Console => []] = handler {
        Console::stdout_write(text) => publish(channel, Event::Output(text));
        Console::stderr_write(text) => {
            let line = std.text.trim_end(text);
            if std.text.starts_with(line, "NOMO_MODEL_STEP ") && nomo.adapters.tui.core.session.single_line(line) {
                publish(channel, Event::ModelTiming(line))
            } else { publish(channel, Event::Output(text)) }
        };
        Console::stdin_read_line() => next_answer(channel);
    };
    let interaction: ![NativeInteraction => []] = handler {
        NativeInteraction::access() => access;
        NativeInteraction::review(description) => nomo.adapters.tui.runtime.mailbox.confirm(channel, description, None());
        NativeInteraction::file(preview) => if in_app {
            nomo.adapters.tui.runtime.mailbox.confirm(channel, "", Some(preview))
        } else {
            lend_terminal(channel, true, Some(preview));
            true
        };
        NativeInteraction::begin(description) => if in_app {
            nomo.adapters.tui.runtime.mailbox.confirm(channel, description, None())
        } else {
            // The separate conversation worker publishes committed tool events
            // before this model worker hands stdin to native approval.
            if turn_worker {
                channel.request_history();
                nomo.application.conversation.ports.mark_history_changed(channel.turn_control().peers());
            }
            lend_terminal(channel, true);
            true
        };
        NativeInteraction::end() => if in_app { () } else { lend_terminal(channel, false) };
    };
    return ApplicationHandlers { output, input, console, interaction };
}

public type ExistingCommandParser = {};
impl ExistingCommandParser ~ nomo.adapters.tui.core.ports.CommandParser {
    flow parse(self, text: string) -> nomo.domain.commands.Command = nomo.adapters.cli.input.command(text);
}

public flow record_interruption<A ~ nomo.application.execution.ports.AttemptRepository, R ~ nomo.application.conversation.ports.ConversationWriter + nomo.application.conversation.ports.ConversationReader + nomo.application.conversation.ports.ResultPublication>(attempts: A, history: R, session: string, notice: string, lookup: InterruptedLookup) -> unit {
    match lookup(session, false) {
        Some(attempt) => {
            returned(attempts, history, attempt.id, "error", "operation", notice, attempt.input_event);
            complete_attempt(attempts, history, history, attempt.id);
        },
        None() => { history.append(session, "error", "operation", notice, -1); },
    }
}

public type NativeApplication<W ~ ConversationWriter> = { history: W, in_app: bool, access: nomo.application.execution.permissions.Access };
impl NativeApplication<W ~ ConversationWriter> ~ SessionApplication {
    flow handlers(self, channel: Mailbox, interrupted: InterruptTurn, turn: bool) -> ApplicationHandlers {
        return application_handlers(channel, self.history, interrupted, turn, self.in_app, self.access);
    }
}

public flow show(event: ApplicationEvent) -> unit ![Console, Error<IOError>] {
    match event {
        ApplicationEvent::Message(line) => println(line),
        ApplicationEvent::TurnInterrupted(_) => println("You stopped this turn."),
        ApplicationEvent::Workbench(_) => (),
        ApplicationEvent::Help => {
            println("Choose a project with Ctrl+O, a conversation with Ctrl+S, or its model with Ctrl+P.");
            println("Enter sends a message. Shift+Enter inserts a newline. Drag a reply to copy its Markdown source.");
            println(std.text.join(nomo.adapters.tui.core.workbench.completions("/", ""), "  "));
        },
        ApplicationEvent::Welcome => println("[NATIVE ] Nomo native chat · /help · /quit"),
        ApplicationEvent::Project(path) => println(
            "[PROJECT] "
                + path
        ),
        ApplicationEvent::SessionHeader(value) => println(
            "[SESSION] " + value.id + " · "
                + value.title
        ),
        ApplicationEvent::CopyState(job) => println(
            "[COPY   ] " + job.phase.wire() + "; /resume-copy " + job.id
                + " or /discard-copy " + job.id
        ),
        ApplicationEvent::Pending(value) => println(
            "[PENDING] " + value
                + " has no recorded completion. Inspect actual state; it is not automatically replayed."
        ),
        ApplicationEvent::UnresolvedAttempt(attempt) => println(
            "[RUN    ] " + attempt.id + " " + attempt.kind.wire()
                + " " + attempt.phase.wire()
                + "; no completion recorded. Inspect actual state, then /resolve-run ID [NOTE]."
        ),
        ApplicationEvent::History(item) => println(
            "[" + item.role + "/" + item.name + " #" + item.id + "] "
                + item.text
        ),
        ApplicationEvent::MoreHistory(index) => println(
            "[HISTORY] More events remain; /page "
                + from_i64(index)
        ),
        ApplicationEvent::Status(value) => {
            json("[STATUS ] ", value, "status conversion failed", "status encoding failed");
            println("[BUDGET ] generation_allowance is configured allowance; context_bytes is an estimate, not measured token usage.");
        },
        ApplicationEvent::Git(value) => json(
            "[GIT    ] ",
            value,
            "process conversion failed",
            "process encoding failed"
        ),
        ApplicationEvent::CommandResult(value) => json(
            "[JOB    ] ",
            value,
            "process conversion failed",
            "process encoding failed"
        ),
        ApplicationEvent::ManagedTerminal(value) => json(
            "[PTY    ] ",
            nomo.domain.processes.wire_terminal(value),
            "terminal conversion failed",
            "terminal encoding failed"
        ),
        ApplicationEvent::TerminalOutputPage(value) => json(
            "[PTY OUT] ",
            nomo.domain.processes.wire_terminal_page(value),
            "terminal output conversion failed",
            "terminal output encoding failed"
        ),
        ApplicationEvent::ProcessJob(value) => json(
            "[JOB    ] ",
            value.wire(),
            "process conversion failed",
            "process encoding failed"
        ),
        ApplicationEvent::JobRead(value) => json(
            "[JOB    ] ",
            value.wire(),
            "process conversion failed",
            "process encoding failed"
        ),
        ApplicationEvent::JobInput(value) => json(
            "[JOB    ] ",
            value.wire(),
            "process conversion failed",
            "process encoding failed"
        ),
        ApplicationEvent::JobOutput(value) => json(
            "[JOB    ] ",
            JsonValue::Array(value.iter().map(item => item.wire()).collect()),
            "process conversion failed",
            "process encoding failed"
        ),
        ApplicationEvent::ArchivedProcessJob(value) => json(
            "[OLD JOB] ",
            value.wire(),
            "archived job conversion failed",
            "archived job encoding failed"
        ),
        ApplicationEvent::ArchivedOutput(value) => json(
            "[OLD OUT] ",
            value,
            "archived output conversion failed",
            "archived output encoding failed"
        ),
        ApplicationEvent::Discovery(value) => {
            println(value.stdout);
            if value.stderr != "" {
                println(value.stderr);
            }
            if value.exit_code > 1 {
                println("[ERROR  ] Project discovery exited " + from_i32(value.exit_code));
            }
        },
        ApplicationEvent::File(value) => json(
            "[FILE   ] ",
            value,
            "file conversion failed",
            "file encoding failed"
        ),
        ApplicationEvent::Edit(value) => json(
            "[EDIT   ] ",
            wire_journal(value),
            "edit conversion failed",
            "edit encoding failed"
        ),
        ApplicationEvent::EditResult(value) => json(
            "[EDIT   ] ",
            wire_change_outcome(value),
            "edit result conversion failed",
            "edit result encoding failed"
        ),
        ApplicationEvent::Copy(value) => json(
            "[COPY   ] ",
            wire_copy(value),
            "copy conversion failed",
            "copy encoding failed"
        ),
        ApplicationEvent::UnfinishedCopy(job) => println(
            "[COPY   ] Unfinished " + job.kind.wire() + " " + job.id
                + "; /resume-copy " + job.id + " or /discard-copy "
                + job.id
        ),
        ApplicationEvent::Run(value, phase) => json(
            "[RUN    ] ",
            wire_attempt(value, Some(phase)),
            "run conversion failed",
            "run encoding failed"
        ),
        ApplicationEvent::Resolved(value, phase) => println(
            "[RUN    ] " + value.id + " " + phase
                + "; prior operations were not replayed."
        ),
        ApplicationEvent::Config(value) => json(
            "[CONFIG ] ",
            value,
            "configuration conversion failed",
            "configuration encoding failed"
        ),
        ApplicationEvent::Check(value) => json(
            "[CHECK  ] ",
            value,
            "check conversion failed",
            "check encoding failed"
        ),
    }
}

flow json<T>(tag: string, value: T, conversion: string, encoding: string) -> unit {
    println(tag + nomo.domain.wire.encode(value, conversion, encoding).unwrap());
}

// Returned Handlers share per-run state through an agent handle. It remains
// distinct for simultaneous turns in the same conversation.
agent ApplicationRun = { session: string };
impl ApplicationRun {
    flow id(self) -> string = self.session;
    flow select(var self, session: string) -> unit { self.session = session; }
}

module nomo.application.conversation.session;

import std.host.sandbox.DefaultCommandSandbox;
import std.memory.{MemoryConflict, StorageError};
import nomo.domain.attempts.{AttemptKind, AttemptPhase, ExecutionAttempt};
import nomo.application.conversation.ports.{
    CodingModel,
    ContextProjection,
    ConversationCatalog,
    ConversationConfiguration,
    ConversationContext,
    ConversationModel,
    ConversationOutput,
    ConversationOutputSink,
    ConversationPicker,
    ConversationReader,
    ConversationService,
    ConversationWriter,
    GenerationReservation,
    ResultPublication,
    SavedJobsReader,
    SummaryModel,
    ToolProgress,
    TurnControl
};
import nomo.application.editing.ports.ChangeOperations;
import nomo.application.execution.attempts.{complete_attempt, returned, turn_available};
import nomo.application.execution.ports.{ArchivedJobCatalog, AttemptRepository, CommandOperations, ProcessOperations, TerminalOperations};
import nomo.application.resources.ProjectRoot;
import nomo.application.workspace.ports.{InstructionReader, WorkspaceObservations};
import nomo.domain.context.{projection_project, should_compact};
import nomo.domain.conversation.{ChatMessage, ModelTurn, SavedSession, SessionSelection};
import nomo.domain.settings.{Settings, as_number, effective_window, estimated_tokens, recent_bytes, with_check};
import std.effects.Fs;
import std.fs.{IOError as fs_IOError, ReadLimitError};
import std.io.IOError;
import std.text.len;

public flow name_conversation<
    M ~ nomo.application.conversation.ports.ConversationTitleModel,
    S ~ nomo.application.conversation.ports.ConversationTitleStore
>(model: M, store: S, session: string, request: string, selected: string) -> Option<string> {
    let generated = match model.summarize_title(request, selected) {
        Ok(value) => value,
        Err(_) => { return None(); },
    };
    let line = std.text.split_iter(std.text.trim(generated), "\n").nth(0).unwrap_or("");
    let title = std.text.trim(std.text.join(std.text.unicode.graphemes(line).take(80).collect(), ""));
    if title == "" { return None(); }
    return if store.name_automatically(session, title) { Some(title) } else { None() };
}

public flow build<
    R ~ ConversationReader,
    I ~ InstructionReader,
    A ~ AttemptRepository,
    J ~ SavedJobsReader
        + ArchivedJobCatalog
>(history: R, instructions: I, attempts: A, jobs: J, session: string, request: string, settings: Settings, request_event: Option<i64> = None()) -> ModelTurn {
    let value = history.load(session);
    return std.task.run((scheduler: std.task.scheduler.SchedulerHandle) => {
        let guidance = std.task.start(() => instructions.read("."));
        let attempts_read = std.task.start(() => attempts.list(session, true));
        let jobs_read = std.task.start(() => jobs.read(session));
        let archived_read = std.task.start(() => jobs.archived_jobs(value.workspace));
        let first = value.summary_through + 1;
        // The appended message is immutable. Reuse it only at the tail of this snapshot.
        let tail = value.next_event - 1;
        let messages = if tail >= first && request_event == Some(tail) {
            history.messages(session, first, Some(tail)).push(ChatMessage {
                id = std.text.from_i64(tail), role = "user", name = "", text = request
            })
        } else { history.messages(session, first, Some(value.next_event)) };
        let initial = if value.first_user >= 0 {
            let id = std.text.from_i64(value.first_user);
            match messages.get(0).filter(first => first.id == id) {
                Some(first) => first.text,
                _ => history.message(session, value.first_user).text,
            }
        } else {
            request
        };
        let summary = if value.summary_event >= 0 {
            history.message(session, value.summary_event).text
        } else {
            ""
        };
        return projection_project(
            ModelTurn {
                session,
                workspace = value.workspace,
                initial_request = initial,
                request,
                summary,
                pending = value.pending,
                history = messages,
                instructions = std.task.await(guidance),
                runs = std.task.await(attempts_read),
                settings,
                jobs = std.task.await(jobs_read),
                archived_jobs = std.task.await(archived_read)
            }
        );
    });
}

flow dispatch_model<G ~ GenerationReservation, A ~ AttemptRepository>(
    generation: G, attempts: A, session: string, kind: AttemptKind, label: string,
    input_event: i64, context_bytes: usize, summary_through: Option<i64> = None()
) -> ExecutionAttempt {
    turn_available(attempts, session);
    let id = attempts.allocate(session, true);
    let through = generation.reserve(session, kind == AttemptKind::Summary, context_bytes);
    return attempts.create(id, session, kind, label, AttemptPhase::Dispatching,
        input_event, summary_through.unwrap_or(through));
}

public flow compact<
    R ~ ConversationReader,
    G ~ GenerationReservation,
    A ~ AttemptRepository,
    P ~ ResultPublication,
    C ~ ContextProjection
>(archive: R, generation: G, attempts: A, publication: P, projection: C, session: string, settings: Settings) -> bool {
    let before = archive.load(session);
    let input = perform ConversationContext::acquire(session, "", settings, None());
    let context_bytes = projection.encode(input).length;
    var index = before.next_event - 1;
    var first = before.next_event;
    var retained: usize = 0;
    var count: i64 = 0;
    let allowance = recent_bytes(settings);
    @limits([Iterations(2147483647)]) while index >= 0 && count < settings.keep_messages {
        let bytes = len(archive.message(session, index).text);
        if bytes > allowance - retained {
            break;
        }
        retained = retained + bytes;
        first = index;
        count = count + 1;
        index = index - 1;
    }
    let through = first - 1;
    let attempt = dispatch_model(generation, attempts, session, AttemptKind::Summary, "CompactHistory",
        before.next_event - 1, context_bytes, Some(through));
    let summary = match perform ConversationModel::summarize(input) {
        Ok(value) => value,
        Err(message) => {
            returned(attempts, publication, attempt.id, "error", "model", message, attempt.input_event);
            complete_attempt(attempts, publication, archive, attempt.id);
            perform ConversationOutput::write(message);
            return false;
        },
    };
    returned(attempts, publication, attempt.id, "summary", "context_summary", summary.text, -1);
    complete_attempt(attempts, publication, archive, attempt.id);
    return true;
}

// Dependencies are resolved at construction. Session/settings stay local to each call.
public type Conversation<
    History ~ ConversationReader + ConversationWriter + GenerationReservation
        + ResultPublication,
    Attempts ~ AttemptRepository,
    Instructions ~ InstructionReader,
    Jobs ~ SavedJobsReader
        + ArchivedJobCatalog,
    Coding ~ CodingModel,
    Summary ~ SummaryModel,
    Projection ~ ContextProjection,
    Configuration ~ ConversationConfiguration,
    Output ~ ConversationOutputSink
> = {
    @inject history: History,
    @inject attempts: Attempts,
    @inject instructions: Instructions,
    @inject jobs: Jobs,
    @inject coding: Coding,
    @inject summary: Summary,
    @inject projection: Projection,
    @inject configuration: Configuration,
    @inject output: Output,
    control: TurnControl,
};

impl Conversation<
    History ~ ConversationReader + ConversationWriter + GenerationReservation
        + ResultPublication,
    Attempts ~ AttemptRepository,
    Instructions ~ InstructionReader,
    Jobs ~ SavedJobsReader
        + ArchivedJobCatalog,
    Coding ~ CodingModel,
    Summary ~ SummaryModel,
    Projection ~ ContextProjection,
    Configuration ~ ConversationConfiguration,
    Output ~ ConversationOutputSink
> ~ ConversationService {
    public flow settings(self, session: string, check: Option<Array<string>>) -> Settings
    ![
        CommandOperations,
        Memory,
        Console,
        Command::run<DefaultCommandSandbox>,
        Fs::read<ProjectRoot>,
        Fs::list<ProjectRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<IOError>,
        Error<fs_IOError>,
        Error<ReadLimitError>,
        Error<BudgetExceeded>
    ] {
        let value = self.configuration.load(session);
        perform CommandOperations::configure(value.permissions);
        return with_check(value, check);
    }

    public flow ask(self, session: string, request: string, check: Option<Array<string>>) -> bool
    ![
        std.effects.Clock, Error<std.runtime.time.TimeError>,
        Agentic,
        CommandOperations,
        WorkspaceObservations,
        ChangeOperations,
        ProcessOperations,
        TerminalOperations::start,
        TerminalOperations::read,
        TerminalOperations::write,
        TerminalOperations::resize,
        TerminalOperations::stop,
        TerminalOperations::list,
        Memory,
        Console,
        Command::run<DefaultCommandSandbox>,
        Command::start<DefaultCommandSandbox>,
        Command::read<DefaultCommandSandbox>,
        Command::write<DefaultCommandSandbox>,
        Command::stop<DefaultCommandSandbox>,
        Fs::read<ProjectRoot>,
        Fs::list<ProjectRoot>,
        Fs::stat<ProjectRoot>,
        Fs::atomic_replace<ProjectRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<fs_IOError>,
        Error<ReadLimitError>,
        Error<IOError>,
        Error<BudgetExceeded>
    ] {
        let dependencies = self;
        return turn(
            dependencies.history,
            dependencies.history,
            dependencies.history,
            dependencies.attempts,
            dependencies.history,
            dependencies.projection,
            session,
            request,
            Some(self.control)
        ) with {
            ConversationContext::settings(selected) => self.settings(selected, check);
            ConversationContext::acquire(selected, task, settings, event) => build(
                dependencies.history,
                dependencies.instructions,
                dependencies.attempts,
                dependencies.jobs,
                selected,
                task,
                settings,
                event
            );
            ConversationModel::code(input, encoded) => dependencies.coding.code(input, encoded);
            ConversationModel::summarize(input) => dependencies.summary.summarize(input);
            ConversationOutput::answer(text) => dependencies.output.answer(text);
            ConversationOutput::write(line) => dependencies.output.write(line);
        };
    }

    public flow compact(self, session: string, settings: Settings) -> bool
    ![
        Agentic,
        Console,
        Error<IOError>,
        Memory,
        Fs::read<ProjectRoot>,
        Fs::list<ProjectRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<fs_IOError>,
        Error<ReadLimitError>,
        Error<BudgetExceeded>
    ] {
        let dependencies = self;
        return compact(
            dependencies.history,
            dependencies.history,
            dependencies.attempts,
            dependencies.history,
            dependencies.projection,
            session,
            settings
        ) with {
            ConversationContext::acquire(selected, task, configuration, event) => build(
                dependencies.history,
                dependencies.instructions,
                dependencies.attempts,
                dependencies.jobs,
                selected,
                task,
                configuration,
                event
            );
            ConversationModel::summarize(input) => dependencies.summary.summarize(input);
            ConversationOutput::answer(text) => dependencies.output.answer(text);
            ConversationOutput::write(line) => dependencies.output.write(line);
        };
    }
}

flow existing<R ~ ConversationReader, C ~ ConversationCatalog>(
    reader: R,
    catalog: C,
    workspace: string,
    id: string,
    activate: bool
) -> SavedSession {
    let value = reader.load(id);
    // A foreign project is routed before its files, tools or selection are used.
    if activate && value.workspace == workspace {
        return catalog.select(workspace, id);
    }
    return value;
}

public flow select<R ~ ConversationReader, C ~ ConversationCatalog, P ~ ConversationPicker>(
    reader: R,
    catalog: C,
    picker: P,
    workspace: string,
    selection: SessionSelection,
    activate: bool,
    all_sessions: bool
) -> Option<SavedSession> {
    return match selection {
        SessionSelection::Fresh => Some(catalog.create(workspace, "New conversation")),
        SessionSelection::Exact(id) => Some(existing(reader, catalog, workspace, id, activate)),
        SessionSelection::Choose => match picker.choose(if all_sessions {
            catalog.all_sessions()
        } else {
            catalog.sessions(workspace)
        }) {
            Some(id) => Some(existing(reader, catalog, workspace, id, activate)),
            None() => None()
        },
        SessionSelection::Current => match catalog.selected(workspace) {
            Some(id) => Some(existing(reader, catalog, workspace, id, activate)),
            None() => Some(catalog.create(workspace, "New conversation"))
        },
        SessionSelection::Existing => match catalog.selected(workspace) {
            Some(id) => Some(existing(reader, catalog, workspace, id, activate)),
            None() => abort("no saved conversation is selected for this project"),
        }
    };
}

public flow ready<R ~ AttemptRepository>(repository: R, session: string) -> bool {
    return match repository.list(session, true).iter().find(value => value.kind.requires_recovery() && !repository.running(value.id)) {
        Some(value) => {
            perform ConversationOutput::write(
                "[RUN    ] " + value.id
                    + " has no recorded completion. Inspect /runs; /resolve-run ID NOTE records your recovery decision. This prompt was not submitted."
            );
            false
        }
        None() => true
    };
}

flow reject_before_dispatch<W ~ ConversationWriter>(writer: W, session: string, call: i64, message: string) -> bool {
    writer.append(session, "error", "model", message, call);
    perform ConversationOutput::write(message);
    return false;
}

flow preparing(control: Option<TurnControl>, phase: ToolProgress) -> unit {
    match control { Some(turn) => turn.prepare(phase), None() => () }
}

public flow supported<W ~ ConversationWriter>(writer: W, session: string, call: i64, settings: Settings) -> bool {
    if settings.max_output_tokens != 131072 {
        return reject_before_dispatch(writer, session, call,
            "Set max_output_tokens to 131072 for this runtime before sending a model request.");
    }
    return true;
}

public flow turn<
    R ~ ConversationReader,
    W ~ ConversationWriter,
    G ~ GenerationReservation,
    A ~ AttemptRepository,
    P ~ ResultPublication,
    C ~ ContextProjection
>(
    archive: R,
    writer: W,
    generation: G,
    attempts: A,
    publication: P,
    projection: C,
    session: string,
    request: string,
    control: Option<TurnControl> = None()
) -> bool {
    if !ready(attempts, session) {
        return false;
    }
    let request_event = writer.append(session, "user", "", request, -1);
    let settings = perform ConversationContext::settings(session);
    if !supported(writer, session, request_event, settings) {
        return false;
    }
    preparing(control, ToolProgress::ReadingHistory);
    var input = perform ConversationContext::acquire(session, request, settings, Some(request_event));
    preparing(control, ToolProgress::EncodingContext);
    var encoded = projection.encode(input);
    if should_compact(input, encoded.length) {
        preparing(control, ToolProgress::Compacting);
        perform ConversationOutput::write("[CONTEXT] Summarizing; complete original history stays saved.");
        if !compact(archive, generation, attempts, publication, projection, session, settings) { return false; }
        preparing(control, ToolProgress::ReadingHistory);
        input = perform ConversationContext::acquire(session, request, settings, Some(request_event));
        preparing(control, ToolProgress::EncodingContext);
        encoded = projection.encode(input);
    }
    match control {
        Some(turn) => turn.peers().prepared(nomo.application.conversation.ports.RequestContext {
            session, input_event = request_event, lane = turn.number(), bytes = encoded.length, history = input.history.length,
            step = 0, usage = None()
        }),
        None() => (),
    }
    if estimated_tokens(encoded.length) > as_number(effective_window(settings) - settings.max_output_tokens) {
        return reject_before_dispatch(writer, session, request_event,
            "The summary and retained messages exceed the configured context window. Start a new conversation or adjust the context settings.");
    }
    preparing(control, ToolProgress::Reserving);
    let attempt = dispatch_model(generation, attempts, session, AttemptKind::Coding, "NativeCoding",
        request_event, encoded.length);
    let generated = match perform ConversationModel::code(input, encoded) {
        Ok(value) => value,
        Err(message) => {
            returned(attempts, publication, attempt.id, "error", "model", message, request_event);
            complete_attempt(attempts, publication, archive, attempt.id);
            perform ConversationOutput::write(message);
            return false;
        },
    };
    let answer = generated { text = nomo.domain.conversation.answer_text(generated.text) };
    returned(attempts, publication, attempt.id, "assistant", "", answer.text, request_event);
    complete_attempt(attempts, publication, archive, attempt.id);
    perform ConversationOutput::answer(answer.text);
    return true;
}

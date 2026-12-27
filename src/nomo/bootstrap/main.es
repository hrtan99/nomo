module nomo.bootstrap.main;

import std.host.sandbox.DefaultCommandSandbox;
import std.memory.{MemoryConflict, StorageError};
import nomo.application.scope.NativeInteraction;
import std.command.PtyError;
import std.runtime.time.TimeError;
import std.resource.ResourceError;
import std.task.{Async, run as task_run, start as task_start};
import std.task.scheduler.SchedulerHandle;
import std.command.PtyHandle;
import std.codec.text.utf8_encode;
import std.text.from_i64;
import std.runtime.time.{sleep, Duration};
import nomo.domain.processes.{TerminalId, TerminalRecord, TerminalHead, TerminalState};
import nomo.domain.wire.{fields, value as json_value};
import nomo.application.execution.ports.TerminalOperations;
import nomo.application.execution.jobs.{
    LiveTerminal,
    TerminalOwnerClosed,
    terminal_view,
    terminal_owned,
    terminal_live,
    terminal_list,
    terminal_collect,
    terminal_read,
    terminal_prepare,
    terminal_complete,
    terminal_owner_closed
};
import std.effects.Clock;

import nomo.adapters.cli.console.{
    ConsoleCommandPreview,
    ConsoleConversationPicker,
    ConsoleLines,
    events as console_events,
    next_request as console_next_request,
    TerminalProjects,
    TerminalTransfer
};
import nomo.adapters.cli.input.options_parse;
import nomo.adapters.codec.{JsonArchiveEncoding, JsonConfigurationCodec, RollingContext, rolling_context};
import nomo.adapters.filesystem.editing.ProjectMutationFiles;
import nomo.adapters.filesystem.migration.{LegacyNativePacket, ProjectStatePacket};
import nomo.adapters.filesystem.workspace.{NativeProjectLaunch, ProjectArchives, ProjectConfigurationFile, ProjectFiles, ProjectInstructionFiles};
import nomo.adapters.model.coding.NativeCodingModel;
import nomo.adapters.model.summary.NativeSummaryModel;
import nomo.adapters.process.commands.HostCommandRunner;
import nomo.adapters.process.configuration.TaploConfigurationConverter;
import nomo.adapters.process.jobs.{HostProcessControl, HostTerminalControl};
import nomo.adapters.storage.conversations.{NativeHistory, ConversationCache};
import nomo.adapters.storage.jobs.{NativeJobs, NativeOutputArchive, NativeTerminals};
import nomo.adapters.storage.journals.{NativeAttempts, NativeChangeJournals};
import nomo.adapters.storage.migration.NativeStateWriter;
import nomo.adapters.storage.workspace.{NativeConfigurationCache, NativeRecentProjects};
import nomo.application.conversation.interactive.Application;
import nomo.application.conversation.ports.{TurnControl, ApplicationRequests, ApplicationEvents, ConversationReader, ConversationWriter, GenerationReservation, ResultPublication};
import nomo.application.conversation.session.Conversation;
import nomo.application.editing.changes.operations;
import nomo.application.execution.commands.bindings;
import nomo.application.execution.jobs.bindings as jobs_bindings;
import nomo.adapters.process.jobs.{HostJobs, host_jobs};
import nomo.application.execution.ports.AttemptRepository;
import nomo.application.resources.{LaunchRoot, MigrationRoot, ProjectRoot};
import nomo.application.transfer.migration.{native_state_migrate, project_state_migrate};
import nomo.application.transfer.service.operations as service_operations_2;
import nomo.application.workspace.service.{ConfigurationLoader, bindings as service_bindings, operations as service_operations};
import nomo.domain.archives.MigrationReport;
import nomo.domain.conversation.EntryMode;
import nomo.domain.wire.encode;
import std.effects.Fs;
import std.fs.{IOError, ReadLimitError};
import std.io.{IOError as io_IOError, println};

public alias ConfiguredConfiguration<H ~ ConversationReader> = ConfigurationLoader<
    H,
    ProjectConfigurationFile,
    JsonConfigurationCodec,
    TaploConfigurationConverter,
    NativeConfigurationCache
>;

public flow configuration_create<H ~ ConversationReader>(history: H) -> ConfiguredConfiguration<H> {
    return ConfiguredConfiguration<H> {
        history,
        source = ProjectConfigurationFile {},
        codec = JsonConfigurationCodec {},
        converter = TaploConfigurationConverter {},
        cache = NativeConfigurationCache {},
    };
}

public alias ConfiguredConversation<
    H ~ ConversationReader + ConversationWriter + GenerationReservation
        + ResultPublication,
    A ~ AttemptRepository
> = Conversation<
    H,
    A,
    ProjectInstructionFiles,
    NativeJobs,
    NativeCodingModel<H>,
    NativeSummaryModel,
    RollingContext,
    ConfiguredConfiguration<H>,
    ConsoleLines
>;

public flow conversation_create<
    H ~ ConversationReader + ConversationWriter + GenerationReservation
        + ResultPublication,
    A ~ AttemptRepository
>(history: H, attempts: A, instructions: ProjectInstructionFiles, jobs: NativeJobs, output: ConsoleLines, control: TurnControl, observations: nomo.application.workspace.service.ObservationHandler, tool_rounds: Option<usize>, projection: RollingContext) -> ConfiguredConversation<
    H,
    A
> {
    return ConfiguredConversation<H, A> {
        history,
        attempts,
        instructions,
        jobs,
        coding = NativeCodingModel<H> { history, control, tool_rounds, observations },
        summary = NativeSummaryModel { control },
        projection,
        configuration = configuration_create(history),
        output,
        control,
    };
}

// scripts/nomo-application forwards the same limit to the CLI and the checked
// controller. Direct Etas callers without this pair keep the native controller.
public flow tool_round_options(args: Array<string>) -> (Array<string>, Option<usize>) {
    if args.get(0) == Some("--nomo-tool-rounds") {
        return (args.iter().skip(2).collect(), args.get(1).and_then(value => std.text.parse_usize(value).ok()));
    }
    return (args, None());
}

public flow main_run(args: Array<string>, mode: EntryMode) -> i32
![
    Async,
    Clock,
    Command::start_pty<DefaultCommandSandbox>,
    Command::read_pty<DefaultCommandSandbox>,
    Command::write_pty<DefaultCommandSandbox>,
    Command::resize_pty<DefaultCommandSandbox>,
    Command::stop_pty<DefaultCommandSandbox>,
    Error<PtyError>,
    Error<TimeError>,
    Error<ResourceError>,
    Agentic,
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
    Fs::atomic_replace<LaunchRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<ReadLimitError>,
    Error<io_IOError>,
    Error<IndexError>,
    Error<BudgetExceeded>
] {
    let input: ![ApplicationRequests => Console, Error<io_IOError>] = handler {
        ApplicationRequests::next() => console_next_request();
    };
    let output = console_events();
    let confirm = args.get(0) == Some("--nomo-confirm");
    let offset: usize = if confirm { 1 } else { 0 };
    let policy = args.get(offset) == Some("--nomo-programs");
    let programs = if policy { args.get(offset + 1).unwrap_or("") } else { "" };
    let access = nomo.application.execution.permissions.open(programs, confirm);
    let interaction: ![NativeInteraction => Console, Error<io_IOError>] = handler {
        NativeInteraction::access() => access;
        NativeInteraction::review(description) => nomo.adapters.cli.console.confirm(description);
        NativeInteraction::file(preview) => {
            nomo.adapters.cli.console.file_preview(preview);
            !confirm || nomo.adapters.cli.console.confirm("")
        };
        NativeInteraction::begin(description) => !confirm || nomo.adapters.cli.console.confirm(description);
        NativeInteraction::end() => ();
    };
    let (options, tool_rounds) = tool_round_options(args.iter().skip(if policy { offset + 2 } else { offset }).collect());
    return ((application_run(options, mode, "", nomo.application.conversation.ports.new_control(nomo.application.conversation.ports.new_turn_group(), ""), host_jobs(), tool_rounds) with input) with output) with interaction;
}

public flow application_run(args: Array<string>, mode: EntryMode, host: string, control: TurnControl, active: HostJobs, tool_rounds: Option<usize> = None(), reply: Option<ConversationCache> = None(), projection: Option<RollingContext> = None()) -> i32
![
    NativeInteraction,
    ApplicationRequests,
    ApplicationEvents,
    Async,
    Clock,
    Command::start_pty<DefaultCommandSandbox>,
    Command::read_pty<DefaultCommandSandbox>,
    Command::write_pty<DefaultCommandSandbox>,
    Command::resize_pty<DefaultCommandSandbox>,
    Command::stop_pty<DefaultCommandSandbox>,
    Error<PtyError>,
    Error<TimeError>,
    Error<ResourceError>,
    Agentic,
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
    Fs::atomic_replace<LaunchRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<ReadLimitError>,
    Error<io_IOError>,
    Error<IndexError>,
    Error<BudgetExceeded>
] {
    let attempts = NativeAttempts { host, control = Some(control) };
    return terminal_scope(attempts, () => configured_run(args, mode, host, control, active, tool_rounds, reply, projection));
}

public flow configured_run(args: Array<string>, mode: EntryMode, host: string, control: TurnControl, active: HostJobs, tool_rounds: Option<usize> = None(), reply: Option<ConversationCache> = None(), projection: Option<RollingContext> = None()) -> i32
![
    NativeInteraction,
    ApplicationRequests,
    ApplicationEvents,
    Async,
    Clock,
    TerminalOperations::start, TerminalOperations::read, TerminalOperations::write,
    TerminalOperations::resize, TerminalOperations::stop, TerminalOperations::list,
    Error<PtyError>,
    Error<TimeError>,
    Error<ResourceError>,
    Agentic,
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
    Fs::atomic_replace<LaunchRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<ReadLimitError>,
    Error<io_IOError>,
    Error<IndexError>,
    Error<BudgetExceeded>
] {
    let history = NativeHistory { control = Some(control), reply };
    let attempts = NativeAttempts { host, control = Some(control) };
    let jobs = NativeJobs {};
    let guidance = ProjectInstructionFiles {};
    let output = ConsoleLines { workbench = mode == EntryMode::Workbench };
    let observations = service_bindings(history, ProjectFiles {}, guidance);
    let application = Application<
        NativeHistory,
        NativeAttempts,
        ConsoleConversationPicker,
        ConfiguredConversation<NativeHistory, NativeAttempts>
    > {
        history,
        attempts,
        picker = ConsoleConversationPicker {},
        conversation = conversation_create(history, attempts, guidance, jobs, output, control, observations, tool_rounds, match projection { Some(shared) => shared, None() => rolling_context() }),
    };
    // Bind factories in their original outer-to-inner order before composing.
    let commands = bindings(history, attempts, HostCommandRunner { control }, ConsoleCommandPreview {});
    let changes = operations(ProjectMutationFiles { control }, NativeChangeJournals {}, history, output);
    let folders = service_operations(
        NativeRecentProjects {},
        NativeProjectLaunch {},
        TerminalProjects {}
    );
    let archives = service_operations_2(
        history,
        attempts,
        ProjectArchives {},
        JsonArchiveEncoding {},
        TerminalTransfer {}
    );
    let processes = jobs_bindings(history, attempts, HostProcessControl {}, jobs, NativeOutputArchive {}, output, active);
    return (
        (
            (
                (
                    (application.run(options_parse(args), mode, control) with processes)
                    with archives
                ) with folders
            ) with changes
        ) with observations
    ) with commands;
}

effect TerminalLifetime {
    action close(value: TerminalOwnerClosed) -> TerminalOwnerClosed;
}

// The concrete composition owns tasks and live capabilities for this Host.
flow terminal_scope(
    attempts: NativeAttempts,
    body: () -> i32 ![
        NativeInteraction,
        ApplicationRequests,
        ApplicationEvents,
        Async,
        Clock,
        Command::start_pty<DefaultCommandSandbox>,
        Command::read_pty<DefaultCommandSandbox>,
        Command::write_pty<DefaultCommandSandbox>,
        Command::resize_pty<DefaultCommandSandbox>,
        Command::stop_pty<DefaultCommandSandbox>,
        Error<PtyError>,
        Error<TimeError>,
        Error<ResourceError>,
        Agentic,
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
        Fs::atomic_replace<LaunchRoot>,
        Error<StorageError>,
        Error<MemoryConflict>,
        Error<IOError>,
        Error<ReadLimitError>,
        Error<io_IOError>,
        Error<IndexError>,
        Error<BudgetExceeded>,
        TerminalOperations::start,
        TerminalOperations::read,
        TerminalOperations::write,
        TerminalOperations::resize,
        TerminalOperations::stop,
        TerminalOperations::list
    ]
) -> i32 ![
    NativeInteraction,
    ApplicationRequests,
    ApplicationEvents,
    Async,
    Clock,
    Command::start_pty<DefaultCommandSandbox>,
    Command::read_pty<DefaultCommandSandbox>,
    Command::write_pty<DefaultCommandSandbox>,
    Command::resize_pty<DefaultCommandSandbox>,
    Command::stop_pty<DefaultCommandSandbox>,
    Error<PtyError>,
    Error<TimeError>,
    Error<ResourceError>,
    Agentic,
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
    Fs::atomic_replace<LaunchRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<IOError>,
    Error<ReadLimitError>,
    Error<io_IOError>,
    Error<IndexError>,
    Error<BudgetExceeded>
] {
    return std.resource.scope(
        () => {
            let ended = handle {
                task_run(
                    (scheduler: SchedulerHandle) => {
                        let control = HostTerminalControl {};
                        let repository = NativeTerminals {};
                        let history = NativeHistory { control = None(), reply = None() };
                        let preview = ConsoleLines { workbench = false };
                        var active: Array<LiveTerminal<PtyHandle>> = [];
                        var owned: Array<TerminalId> = [];
                        let terminals = handler {
                            TerminalOperations::start(session, name, arguments, size) => {
                                let access = perform NativeInteraction::access();
                                let program = access.resolve(name);
                                let payload = fields(
                                    json_value(size),
                                    [("program", json_value(program)), ("arguments", json_value(arguments))]
                                );
                                let attempt = terminal_prepare(
                                    attempts,
                                    history,
                                    preview,
                                    session,
                                    "start_terminal",
                                    payload
                                );
                                let id = TerminalId {
                                    value = session + "-terminal-" + from_i64(attempt.input_event)
                                };
                                let record = TerminalRecord {
                                    id,
                                    session,
                                    workspace = history.load(session).workspace,
                                    program,
                                    arguments,
                                    initial_size = size
                                };
                                repository.insert(record);
                                let permitted = access.permits(program, arguments);
                                let approved = permitted && perform NativeInteraction::begin("Start terminal " + nomo.domain.wire.json([program].extend(arguments)).unwrap());
                                if approved {
                                    let process = control.start(size, program, arguments);
                                    perform NativeInteraction::end();
                                    active = active.push(LiveTerminal<PtyHandle> {
                                        id = id.value,
                                        process
                                    });
                                    owned = owned.push(id);
                                    repository.save_head(
                                        id,
                                        TerminalHead {
                                            chunks = 0,
                                            total_bytes = 0,
                                            state = TerminalState::Running
                                        }
                                    );
                                    let owner = attempts.control;
                                    match owner { Some(turn) => turn.opened_terminal(), None() => () }
                                    let collector = task_start(() => {
                                        terminal_collect(control, repository, id, process);
                                        match owner { Some(turn) => turn.collected_terminal(), None() => () }
                                    });
                                } else {
                                    if permitted { perform NativeInteraction::end(); }
                                    repository.save_head(id, TerminalHead { chunks = 0, total_bytes = 0, state = TerminalState::Interrupted });
                                }
                                let result = terminal_view(repository, active, record);
                                if permitted {
                                    terminal_complete(attempts, history, attempt, result);
                                } else {
                                    nomo.application.execution.commands.blocked(attempts, history, history, attempt, "terminal", program);
                                }
                                result
                            };
                            TerminalOperations::read(session, id, offset, maximum, wait_ms) => terminal_read(
                                repository,
                                history,
                                active,
                                session,
                                id,
                                offset,
                                maximum,
                                wait_ms
                            );
                            TerminalOperations::write(session, id, input) => {
                                let record = terminal_owned(repository, history, session, id);
                                let process = terminal_live(active, id);
                                let payload = fields(
                                    json_value(id),
                                    [("bytes", json_value(input.length))]
                                );
                                let attempt = terminal_prepare(
                                    attempts,
                                    history,
                                    preview,
                                    session,
                                    "write_terminal",
                                    payload
                                );
                                if perform NativeInteraction::begin("Send to " + id.value + " " + nomo.domain.wire.json([input]).unwrap()) {
                                    control.write(process, utf8_encode(input));
                                }
                                perform NativeInteraction::end();
                                let result = terminal_view(repository, active, record);
                                terminal_complete(attempts, history, attempt, result);
                                result
                            };
                            TerminalOperations::resize(session, id, size) => {
                                let record = terminal_owned(repository, history, session, id);
                                let process = terminal_live(active, id);
                                let payload = fields(
                                    json_value(size),
                                    [("terminal", json_value(id.value))]
                                );
                                let attempt = terminal_prepare(
                                    attempts,
                                    history,
                                    preview,
                                    session,
                                    "resize_terminal",
                                    payload
                                );
                                if perform NativeInteraction::begin("Resize terminal " + id.value) {
                                    control.resize(process, size);
                                    repository.save_size(id, size);
                                }
                                perform NativeInteraction::end();
                                let result = terminal_view(repository, active, record);
                                terminal_complete(attempts, history, attempt, result);
                                result
                            };
                            TerminalOperations::stop(session, id) => {
                                let record = terminal_owned(repository, history, session, id);
                                let process = terminal_live(active, id);
                                let attempt = terminal_prepare(
                                    attempts,
                                    history,
                                    preview,
                                    session,
                                    "stop_terminal",
                                    json_value(id.value)
                                );
                                let approved = perform NativeInteraction::begin("Stop terminal " + id.value);
                                if approved { control.stop(process); }
                                perform NativeInteraction::end();
                                // stop returns unit. Only the collector publishes the final event.
                                while approved && repository.head(id).state.running() {
                                    sleep(Duration::from_millis(10));
                                }
                                let result = terminal_view(repository, active, record);
                                terminal_complete(attempts, history, attempt, result);
                                result
                            };
                            TerminalOperations::list(session) => terminal_list(
                                repository,
                                active,
                                history.load(session).workspace
                            );
                        };
                        let status = body() with terminals;
                        return perform TerminalLifetime::close(
                            TerminalOwnerClosed {
                                status,
                                terminals = owned
                            }
                        );
                    }
                )
            } with {
                TerminalLifetime::close(value) => finish value;
            };
            terminal_owner_closed(NativeTerminals {}, ended.terminals);
            return ended.status;
        }
    );
}

public flow native_migration_run(args: Array<string>) -> i32
![
    Fs::read<MigrationRoot>,
    Memory,
    Console,
    Error<IOError>,
    Error<ReadLimitError>,
    Error<IndexError>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<io_IOError>
] {
    let report = native_state_migrate(LegacyNativePacket {}, NativeStateWriter {});
    return output(report);
}

public flow project(args: Array<string>) -> i32
![
    Fs::read<MigrationRoot>,
    Memory,
    Console,
    Error<IOError>,
    Error<ReadLimitError>,
    Error<IndexError>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<BudgetExceeded>,
    Error<io_IOError>
] {
    let destination = NativeStateWriter {};
    return output(project_state_migrate(ProjectStatePacket {}, destination, destination, NativeHistory { control = None(), reply = None() }));
}

flow output(report: MigrationReport) -> i32 ![Console, Error<io_IOError>] {
    println(
        "[MIGRATE] "
            + match encode(report, "migration report conversion failed", "migration report encoding failed") {
            Ok(value) => value,
            Err(error) => abort(error),
        }
    );
    return 0;
}

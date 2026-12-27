module nomo.adapters.cli.chat;

import std.memory.StorageError;
import nomo.domain.sessions.work.WorkPhase;
import nomo.domain.editing.LiteralEditPhase;
import nomo.domain.conversation.wire_trace;
import nomo.domain.conversation.{TraceKind, TraceRole};
import nomo.domain.sessions.chat.{ChatPhase};
import nomo.domain.sessions.work.wire_continuous;
import nomo.domain.wire.{value as json_value, fields as json_fields};
import nomo.domain.sessions.work.{CheckSlot};
import nomo.domain.sessions.work.CheckState;
import nomo.adapters.cli.checks.{Selection, show};
import nomo.adapters.filesystem.workspace.selection;
import nomo.adapters.model.continuation.{delegated, route as continuation_route};
import nomo.adapters.storage.chat.{
    LegacyChatRepository,
    RecoverableChatRepository,
    RecoverableTicket,
    chat_history_load,
    conversation,
    create,
    recoverable_chat_store_load
};
import nomo.adapters.storage.checks.inspect as checks_inspect;
import nomo.adapters.storage.edits.{edit_operation_store_inspect, history_followup_edit_store_inspect};
import nomo.adapters.storage.followup.inspect as followup_inspect;
import nomo.adapters.storage.followup_checks.inspect as followup_checks_inspect;
import nomo.adapters.storage.session_records.event_policy_load;
import nomo.adapters.storage.status.{LegacySessionStatusReader, RecoverableSessionStatusReader};
import nomo.adapters.storage.work_admission.inspect;
import nomo.adapters.storage.work_history.{LegacyWorkFacts, snapshot as work_history_snapshot};
import nomo.application.resources.{PolicyRoot, ReadOnlyRoot};
import nomo.application.sessions.chat.{finish, open, reserve_loaded};
import nomo.application.sessions.ports.Entry;
import nomo.bootstrap.harness.{read_tool_chat_run_private_turn, run_with_history};
import nomo.bootstrap.work.{run, run_after_followup, run_turn};
import nomo.domain.conversation.TraceEvent;
import nomo.domain.editing.LiteralEditRecord;
import nomo.domain.harness.loop.candidate_error;
import nomo.domain.harness.read.question_error;
import nomo.domain.sessions.chat.policy as chat_policy;
import nomo.domain.sessions.work.{BudgetFacts, ContinuousWorkEntry};
import nomo.domain.text.within;
import nomo.domain.wire.ascii_json_with;
import std.agent.message.Message;
import std.effects.Fs;
import std.fs.IOError as fs_IOError;
import std.io.{IOError, println};
import std.json.{JsonValue, stringify};
import std.text.{ends_with, from_i32};

// Each entry requires an independently selected current read root and grant.
// Saved conversation is untrusted context; a running reservation never resumes.
public flow read_session_run(args: Array<string>) -> i32 ![
    Console,
    Memory,
    Fs::read<ReadOnlyRoot>,
    Fs::list<ReadOnlyRoot>,
    Fs::stat<ReadOnlyRoot>,
    Error<StorageError>,
    Error<IndexError>,
    Error<IOError>,
    Error<fs_IOError>,
    Error<BudgetExceeded>
] {
    let natural = args.len() == 6 && args[5] == "--natural-work";
    if (args.len() != 5 && !natural) || (args[0] != "new" && args[0] != "continue") || args[1] != "--allow"
        || args[3] != "--once" {
        println("REFUSED expected new|continue --allow FILE[,FILE...] --once QUESTION");
        return 1;
    }
    if !within(args[2], 195) {
        println("REFUSED allowlist too long");
        return 1;
    }
    let scope = match selection(args[2]) {
        Ok(value) => value,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let allowed = scope.files;
    let paths = candidate_error(allowed);
    if paths != "" {
        println("REFUSED " + paths);
        return 1;
    }
    let request = args[4];
    let question = question_error(request);
    if question != "" {
        println("REFUSED " + question);
        return 1;
    }
    let reader = LegacyWorkFacts {};
    let facts = match reader.snapshot() {
        Ok(value) => value,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let work_facts = facts.first;
    let followup_facts = facts.followup;
    let work_calls = facts.calls;
    let work_generation = facts.generation;
    let repository = LegacyChatRepository {};
    let current = match open<Entry, LegacyChatRepository>(repository, args[0] == "new") {
        Ok(value) => value,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let reservation = match reserve_loaded<Entry, LegacyChatRepository>(repository, current, request) {
        Ok(value) => value,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let reserved = reservation.reserved;
    let running = reserved.value;
    println("RESERVED chat turn; interruption leaves it unresolved and will not retry.");
    println("A final answer is provisional until SAVED confirms durable history.");
    let result = if natural {
        run(request, allowed, running.invocation, [], work_facts, followup_facts, [], scope.page, scope.more)
    } else {
        match work_facts {
            Some(value) => match followup_facts {
                Some(second) => {
                    let reservation = chat_policy(running.format).pending_reservation(running.phase);
                    let budget = BudgetFacts {
                        work_calls,
                        work_generation,
                        chat_used_calls = running.invocation.usage.calls,
                        chat_used_generation = running.invocation.usage.tokens,
                        chat_reserved_calls = reservation.calls,
                        chat_reserved_generation = reservation.generation
                    };
                    run_after_followup(request, allowed, running.invocation, value, second, [], [], budget)
                }
                None() => run_turn(request, allowed, running.invocation, value, []),
            },
            None() => read_tool_chat_run_private_turn(request, allowed, running.invocation),
        }
    };
    match finish<Entry, LegacyChatRepository>(repository, reserved, result) {
        Ok(_) => (),
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    }
    let completed = match result.completed {
        Some(item) => item,
        None() => {
            println("REFUSED completed event batch missing");
            return 1;
        }
    };
    println("SAVED chat history; prior data is not a grant or workspace identity.");
    let can_continue = chat_policy(running.format).continuation_rule(result.state.admitted);
    let route = if natural {
        continuation_route(
            completed.answer,
            allowed,
            work_facts != None(),
            can_continue,
            scope.page,
            scope.more
        )
    } else {
        delegated(completed.answer, can_continue)
    };
    if route != "" {
        println(route);
    }
    return 0;
}

// Status is recorded data only. It performs no model or workspace action.
public flow read_session_status(args: Array<string>) -> i32 ![
    Console,
    Memory,
    Error<StorageError>,
    Error<IndexError>,
    Error<IOError>,
    Error<BudgetExceeded>
] {
    let outputs = args.len() == 1 && args[0] == "--outputs";
    if args.len() != 0 && !outputs {
        println("REFUSED status accepts only --outputs");
        return 1;
    }
    let snapshot = match (LegacySessionStatusReader {}).snapshot() {
        Ok(value) => value,
        Err(error) => {
            if error == "SESSION missing" {
                println(error);
            } else {
                println("REFUSED " + error);
            }
            return 1;
        }
    };
    let entry = snapshot.chat;
    let saved = entry.value;
    println("SESSION " + saved.phase.wire() + " turns=" + from_i32(saved.invocation.admitted));
    if entry.schema == 1 {
        println("EVENTS unavailable for legacy history");
    }
    else {
        if entry.pending {
            println("EVENTS pending; chat turn not committed, do not retry");
        }
        else if entry.schema == 2 {
            println("EVENTS recorded turns=" + from_i32(saved.invocation.admitted) + "; free text redacted");
        }
        else {
            println(
                "EVENTS recorded turns=" + from_i32(saved.invocation.admitted)
                    + "; free text redacted, atomically stored with chat"
            );
        }
        @limits([Iterations(48)]) for event in entry.events {
            println(
                "EVENT " + event.role.wire() + " " + event.kind.wire() + " " + event.name + " "
                    + event.text
            );
        }
    }
    let reservation = chat_policy(saved.format).pending_reservation(saved.phase);
    let pending_calls = reservation.calls;
    let pending_generation = reservation.generation;
    println(
        "CHAT BUDGET used_calls=" + from_i32(saved.invocation.usage.calls) + " used_generation="
            + from_i32(saved.invocation.usage.tokens) + " reserved_calls=" + from_i32(pending_calls)
            + " reserved_generation=" + from_i32(pending_generation)
    );
    let work = snapshot.work;
    match work {
        Some(value) => {
            println("WORK " + value.phase.wire() + " id=" + value.id + " path=" + value.path);
            println(
                "WORK BUDGET reserved_calls=" + from_i32(value.reserved.calls) + " reserved_generation="
                    + from_i32(value.reserved.generation)
            );
            match value.settled {
                Some(spent) => println(
                    "WORK BUDGET settled_calls=" + from_i32(spent.read.calls + spent.edit.calls)
                        + " settled_generation=" + from_i32(
                        spent.read.tokens
                            + spent.edit.tokens
                    )
                ),
                None() => (),
            }
            match snapshot.work_edit {
                Some(item) => println(
                    "EDIT "
                        + item.phase.wire()
                ),
                None() => println("EDIT no recorded intent; missing data does not prove no effect"),
            }
        }
        None() => (),
    }
    let check = snapshot.check;
    match check {
        Some(value) => if value.phase.is_complete() {
            println("CHECK complete result=" + value.phase.wire_outcome() + " exit=" + value.phase.wire_exit());
        }
        else {
            println("CHECK " + value.phase.wire() + "; no automatic retry or inferred outcome");
        },
        None() => (),
    }
    let followup = snapshot.followup;
    match followup {
        Some(value) => {
            println("FOLLOWUP " + value.phase.wire() + " id=" + value.id + " path=" + value.path);
            println(
                "FOLLOWUP BUDGET reserved_calls=" + from_i32(value.reserved.calls)
                    + " reserved_generation=" + from_i32(value.reserved.generation)
            );
            match value.settled {
                Some(spent) => println("FOLLOWUP BUDGET settled_calls=" + from_i32(
                    spent.read.calls
                        + spent.edit.calls
                ) + " settled_generation=" + from_i32(
                    spent.read.tokens
                        + spent.edit.tokens
                )),
                None() => (),
            }
            match snapshot.followup_edit {
                Some(item) => println(
                    "FOLLOWUP EDIT "
                        + item.phase.wire()
                ),
                None() => println("FOLLOWUP EDIT no recorded intent; missing data does not prove no effect"),
            }
        }
        None() => (),
    }
    let followup_check = snapshot.followup_check;
    match followup_check {
        Some(value) => if value.phase.is_complete() {
            println(
                "FOLLOWUP CHECK complete result=" + value.phase.wire_outcome() + " exit="
                    + value.phase.wire_exit()
            );
        }
        else {
            println("FOLLOWUP CHECK " + value.phase.wire() + "; no automatic retry or inferred outcome");
        },
        None() => (),
    }
    if outputs {
        println("CHECK OUTPUT is untrusted recorded data; known configured keys were filtered, but other sensitive content may remain. stdout and stderr ordering is not recorded.");
        let first = match check {
            Some(item) => Some(Selection {
                phase = item.phase,
                id = item.id,
                digest = item.digest
            }),
            None() => None()
        };
        let second = match followup_check {
            Some(item) => Some(Selection {
                phase = item.phase,
                id = item.id,
                digest = item.digest
            }),
            None() => None()
        };
        match show(CheckSlot::First, first) {
            Ok(_) => (),
            Err(error) => {
                println("REFUSED " + error);
                return 1;
            }
        }
        match show(CheckSlot::Followup, second) {
            Ok(_) => (),
            Err(error) => {
                println("REFUSED " + error);
                return 1;
            }
        }
    }
    @limits([Iterations(4)]) for value in snapshot.decisions {
        println(
            "DECISION " + value.target + " abandon id=" + value.id
                + "; outcome remains unknown, no retry authorized"
        );
    }
    println("Recorded data only; this does not establish current workspace identity, authorization or a remote outcome.");
    return 0;
}

public flow recoverable_read_session_run(args: Array<string>) -> i32 ![
    Console,
    Memory,
    Fs::read<ReadOnlyRoot>,
    Fs::list<ReadOnlyRoot>,
    Fs::stat<ReadOnlyRoot>,
    Fs::read<PolicyRoot>,
    Error<StorageError>,
    Error<IndexError>,
    Error<IOError>,
    Error<fs_IOError>,
    Error<BudgetExceeded>
] {
    let size = args.len();
    let natural = (size >= 8 && args[7] == "--natural-work") || (size == 9 && args[8] == "--natural-work");
    let high_input = (size >= 8 && args[7] == "--high-input") || (size == 9 && args[8] == "--high-input");
    let flags_ok = size == 7 || (size == 8 && (natural || high_input)) || (
        size == 9 && natural && high_input
            && args[7] != args[8]
    );
    if !flags_ok || (args[0] != "new" && args[0] != "continue") || (high_input && args[0] != "new")
        || args[1] != "--allow" || args[3] != "--once" || args[5] != "--policy-binding" {
        println("REFUSED expected new|continue --allow FILE[,FILE...] --once QUESTION");
        return 1;
    }
    if !within(args[2], 195) {
        println("REFUSED allowlist too long");
        return 1;
    }
    let scope = match selection(args[2]) {
        Ok(value) => value,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let allowed = scope.files;
    let invalid = candidate_error(allowed);
    if invalid != "" || question_error(args[4]) != "" {
        println("REFUSED invalid read request");
        return 1;
    }
    let policy = match event_policy_load() {
        Ok(item) => item,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    match chat_history_load() {
        Ok(None()) => (),
        Ok(Some(_)) => {
            println("REFUSED legacy session cannot be migrated automatically");
            return 1;
        }
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    }
    match inspect() {
        Ok(None()) => (),
        _ => {
            println("REFUSED work record exists or is invalid");
            return 1;
        }
    }
    match followup_inspect() {
        Ok(None()) => (),
        _ => {
            println("REFUSED followup record exists or is invalid");
            return 1;
        }
    }
    match checks_inspect() {
        Ok(None()) => (),
        _ => {
            println("REFUSED check record exists or is invalid");
            return 1;
        }
    }
    match followup_checks_inspect() {
        Ok(None()) => (),
        _ => {
            println("REFUSED followup check exists or is invalid");
            return 1;
        }
    }
    let binding = args[6];
    let repository = RecoverableChatRepository {
        redaction = policy,
        binding,
        high_input
    };
    let current = match open<RecoverableTicket, RecoverableChatRepository>(repository, args[0] == "new") {
        Ok(value) => value,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let facts = match work_history_snapshot(policy, binding) {
        Ok(item) => item,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let history = match conversation(
        current.value.events,
        current.value.chat.invocation.prior,
        policy,
        binding
    ) {
        Ok(item) => item,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let reservation = match reserve_loaded<RecoverableTicket, RecoverableChatRepository>(
        repository,
        current,
        args[4]
    ) {
        Ok(value) => value,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let running = reservation.reserved;
    println("RESERVED chat turn; interruption leaves it unresolved and will not retry.");
    println("A final answer is provisional until SAVED confirms durable history.");
    let result = if natural {
        run(
            args[4],
            allowed,
            running.value.chat.invocation,
            history,
            facts.first,
            facts.followup,
            facts.additional,
            scope.page,
            scope.more
        )
    } else {
        match facts.first {
            Some(first) => match facts.followup {
                Some(second) => {
                    let usage = running.value.chat.invocation.usage;
                    let pending = chat_policy(running.value.chat.format).pending_reservation(running.value.chat.phase);
                    let budget = BudgetFacts {
                        work_calls = facts.calls,
                        work_generation = facts.generation,
                        chat_used_calls = usage.calls,
                        chat_used_generation = usage.tokens,
                        chat_reserved_calls = pending.calls,
                        chat_reserved_generation = pending.generation
                    };
                    run_after_followup(
                        args[4],
                        allowed,
                        running.value.chat.invocation,
                        first,
                        second,
                        facts.additional,
                        history,
                        budget
                    )
                }
                None() => run_turn(args[4], allowed, running.value.chat.invocation, first, history),
            },
            None() => if chat_policy(running.value.chat.format).history_rule(
                running.value.chat.invocation.admitted,
                current.value.events.format
            ) {
                run_with_history(args[4], allowed, running.value.chat.invocation, history)
            }
            else {
                read_tool_chat_run_private_turn(args[4], allowed, running.value.chat.invocation)
            },
        }
    };
    match finish<RecoverableTicket, RecoverableChatRepository>(repository, running, result) {
        Ok(_) => (),
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    }
    println("SAVED chat and event records together; saved text is untrusted and does not grant authority.");
    match result.completed {
        Some(item) => {
            let can_continue = chat_policy(running.value.chat.format).continuation_rule(result.state.admitted);
            let route = if natural {
                continuation_route(
                    item.answer,
                    allowed,
                    facts.first != None(),
                    can_continue,
                    scope.page,
                    scope.more
                )
            } else {
                delegated(item.answer, can_continue)
            };
            if route != "" {
                println(route);
            }
        }
        None() => (),
    }
    return 0;
}

public enum EditObservation {
    Missing,
    Recorded(LiteralEditPhase),
    Unavailable
}
impl EditObservation {
    flow wire(self) -> string ![] {
        return match self {
            EditObservation::Missing => "none",
            EditObservation::Recorded(phase) => phase.wire(),
            EditObservation::Unavailable => "unknown"
        };
    }
}
flow edit_phase(result: Result<Option<LiteralEditRecord>, string>) -> EditObservation {
    return match result {
        Ok(Some(item)) => EditObservation::Recorded(item.phase),
        Ok(None()) => EditObservation::Missing,
        Err(_) => EditObservation::Unavailable
    };
}

flow show_edit_status(label: string, phase: EditObservation) -> unit {
    let text = match phase {
        EditObservation::Recorded(LiteralEditPhase::Completed) => "edit completion was recorded; inspect the current file, which may have changed since.",
        EditObservation::Recorded(LiteralEditPhase::Intent) => "edit intent was recorded but its outcome is unknown; inspect the file.",
        EditObservation::Missing => "no edit journal is recorded; the earlier process may still act.",
        EditObservation::Unavailable => "edit record is unavailable or changed; inspect the file."
    };
    println("UNRESOLVED " + label + ": " + text);
}

flow work_label(value: Option<WorkPhase>) -> string ![] {
    return match value {
        Some(phase) => phase.wire(),
        None() => "none"
    };
}

flow check_label(value: Option<CheckState>) -> string ![] {
    return match value {
        Some(phase) => phase.wire(),
        None() => "none"
    };
}

public type View = {
    format: i32,
    encoding: string,
    phase: nomo.domain.sessions.chat.ChatPhase,
    turns: i32,
    first_count: usize,
    used_calls: i32,
    used_tokens: i32,
    used_tools: i32,
    used_scan: i32,
    reserved_calls: i32,
    reserved_tokens: i32,
    events: Array<TraceEvent>,
    work_phase: Option<WorkPhase>,
    work_edit_phase: EditObservation,
    work_reserved_calls: i32,
    work_reserved_tokens: i32,
    work_settled_calls: i32,
    work_settled_tokens: i32,
    work_events: Array<TraceEvent>,
    check_phase: Option<CheckState>,
    check_id: string,
    check_digest: string,
    check_stdout: string,
    check_stderr: string,
    check_stdout_truncated: bool,
    check_stderr_truncated: bool,
    check_stdout_omitted: bool,
    check_stderr_omitted: bool,
    followup_phase: Option<WorkPhase>,
    followup_edit_phase: EditObservation,
    followup_reserved_calls: i32,
    followup_reserved_tokens: i32,
    followup_settled_calls: i32,
    followup_settled_tokens: i32,
    followup_events: Array<TraceEvent>,
    followup_check_phase: Option<CheckState>,
    followup_check_id: string,
    followup_check_digest: string,
    followup_check_stdout: string,
    followup_check_stderr: string,
    followup_check_stdout_truncated: bool,
    followup_check_stderr_truncated: bool,
    followup_check_stdout_omitted: bool,
    followup_check_stderr_omitted: bool,
    additional_work: Array<ContinuousWorkEntry>
};

public flow recoverable_read_session_status(args: Array<string>) -> i32 ![
    Console,
    Memory,
    Fs::read<PolicyRoot>,
    Error<StorageError>,
    Error<IndexError>,
    Error<IOError>,
    Error<fs_IOError>,
    Error<BudgetExceeded>
] {
    let high_input = args.len() == 4 && args[2] == "--initialize" && args[3] == "--high-input";
    let initialize = (args.len() == 3 && args[2] == "--initialize") || high_input;
    if (args.len() != 2 && !initialize) || args[0] != "--policy-binding" {
        println("REFUSED recoverable status requires policy binding");
        return 1;
    }
    let policy = match event_policy_load() {
        Ok(item) => item,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    match chat_history_load() {
        Ok(None()) => (),
        _ => {
            println("REFUSED legacy or invalid session data");
            return 1;
        }
    }
    if initialize {
        match recoverable_chat_store_load(policy, args[1]) {
            Ok(None()) => (),
            Ok(Some(_)) => {
                println("REFUSED session already exists");
                return 1;
            }
            Err(error) => {
                println("REFUSED " + error);
                return 1;
            }
        }
        return match create(policy, args[1], high_input) {
            Ok(_) => {
                println("SESSION INITIALIZED");
                0
            }
            Err(error) => {
                println("REFUSED " + error);
                1
            }
        };
    }
    let snapshot = match (RecoverableSessionStatusReader {
        redaction = policy,
        binding = args[1]
    }).snapshot() {
        Ok(value) => value,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    let saved = snapshot.chat;
    let work = snapshot.work;
    let check = snapshot.check;
    let followup = snapshot.followup;
    let followup_check = snapshot.followup_check;
    let extra = snapshot.additional;
    var additional: Array<ContinuousWorkEntry> = [];
    match extra {
        Some(item) => {
            additional = item.value.history.push(item.value.current);
        }
        None() => (),
    }
    var chat_reservations: i32 = 0;
    var native_configured: i32 = 0;
    var legacy_native_unknown = false;
    @limits([Iterations(4096)]) for event in saved.value.events.events {
        if event.role == TraceRole::System && event.kind == TraceKind::NativeBudget && (
            event.name == "chat"
                || event.name == "chat-large" || event.name == "chat-resilient"
                || event.name == "chat-high-input"
                || event.name == "chat-full"
        ) {
            chat_reservations = chat_reservations + 1;
            native_configured = native_configured + if event.name == "chat-full" {
                6291456
            } else {
                if event.name == "chat-resilient" || event.name == "chat-high-input" {
                    3786432
                } else {
                    if event.name == "chat-large" {
                        3048576
                    } else {
                        1179648
                    }
                }
            };
        }
    }
    let completed_new = if saved.value.chat.phase == ChatPhase::Running && chat_reservations > 0 {
        chat_reservations - 1
    } else {
        chat_reservations
    };
    if saved.value.chat.invocation.admitted > completed_new {
        legacy_native_unknown = true;
    }
    match work {
        Some(item) => if item.value.work.format >= 4 {
            native_configured = native_configured + if item.value.work.format == 10 {
                7340032
            } else {
                if item.value.work.format == 9 {
                    6000000
                } else {
                    if item.value.work.format == 7 || item.value.work.format == 8 {
                        2811008
                    } else {
                        if item.value.work.format == 6 {
                            2073152
                        } else {
                            1335296
                        }
                    }
                }
            };
        } else {
            legacy_native_unknown = true;
        },
        None() => (),
    }
    match followup {
        Some(item) => if item.value.work.format >= 4 {
            native_configured = native_configured + if item.value.work.format == 10 {
                7340032
            } else {
                if item.value.work.format == 9 {
                    6000000
                } else {
                    if item.value.work.format == 7 || item.value.work.format == 8 {
                        2811008
                    } else {
                        if item.value.work.format == 6 {
                            2073152
                        } else {
                            1335296
                        }
                    }
                }
            };
        } else {
            legacy_native_unknown = true;
        },
        None() => (),
    }
    @limits([Iterations(48)]) for item in additional {
        if item.result.phase.wire_source() == "high-input-v2"
            || ends_with(item.result.phase.wire_source(), "-high-input-v2") {
            native_configured = native_configured + 7340032;
        } else {
            if item.result.phase.wire_source() == "high-input-v1"
                || ends_with(item.result.phase.wire_source(), "-high-input") {
                native_configured = native_configured + 6000000;
            } else {
                if ends_with(item.result.phase.wire_source(), "-v5")
                    || ends_with(item.result.phase.wire_source(), "-v4") {
                    native_configured = native_configured + 2811008;
                } else {
                    if ends_with(item.result.phase.wire_source(), "-v3") {
                        native_configured = native_configured + 2073152;
                    } else {
                        if item.result.phase.wire_source() == "v2"
                            || ends_with(item.result.phase.wire_source(), "-v2") {
                            native_configured = native_configured + 1335296;
                        } else {
                            legacy_native_unknown = true;
                        }
                    }
                }
            }
        }
    }
    println(
        "NATIVE configured cumulative reservation=" + from_i32(native_configured)
            + "; actual provider usage unknown; legacy native budget " + if legacy_native_unknown {
            "unknown"
        } else {
            "not present"
        }
    );
    @limits([Iterations(48)]) for item in additional {
        println(
            "ADDITIONAL WORK " + item.core.id + " phase=" + item.result.phase.wire() + " edit="
                + item.edit.wire()
                + " check=" + item.check.phase.wire() + " settled_calls=" + from_i32(item.result.calls)
                + " settled_generation=" + from_i32(item.result.generation)
                + if item.result.phase.is_running() || item.result.phase.is_abandoned() {
                if item.result.phase.wire_source() == "wide-v5"
                    || item.result.phase.wire_source() == "wide-v4" {
                    " reserved_calls=7 reserved_generation=286720"
                } else {
                    if item.result.phase.wire_source() == "high-input-v2" {
                        " reserved_calls=7 reserved_generation=917504"
                    } else {
                        if item.result.phase.wire_source() == "wide-v3"
                            || item.result.phase.wire_source() == "high-input-v1" {
                            " reserved_calls=7 reserved_generation=188416"
                        } else {
                            if item.result.phase.wire_source() == "wide"
                                || item.result.phase.wire_source() == "wide-v2" {
                                " reserved_calls=7 reserved_generation=61440"
                            } else {
                                " reserved_calls=7 reserved_generation=51200"
                            }
                        }
                    }
                }
            } else {
                " reserved_calls=0 reserved_generation=0"
            }
        );
        if item.check.phase == CheckState::Abandoned {
            println("ABANDONED CHECK: outcome unknown; inspect the workspace before further action.");
        }
    }
    var followup_phase: Option<WorkPhase> = None();
    var followup_edit_phase = EditObservation::Missing;
    var followup_reserved_calls: i32 = 0;
    var followup_reserved_tokens: i32 = 0;
    var followup_settled_calls: i32 = 0;
    var followup_settled_tokens: i32 = 0;
    var followup_events: Array<TraceEvent> = [];
    match followup {
        Some(item) => {
            followup_phase = Some(item.value.work.phase);
            followup_reserved_calls = item.value.work.reserved.calls;
            followup_reserved_tokens = item.value.work.reserved.generation;
            let selected = item.value.work;
            followup_edit_phase = edit_phase(
                history_followup_edit_store_inspect(selected.id, selected.workspace, selected.path)
            );
            followup_events = item.value.events.events;
            match item.value.work.settled {
                Some(spent) => {
                    followup_settled_calls = spent.read.calls + spent.edit.calls;
                    followup_settled_tokens = spent.read.tokens + spent.edit.tokens;
                }
                None() => (),
            }
            println(
                "RECORDED FOLLOWUP " + work_label(followup_phase)
                    + "; selected facts only, no replay or root identity implied."
            );
        }
        None() => (),
    }
    var followup_check_phase: Option<CheckState> = None();
    var followup_check_id = "";
    var followup_check_digest = "";
    var followup_check_stdout = "";
    var followup_check_stderr = "";
    var followup_check_stdout_truncated = false;
    var followup_check_stderr_truncated = false;
    var followup_check_stdout_omitted = false;
    var followup_check_stderr_omitted = false;
    match followup_check {
        Some(item) => {
            followup_check_phase = Some(item.value.check.phase);
            followup_check_id = item.value.check.id;
            followup_check_digest = item.value.check.digest;
            followup_check_stdout = item.value.stdout;
            followup_check_stderr = item.value.stderr;
            followup_check_stdout_truncated = item.value.stdout_truncated;
            followup_check_stderr_truncated = item.value.stderr_truncated;
            followup_check_stdout_omitted = followup_check_stdout_truncated && followup_check_stdout == "\"\"";
            followup_check_stderr_omitted = followup_check_stderr_truncated && followup_check_stderr == "\"\"";
            if followup_check_stdout_omitted || followup_check_stderr_omitted {
                println("FOLLOWUP CHECK OUTPUT omitted because capture or transfer limits were exceeded; inspect or rerun only under a new explicitly authorized operation.");
            }
            println(
                "RECORDED FOLLOWUP CHECK " + check_label(followup_check_phase)
                    + "; an interrupted check is not replayed."
            );
        }
        None() => (),
    }
    var check_phase: Option<CheckState> = None();
    var check_id = "";
    var check_digest = "";
    var check_stdout = "";
    var check_stderr = "";
    var check_stdout_truncated = false;
    var check_stderr_truncated = false;
    var check_stdout_omitted = false;
    var check_stderr_omitted = false;
    match check {
        Some(item) => {
            check_phase = Some(item.value.check.phase);
            check_id = item.value.check.id;
            check_digest = item.value.check.digest;
            check_stdout = item.value.stdout;
            check_stderr = item.value.stderr;
            check_stdout_truncated = item.value.stdout_truncated;
            check_stderr_truncated = item.value.stderr_truncated;
            check_stdout_omitted = check_stdout_truncated && check_stdout == "\"\"";
            check_stderr_omitted = check_stderr_truncated && check_stderr == "\"\"";
            if check_stdout_omitted || check_stderr_omitted {
                println("CHECK OUTPUT omitted because capture or transfer limits were exceeded; inspect or rerun only under a new explicitly authorized operation.");
            }
            println("RECORDED CHECK " + check_label(check_phase) + "; an interrupted check is not replayed.");
        }
        None() => (),
    }
    var work_phase: Option<WorkPhase> = None();
    var work_edit_phase = EditObservation::Missing;
    var work_reserved_calls: i32 = 0;
    var work_reserved_tokens: i32 = 0;
    var work_settled_calls: i32 = 0;
    var work_settled_tokens: i32 = 0;
    var work_events: Array<TraceEvent> = [];
    match work {
        Some(item) => {
            work_phase = Some(item.value.work.phase);
            work_reserved_calls = item.value.work.reserved.calls;
            let selected = item.value.work;
            work_edit_phase = edit_phase(
                edit_operation_store_inspect(selected.id, selected.workspace, selected.path)
            );
            work_reserved_tokens = item.value.work.reserved.generation;
            work_events = item.value.events.events;
            match item.value.work.settled {
                Some(spent) => {
                    work_settled_calls = spent.read.calls + spent.edit.calls;
                    work_settled_tokens = spent.read.tokens + spent.edit.tokens;
                }
                None() => (),
            }
            println(
                "RECORDED WORK " + work_label(work_phase)
                    + "; selected facts only, no replay or root identity implied."
            );
        }
        None() => (),
    }
    let used = saved.value.chat.invocation.usage;
    let pending = saved.value.chat.phase == ChatPhase::Running;
    if pending {
        println("UNRESOLVED CHAT: the turn was reserved; its outcome and process termination are not established. Do not repeat it.");
    }
    if work_phase == Some(WorkPhase::Running) {
        show_edit_status("WORK", work_edit_phase);
    }
    if work_phase == Some(WorkPhase::Abandoned) {
        println("ABANDONED WORK: user chose to continue; the prior effect remains unknown and its full reservation is retained.");
    }
    if followup_phase == Some(WorkPhase::Running) {
        show_edit_status("FOLLOWUP", followup_edit_phase);
    }
    if check_phase == Some(CheckState::Abandoned) || followup_check_phase == Some(CheckState::Abandoned) {
        println("ABANDONED CHECK: outcome unknown; inspect the workspace before further action.");
    }
    if check_phase == Some(CheckState::Planned) {
        println("UNRESOLVED CHECK: no start was recorded at this snapshot; the earlier process may still act. Do not rerun automatically.");
    }
    else if check_phase == Some(CheckState::Running) {
        println("UNRESOLVED CHECK: start was recorded but completion is unknown. Do not rerun automatically.");
    }
    if followup_check_phase == Some(CheckState::Planned) {
        println("UNRESOLVED FOLLOWUP CHECK: no start was recorded at this snapshot; the earlier process may still act. Do not rerun automatically.");
    }
    else if followup_check_phase == Some(CheckState::Running) {
        println("UNRESOLVED FOLLOWUP CHECK: start was recorded but completion is unknown. Do not rerun automatically.");
    }
    if pending || work_phase == Some(WorkPhase::Running) || followup_phase == Some(WorkPhase::Running)
        || check_phase == Some(CheckState::Planned)
        || check_phase == Some(CheckState::Running) || followup_check_phase == Some(CheckState::Planned)
        || followup_check_phase == Some(CheckState::Running) {
        println("Before starting a separate session, ensure the earlier invocation has stopped and inspect the workspace. Use session-chat --new or session-id start with selected roots; a new session does not resolve this one and requires fresh approval.");
    }
    let pending_budget = chat_policy(saved.value.chat.format).pending_reservation(saved.value.chat.phase);
    let view = View {
        format = 1,
        encoding = saved.value.encoding,
        phase = saved.value.chat.phase,
        turns = saved.value.events.turns,
        first_count = saved.value.events.first_count,
        used_calls = used.calls,
        used_tokens = used.tokens,
        used_tools = used.tools,
        used_scan = used.scan,
        reserved_calls = pending_budget.calls,
        reserved_tokens = pending_budget.generation,
        events = saved.value.events.events,
        work_phase,
        work_edit_phase,
        work_reserved_calls,
        work_reserved_tokens,
        work_settled_calls,
        work_settled_tokens,
        work_events,
        check_phase,
        check_id,
        check_digest,
        check_stdout,
        check_stderr,
        check_stdout_truncated,
        check_stderr_truncated,
        check_stdout_omitted,
        check_stderr_omitted,
        followup_phase,
        followup_edit_phase,
        followup_reserved_calls,
        followup_reserved_tokens,
        followup_settled_calls,
        followup_settled_tokens,
        followup_events,
        followup_check_phase,
        followup_check_id,
        followup_check_digest,
        followup_check_stdout,
        followup_check_stderr,
        followup_check_stdout_truncated,
        followup_check_stderr_truncated,
        followup_check_stdout_omitted,
        followup_check_stderr_omitted,
        additional_work = additional
    };
    let value = view.wire();
    let raw = match stringify(value) {
        Ok(item) => item,
        Err(_) => {
            println("REFUSED event view encoding");
            return 1;
        }
    };
    let output = match ascii_json_with(
        raw,
        134217728,
        268435456,
        "event view exceeds bound",
        "event view exceeds display bound"
    ) {
        Ok(item) => item,
        Err(error) => {
            println("REFUSED " + error);
            return 1;
        }
    };
    println("EVENT VIEW untrusted; known literal filtering is incomplete. Text values are JSON strings encoded within the outer JSON.");
    println("EVENT VIEW " + output);
    return 0;
}

impl View {
    flow wire(self) -> JsonValue ![] {
        let check = match self.check_phase {
            Some(value) => value,
            None() => CheckState::NotRequested
        };
        let followup_check = match self.followup_check_phase {
            Some(value) => value,
            None() => CheckState::NotRequested
        };
        return json_fields(
            json_value(self),
            [
                ("phase", JsonValue::String(self.phase.wire())),
                ("events", JsonValue::Array(self.events.iter().map(event => wire_trace(event)).collect())),
                ("work_phase", JsonValue::String(work_label(self.work_phase))),
                ("work_edit_phase", JsonValue::String(self.work_edit_phase.wire())),
                ("work_events", JsonValue::Array(self.work_events.iter().map(event => wire_trace(event)).collect())),
                ("check_phase", JsonValue::String(check_label(self.check_phase))),
                ("check_outcome", JsonValue::String(check.wire_outcome())),
                ("check_exit", JsonValue::String(check.wire_exit())),
                ("followup_phase", JsonValue::String(work_label(self.followup_phase))),
                ("followup_edit_phase", JsonValue::String(self.followup_edit_phase.wire())),
                ("followup_events", JsonValue::Array(self.followup_events.iter().map(event => wire_trace(event)).collect())),
                ("followup_check_phase", JsonValue::String(check_label(self.followup_check_phase))),
                ("followup_check_outcome", JsonValue::String(followup_check.wire_outcome())),
                ("followup_check_exit", JsonValue::String(followup_check.wire_exit())),
                ("additional_work", JsonValue::Array(self.additional_work.iter().map(item => wire_continuous(item)).collect()))
            ]
        );
    }
}

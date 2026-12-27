module nomo.adapters.tui.runtime.loop;

import std.memory.{MemoryConflict, StorageError};
import nomo.adapters.tui.core.ports.Action;
import nomo.adapters.tui.runtime.ports.AppearanceSource;
import nomo.adapters.tui.components.approval.ApprovalCoordinator;
import std.task.Async;
import nomo.adapters.tui.runtime.ports.ClipboardSink;
import std.effects.Clock;
import std.effects.Command;
import nomo.adapters.tui.components.composer.Composer;
import nomo.adapters.tui.components.composer.ComposerLayout;
import nomo.application.conversation.ports.ConversationCatalog;
import nomo.application.conversation.ports.ConversationReader;
import nomo.adapters.tui.runtime.ports.DiagnosticSink;
import nomo.adapters.tui.core.ports.Draft;
import nomo.adapters.tui.components.composer.DraftEdits;
import nomo.adapters.tui.core.ports.DraftRepository;
import nomo.adapters.tui.components.composer.DraftSurface;
import nomo.adapters.tui.render.canvas.Point;
import std.runtime.time.Duration;
import nomo.adapters.tui.components.composer.EditGroup;
import nomo.adapters.tui.core.ports.Event;
import nomo.adapters.tui.runtime.presenter.FrameRequest;
import std.effects.Fs;
import nomo.adapters.tui.runtime.ports.GraphKey;
import nomo.adapters.tui.runtime.ports.GraphRender;
import nomo.adapters.tui.core.ports.InputMode;
import nomo.adapters.tui.runtime.workers.InputReader;
import nomo.adapters.tui.runtime.workers.InputSlot;
import std.terminal.KeyCode;
import std.terminal.KeyKind;
import std.terminal.KeyModifier;
import nomo.application.resources.LaunchRoot;
import nomo.adapters.tui.core.ports.MessageOutbox;
import nomo.adapters.tui.core.ports.ModelPreferences;
import nomo.adapters.tui.core.ports.ModelTransfer;
import nomo.adapters.tui.core.ports.Pane;
import nomo.adapters.tui.core.ports.Picker;
import nomo.adapters.tui.runtime.ports.PresentationJobs;
import nomo.adapters.tui.runtime.presenter.Presenter;
import nomo.adapters.tui.core.ports.Progress;
import nomo.application.workspace.ports.ProjectFileSource;
import nomo.application.resources.ProjectRoot;
import nomo.adapters.tui.runtime.ports.ReadEarlier;
import nomo.domain.commands.Command as Request;
import nomo.adapters.tui.core.ports.ScheduledQueue;
import nomo.adapters.tui.render.canvas.Screen;
import nomo.adapters.tui.components.selection.Selection;
import nomo.adapters.tui.core.ports.Session;
import nomo.adapters.tui.core.session.SessionDeck;
import nomo.adapters.tui.core.ports.SessionStart;
import nomo.adapters.tui.runtime.workers.SessionWorkers;
import nomo.application.signal.Signal;
import nomo.adapters.tui.render.canvas.Size;
import std.effects.Terminal;
import nomo.adapters.tui.runtime.ports.TerminalDevices;
import nomo.adapters.tui.runtime.ports.TerminalDriver;
import std.terminal.TerminalEvent;
import std.terminal.TerminalSession;
import nomo.adapters.tui.render.transcript.TranscriptCache;
import nomo.application.conversation.ports.TranscriptReader;
import nomo.adapters.tui.core.workbench.WorkbenchService;
import nomo.adapters.tui.runtime.ports.WorkerTask;
import nomo.adapters.tui.runtime.mailbox.acknowledge;
import nomo.adapters.tui.render.graph.animate;
import nomo.adapters.tui.core.session.browsing_allowed;
import nomo.adapters.tui.render.graph.compose;
import nomo.adapters.tui.core.workbench.dequeue;
import nomo.adapters.tui.core.workbench.dispatch;
import nomo.adapters.tui.runtime.ports.endpoint;
import nomo.adapters.tui.runtime.presenter.graph_scroll;
import nomo.adapters.tui.runtime.presenter.input_cursor;
import nomo.adapters.tui.core.session.mention_fragment;
import std.runtime.time.monotonic;
import nomo.adapters.tui.components.workspace.navigate;
import nomo.adapters.tui.core.session.observed;
import nomo.adapters.tui.core.workbench.recall;
import nomo.adapters.tui.runtime.presenter.receive_updates;
import nomo.adapters.tui.runtime.ports.register_endpoint;
import nomo.adapters.tui.runtime.presenter.render;
import std.text.replace;
import nomo.adapters.tui.core.session.restore_queue;
import nomo.adapters.tui.components.approval.review;
import nomo.adapters.tui.components.approval.review_file;
import nomo.adapters.tui.core.workbench.save_draft;
import nomo.adapters.tui.core.session.scheduled;
import nomo.adapters.tui.core.session.single_line;
import std.runtime.time.sleep;
import nomo.adapters.tui.runtime.workers.start_pending;
import std.text.starts_with;
import nomo.adapters.tui.core.session.status;
import nomo.adapters.tui.core.workbench.submit;
import nomo.adapters.tui.runtime.mailbox.submit_request;
import nomo.adapters.tui.components.composer.transcript_wheel;
import nomo.adapters.tui.core.session.updated_titles;
import nomo.adapters.tui.runtime.presenter.visible_desk;
import nomo.adapters.tui.components.composer.wheel_offset;
import nomo.adapters.tui.core.session.with_titles;

// Wait on input and published work; visible motion contributes a frame deadline.

public flow interact<R ~ ConversationReader + TranscriptReader + ConversationCatalog, S ~ DraftRepository + MessageOutbox + ModelPreferences, F ~ ProjectFileSource, D ~ TerminalDriver, C ~ ClipboardSink, A ~ AppearanceSource, N ~ DiagnosticSink, J ~ PresentationJobs>(initial: Session, presenter: Presenter, ui: Signal, read_input: (InputReader, TerminalSession) -> unit ![Terminal::read_event, Error<std.terminal.TerminalError>, Error<BudgetExceeded>], history: R, store: S, files: F, launch: WorkerTask<unit>, read_earlier: ReadEarlier, selection_write: (Option<string>) -> unit ![Async, Memory, Error<StorageError>], default_model: string, first_override: bool, launcher_screen: bool, trace_ui: bool, transfer: Option<ModelTransfer>, workers: SessionWorkers, devices: TerminalDevices<D, C, A, N>, jobs: J, frame_limit: Option<usize>) -> Session ![nomo.adapters.tui.core.ports.WorkbenchOperations, nomo.adapters.tui.core.ports.CommandParsing, nomo.adapters.tui.runtime.ports.SessionEndpoints, std.effects.Clipboard::write_text, Terminal::open, Terminal::close, Terminal::size, Terminal::read_event, Terminal::write, Terminal::flush, Error<std.terminal.TerminalError>,
    Command,
    Async,
    Clock,
    Error<std.command.PtyError>,
    Error<std.runtime.time.TimeError>,
    Error<std.resource.ResourceError>,
    Agentic,
    Memory,
    Console,
    Fs::read<ProjectRoot>,
    Fs::list<ProjectRoot>,
    Fs::stat<ProjectRoot>,
    Fs::atomic_replace<ProjectRoot>,
    Fs::atomic_replace<LaunchRoot>,
    Error<StorageError>,
    Error<MemoryConflict>,
    Error<std.fs.IOError>,
    Error<std.fs.ReadLimitError>,
    Error<std.io.IOError>,
    Error<IndexError>,
    Error<BudgetExceeded>
] {
    var presenter = presenter;
    let display = devices.display;
    let clipboard = devices.clipboard;
    let appearance = devices.appearance;
    let diagnostics = devices.diagnostics;
    var terminal = display.open(launcher_screen);
    var reader = nomo.adapters.tui.runtime.workers.input_reader(ui);
    read_input(reader, terminal);
    let dimensions = std.terminal.size(terminal);
    var approval = ApprovalCoordinator::new();
    var selection = Selection::empty();
    appearance.open(terminal);
    var colors = appearance.palette();
    var deck = SessionDeck::new(initial);
    let workbench = WorkbenchService { store, history, files };
    let defaults = nomo.adapters.tui.core.ports.WorkbenchDefaults { initial_draft = initial.draft,
        initial_model = initial.desk.model, default_model, override_model = first_override, transfer };
    var first_frame = true;
    let queues: Array<ScheduledQueue> = match transfer { Some(route) => route.queues, None() => [] };
    var restore_background = !queues.is_empty();
    var active_session = "";
    var after_paint: Option<Request> = None();
    var size = Size {
        columns = dimensions.cols,
        rows = dimensions.rows
    };
    if trace_ui {
        diagnostics.timing("ui.open", "", " cols=" + std.text.from_usize(size.columns) + " rows=" + std.text.from_usize(size.rows));
    }
    var tick: usize = 0;
    var motion_enabled = true;
    var focused = true;
    var last_motion = monotonic();
    let terminal_defaults = std.terminal.DefaultTerminalOptions;
    let input_batch_limit = terminal_defaults.max_pending_events;
    var scrolling = false;
    var continue_scroll = false;
    var continue_layout = false;
    var edits = DraftEdits::empty();
    var clipboard_text: Option<string> = None();
    var measured = deck.current.draft;
    var preferred_column: Option<usize> = None();
    var layout = ComposerLayout::measure(measured.left, measured.right, size);
    var measured_size = size;
    let first_cache = TranscriptCache::empty().project(visible_desk(deck.current), size, deck.current.scroll, deck.current.lines, deck.current.partial, colors, layout.height);
    let background = nomo.adapters.tui.components.workspace.shell_background(initial.dashboard, size, colors);
    let opening = render(deck.current, size, status(deck.current, tick, last_motion), colors, first_cache, layout, background);
    var screen = Screen::new(opening);
    presenter = presenter.mount(background, size, colors, first_cache);
    if transfer == None() {
        std.terminal.write(terminal, opening.ansi);
        std.terminal.flush(terminal);
    }
    launch(SessionStart::Initial, endpoint(initial));
    var warmed: Option<GraphKey> = None();
    var deferred_redraw = false;
    var idle_input = true;
    var deferred_input: Option<TerminalEvent> = None();
    var after_open: Option<SessionStart> = None();
    var titles: Map<string, string> = Map::new();
    while !frame_limit.map(limit => tick >= limit).unwrap_or(false) {
        if trace_ui { diagnostics.timing("ui.dispatch", deck.current.desk.session); }
        let displayed_session = deck.current.desk.session;
        let previous_input = deck.current.input;
        var redraw = deferred_redraw;
        var remember_selection = false;
        deferred_redraw = false;
        // Only the terminal owner can acknowledge an approval. If a background
        // worker needs input, restore its conversation before lending the TTY.
        let delivery = nomo.adapters.tui.runtime.workers.collect(workers, deck, titles, store, launch);
        deck = delivery.deck;
        titles = delivery.titles;
        redraw = redraw || delivery.changed;
        let focus = delivery.focus;
        if delivery.refresh_selection { selection_write(None()); history.select(deck.current.dashboard.project, deck.current.desk.session); }
        if approval.active() && deck.current.input != InputMode::Starting && deck.current.desk.session != ""
            && !endpoint(deck.current).needs_terminal() && deck.current.input != InputMode::Reply
            && !match deck.current.progress { Progress::Opening(_, _) => true, _ => false } {
            match focus {
                Some(index) => {
                    let other = deck.background.get(index).unwrap();
                    deck.current = workbench.save(deck.current);
                    presenter = presenter.remember(deck.current.endpoint, presenter.chat_cache);
                    deck = deck { background = deck.background.set(index, deck.current) };
                    deck.current = other { desk = other.desk { sessions = deck.current.desk.sessions } };
                    active_session = deck.current.desk.session;
                    selection_write(None());
                    history.select(deck.current.dashboard.project, active_session);
                    std.io.eprintln("NOMO_TUI_SESSION " + active_session);
                    selection = Selection::empty();
                    edits = DraftEdits::empty();
                    clipboard_text = None();
                    redraw = true;
                },
                None() => (),
            }
        }
        // A worker queues its exact preview before requesting the terminal.
        // Observe the request first so the following drain includes that preview.
        start_pending(endpoint(deck.current), launch);
        let handoff = endpoint(deck.current).needs_terminal();
        let incoming = endpoint(deck.current).drain();
        if trace_ui && incoming.iter().any(event => match event { Event::Receiving(_, _, _) => true, _ => false }) {
            diagnostics.timing("ui.reply.received", deck.current.desk.session);
        }
        titles = updated_titles(titles, incoming);
        let observed_state = nomo.adapters.tui.runtime.workers.observe_delivery(endpoint(deck.current), deck.current, incoming);
        let execution_changed = observed_state.execution != deck.current.execution;
        let delivered = nomo.adapters.tui.runtime.workers.deliver_events(observed_state, incoming, titles);
        let (updated, transcript_update, repaint) = receive_updates(observed_state, delivered, incoming, size);
        var update_body = transcript_update;
        deck.current = updated;
        redraw = redraw || repaint;
        deck.current = deck.current { other_busy = deck.background.iter().any(item => item.sendable > 0 || (item.input != InputMode::Prompt && item.input != InputMode::Ended)) };
        if deck.current.input != previous_input && (deck.current.input == InputMode::Reply || previous_input == InputMode::Reply) {
            edits = DraftEdits::empty();
            clipboard_text = None();
        }
        if deck.current.input == InputMode::Running {
            deck.current = deck.current { tool_progress = endpoint(deck.current).latest().progress() };
        }
        for event in incoming {
            match event {
                Event::Workspace(frame) => {
                    if frame.reset && frame.session != active_session {
                        let first = first_frame;
                        first_frame = false;
                        if active_session != "" { deck.current = save_draft(deck.current, store, active_session); }
                        deck.current = handle workbench.restore(deck.current, first, defaults) with {
                            Error<std.task.TaskError>::raise(_) => perform Error<std.terminal.TerminalError>::raise(
                                std.terminal.TerminalError::Io("Could not schedule workspace restoration.")
                            );
                        };
                        active_session = frame.session;
                        edits = DraftEdits::empty();
                        clipboard_text = None();
                        std.io.eprintln("NOMO_TUI_SESSION " + active_session);
                    }
                },
                _ => (),
            }
        }
        if transfer != None() && (first_frame || deck.current.input == InputMode::Starting) && deck.current.exit == None() {
            ui.wait();
            continue;
        }
        if restore_background && !first_frame {
            restore_background = false;
            for queue in queues {
                if queue.session != deck.current.desk.session && deck.current.desk.sessions.iter().any(item => item.id == queue.session) {
                    let queued = store.queued(queue.session);
                    let count = restore_queue(queued, queue.session, queue.model, queues);
                    if count > 0 {
                        let channel = nomo.adapters.tui.runtime.mailbox.open(ui);
                        let desk = TranscriptCache::empty().opening(initial.desk { sessions = deck.current.desk.sessions }, queue.session);
                        let draft = store.load(queue.session).unwrap_or(Draft { left = "", right = "" });
                        deck = deck { background = deck.background.push(initial { endpoint = register_endpoint(channel), draft, saved_draft = draft, sendable = count, desk = desk { model = queue.model, queued } }) };
                        launch(SessionStart::Existing(queue.session), channel);
                    }
                }
            }
        }
        if deck.current.restart != None() && deck.current.exit == None() {
            deck.current = deck.current { input = InputMode::Running };
        }
        if deck.current.desk.session != displayed_session {
            presenter = presenter.store_projection(false, presenter.history(deck.current.endpoint).unwrap_or(TranscriptCache::empty()));
        }
        if deck.current.exit != None() { break; }
        if deck.current.restart != None() {
            ui.wait();
            continue;
        }
        approval = approval.advance(handoff);
        if approval.owner == nomo.adapters.tui.components.approval.InputOwner::Releasing {
            nomo.adapters.tui.runtime.workers.stop_reader(reader, ui);
            if redraw || displayed_session != deck.current.desk.session {
                if visible_desk(deck.current).pane == Pane::Graph && deck.current.desk.picker == Picker::Closed {
                    let current = compose(deck.current.dashboard, deck.current.desk, size, deck.current.desk.graph_node, colors, nomo.adapters.tui.components.workspace.graph_shell(deck.current.dashboard, deck.current.desk, size, colors, Some(presenter.background())), true);
                    screen = Screen::new(current.background.over(animate(current, tick)));
                } else {
                    layout = ComposerLayout::measure(deck.current.draft.left, deck.current.draft.right, size);
                    presenter = presenter.store_projection(false, presenter.chat_cache.project(visible_desk(deck.current), size, deck.current.scroll, deck.current.lines, deck.current.partial, colors, layout.height, true));
                    screen = Screen::new(render(deck.current, size, status(deck.current, tick, last_motion), colors, presenter.chat_cache, layout, presenter.background()));
                }
                std.terminal.write(terminal, screen.base.ansi);
            }
            selection = Selection::empty();
            deck.current = save_draft(deck.current, store, active_session);
            match endpoint(deck.current).take_review() {
                Some(request) => {
                    let accepted = match request.file {
                        Some(file) => review_file(terminal, file, size, colors, true),
                        None() => review(terminal, [nomo.adapters.tui.components.approval.shown(request.description)], size, colors, true),
                    };
                    request.decision.resolve(accepted);
                    request.ready.notify();
                    // Static policy: the TUI keeps the terminal throughout the decision.
                    let current_size = std.terminal.size(terminal);
                    size = Size { columns = current_size.cols, rows = current_size.rows };
                    reader = nomo.adapters.tui.runtime.workers.input_reader(ui);
                    read_input(reader, terminal);
                    approval = approval.restored();
                    presenter = presenter.invalidate_chrome();
                    deck.current = deck.current { preview_start = deck.current.lines.len() };
                    deferred_redraw = true;
                    continue;
                },
                None() => (),
            }
            let proceed = match endpoint(deck.current).file_preview() {
                Some(file) => review_file(terminal, file, size, colors),
                None() => {
                    var lines = deck.current.lines.iter().skip(deck.current.preview_start).collect();
                    if deck.current.partial != "" { lines = lines.push(deck.current.partial); }
                    review(terminal, lines, size, colors)
                },
            };
            if !proceed || !display.release(terminal) {
                std.io.eprintln("NOMO_TUI_QUIT");
                deck.current = deck.current { exit = Some(0) };
                break;
            }
            approval = approval.yielded();
            deck.current = deck.current { preview_start = deck.current.lines.len() };
            acknowledge(endpoint(deck.current), true);
        } else if approval.owner == nomo.adapters.tui.components.approval.InputOwner::Reacquiring {
            terminal = display.open(launcher_screen);
            reader = nomo.adapters.tui.runtime.workers.input_reader(ui);
            read_input(reader, terminal);
            approval = approval.restored();
            // Same display. A fresh color query could answer on the next Host approval line.
            redraw = true;
            presenter = presenter.invalidate_chrome();
            acknowledge(endpoint(deck.current), false);
        }
        if !approval.active() {
            // The Host owns stdin. Leave the idle workbench asleep, but keep
            // servicing worker events and conversations with outstanding work.
            ui.wait();
            continue;
        }

        let before = deck.current;
        if deck.current.sendable > 0 && deck.current.input == InputMode::Prompt && deck.current.desk.picker == Picker::Closed
            && deck.current.desk.unresolved.is_empty() && deck.current.desk.models.iter().any(model => model == deck.current.desk.model) {
            let (sent, request) = dequeue(deck.current);
            deck.current = sent;
            after_paint = request;
            redraw = true;
        }
        // Move the model only after the old Host's turns and terminal approvals have settled.
        if deck.current.input == InputMode::Prompt && deck.current.desk.picker == Picker::Closed
            && (deck.current.sendable > 0 || deck.background.iter().any(other => other.sendable > 0))
            && deck.background.iter().all(other => other.input == InputMode::Prompt || other.input == InputMode::Ended) {
            let queues = deck.background.push(deck.current).iter().filter(item => item.input == InputMode::Prompt && item.desk.unresolved.is_empty()).filter_map(scheduled).collect();
            match queues.iter().find(queue => !initial.desk.models.iter().any(model => model == queue.model)) {
                Some(next) => {
                    let route = ModelTransfer { session = deck.current.desk.session, service = deck.current.desk.service, model = next.model, pane = deck.current.desk.pane, scroll = deck.current.scroll, queues };
                    deck.current = observed(deck.current { restart = Some(nomo.adapters.tui.core.ports.Outcome::Restart(route)) }, InputMode::Running);
                    submit_request(endpoint(deck.current), Request::Quit);
                    redraw = true;
                },
                None() => (),
            }
        }
        if trace_ui && after_paint == None() && deck.current.restart == None() { diagnostics.timing("ui.input.prepare", deck.current.desk.session); }
        let graph_motion = deck.current.desk.pane == Pane::Graph && deck.current.desk.picker == Picker::Closed
            && presenter.scene().map(value => value.animated()).unwrap_or(false);
        // A worker can publish while the preceding frame is being prepared.
        let held_frame = selection.holds_frame();
        let animating = !held_frame && motion_enabled && focused && deck.current.desk.picker == Picker::Closed
            && (frame_limit != None() || graph_motion || deck.current.input == InputMode::Running || deck.current.input == InputMode::Starting || deck.current.other_busy);
        let immediate = !held_frame && (execution_changed || redraw || continue_scroll || clipboard.busy() || !incoming.is_empty()
            || (continue_layout && !presenter.chat_cache.waiting()) || endpoint(deck.current).updates_ready()
            || deck.background.iter().any(other => endpoint(other).updates_ready()));
        var event: Option<TerminalEvent> = None();
        if after_paint == None() && deck.current.restart == None() {
            event = deferred_input;
            deferred_input = None();
            if event == None() {
                match nomo.adapters.tui.runtime.workers.request_input(reader, !immediate) {
                    InputSlot::Ready(key) => { event = Some(key); },
                    InputSlot::Idle => { event = std.terminal.read_event(terminal, Some(Duration::from_millis(0))); },
                    InputSlot::Pending => if !immediate {
                        if animating {
                            let interval = if deck.current.desk.pane == Pane::Graph { 80 } else { 160 };
                            let elapsed_ms = monotonic().since(last_motion).unwrap().millis;
                            if elapsed_ms < interval {
                                let delay = Duration::from_millis(interval - elapsed_ms);
                                handle std.task.race([() => ui.wait(), () => sleep(delay)]) with {
                                    Error<std.task.TaskError>::raise(_) => finish ui.wait();
                                };
                            }
                        } else { ui.wait(); }
                        event = reader.take();
                    } else { () },
                }
            }
        }
        if deck.current.input == InputMode::Running && deck.current.desk.pane == Pane::Chat && deck.current.desk.picker == Picker::Closed {
            let chunks = endpoint(deck.current).frame_text();
            if !chunks.is_empty() {
                let delivered = nomo.adapters.tui.runtime.workers.deliver_events(deck.current, chunks, titles);
                let (streamed, body, full) = receive_updates(deck.current, delivered, chunks, size);
                deck.current = streamed;
                update_body = update_body || body;
                redraw = redraw || full;
            }
        }
        // Use the same instant for the spinner and elapsed-time labels. An
        // available input event can be painted with the last animation frame.
        let idle_animation = event == None() && animating;
        let frame_time = if idle_animation { monotonic() } else { last_motion };
        let motion = idle_animation && frame_time.since(last_motion).unwrap().millis >= (if deck.current.desk.pane == Pane::Graph { 80 } else { 160 });
        if motion { last_motion = frame_time; tick = tick + 1; }
        if event == None() && deck.current.input == InputMode::Prompt && !deck.current.other_busy && after_paint == None() {
            appearance.timeout(terminal);
        }
        var edit = false;
        var batch_limit = input_batch_limit;
        var input_count: usize = 0;
        while event != None() {
            var current = event.unwrap();
            // A preceding edit in this batch has not committed its input map.
            // Paint that revision before a press can start a draft selection.
            let draft_press = match current {
                TerminalEvent::Mouse(mouse) => mouse.kind == std.terminal.MouseKind::Down && mouse.button == Some(std.terminal.MouseButton::Left),
                _ => false,
            };
            if draft_press && selection.accepts_scroll() && deck.current.desk.picker == Picker::Closed && deck.current.desk.pane == Pane::Chat
                && (measured != deck.current.draft || measured_size != size) {
                deferred_input = Some(current);
                break;
            }
            if trace_ui {
                let stage = match current {
                    TerminalEvent::Mouse(mouse) => match nomo.adapters.tui.runtime.ports.wheel(mouse.kind) {
                        Some(rows) => if rows < 0 { "input.scroll-up" } else if rows > 0 { "input.scroll-down" } else { "" },
                        None() => if mouse.kind == std.terminal.MouseKind::Down { "input.press" } else { "" },
                    },
                    TerminalEvent::Key(key) => if key.kind == KeyKind::Release { "" }
                        else if key.code == KeyCode::Enter { "input.enter" }
                        else if key.modifiers.contains(KeyModifier::Ctrl) && key.code == KeyCode::Char('q') { "input.quit" }
                        else if key.modifiers.contains(KeyModifier::Ctrl) && key.code == KeyCode::Char('c') { "input.interrupt" }
                        else { "input.key" },
                    TerminalEvent::Resize(_) => "input.resize",
                    _ => "",
                };
                if stage != "" { diagnostics.timing(stage, deck.current.desk.session); }
            }
            input_count = input_count + 1;
            // Keep one next event, not a growing array. Stop fetching at the
            // frame boundary; the Host retains further input under backpressure.
            batch_limit = nomo.adapters.tui.runtime.workers.frame_limit(current, scrolling, batch_limit);
            if batch_limit < input_batch_limit { scrolling = true; }
            // A zero-timeout Host read can still yield to a busy model worker.
            // Echo a fresh keystroke before looking ahead for a typing burst.
            let paint_key = match current {
                TerminalEvent::Key(key) => key.kind != KeyKind::Release && (key.code == KeyCode::Enter
                    || (idle_input && deck.current.input == InputMode::Running && match key.code {
                        KeyCode::Char(_) => key.modifiers.is_empty(),
                        KeyCode::Backspace => true,
                        _ => false,
                    })),
                _ => false,
            };
            event = if !paint_key && input_count < batch_limit {
                std.terminal.read_event(terminal, Some(Duration { millis = 0 }))
            } else { None() };
            if deck.current.desk.picker == Picker::Closed && deck.current.desk.pane != Pane::Graph && selection.accepts_scroll() {
                match transcript_wheel(current, size, layout) {
                    Some(rows) => {
                        var offset = wheel_offset(deck.current.scroll, rows);
                        // Fold adjacent body scrolls in input order, including a reversal at the bottom.
                        // Leave the first click, key or composer event for its own handler.
                        while event != None() {
                            match transcript_wheel(event.unwrap(), size, layout) {
                                Some(delta) => { offset = wheel_offset(offset, delta); },
                                None() => { break; },
                            }
                            input_count = input_count + 1;
                            event = if input_count < batch_limit {
                                std.terminal.read_event(terminal, Some(Duration { millis = 0 }))
                            } else { None() };
                        }
                        deck.current = deck.current { scroll = offset };
                        continue;
                    },
                    None() => (),
                }
            }
            match current {
                TerminalEvent::Key(key) => {
                    if key.kind != KeyKind::Release && key.code == KeyCode::Char('v') && key.modifiers.contains(KeyModifier::Ctrl)
                        && deck.current.desk.picker == Picker::Closed && deck.current.desk.pane != Pane::Graph && clipboard_text != None() {
                        current = TerminalEvent::Paste(clipboard_text.unwrap());
                    }
                },
                _ => (),
            }
            let draft_surface = match current {
                TerminalEvent::Mouse(mouse) => if (mouse.kind == std.terminal.MouseKind::Down || mouse.kind == std.terminal.MouseKind::Up) && deck.current.desk.picker == Picker::Closed
                    && deck.current.desk.pane != Pane::Graph && measured == deck.current.draft && measured_size == size {
                        Some(DraftSurface { left = measured.left, right = measured.right, layout })
                    }
                    else { None() },
                _ => None(),
            };
            let input = selection.input( current, event, size, screen, draft_surface);
            selection = input.state;
            if !input.output.is_empty() { std.terminal.write(terminal, input.output); std.terminal.flush(terminal); }
            match input.mouse { Some(enabled) => display.mouse(terminal, enabled), None() => () }
            redraw = redraw || input.redraw;
            if input.copied != None() {
                clipboard_text = input.copied;
                clipboard.request(input.copied.unwrap());
            }
            match input.cut {
                Some(slice) => {
                    let cut = Composer { draft = deck.current.draft, edits }.cut(slice);
                    if cut.consumed {
                        clipboard_text = cut.copy;
                        clipboard.request(cut.copy.unwrap());
                        edits = cut.composer.edits;
                        deck.current = deck.current { draft = cut.composer.draft, recall = None(), completion = 0 };
                        edit = true;
                    }
                },
                None() => (),
            }
            if input.consumed { continue; }
            match current {
                TerminalEvent::Focus(active) => {
                    focused = active;
                    if active && !animating { appearance.refresh(terminal); }
                },
                TerminalEvent::Unknown(data) => {
                    if appearance.observe(data) {
                        colors = appearance.palette();
                        redraw = true;
                    }
                },
                TerminalEvent::Resize(value) => {
                    if trace_ui { diagnostics.timing("ui.resize", deck.current.desk.session, " cols=" + std.text.from_usize(value.cols) + " rows=" + std.text.from_usize(value.rows)); }
                    redraw = true;
                    size = Size {
                        columns = value.cols,
                        rows = value.rows
                    };

                },
                TerminalEvent::Paste(value) => {
                    preferred_column = None();
                    let text = replace(replace(value, "\r\n", "\n"), "\r", "\n");
                    if (deck.current.desk.picker == Picker::Folder || deck.current.desk.picker == Picker::ModelName || deck.current.desk.picker == Picker::Models || deck.current.desk.picker == Picker::Files || deck.current.desk.picker == Picker::Rename) && single_line(text) {
                        deck.current = deck.current { desk = deck.current.desk { path = deck.current.desk.path + text, cursor = 0 } };
                    } else if deck.current.desk.picker == Picker::Closed {
                        let pasted = Composer { draft = deck.current.draft, edits }.paste(text, input.paste_over);
                        edits = pasted.edits;
                        deck.current = deck.current {
                            desk = deck.current.desk { pane = if deck.current.desk.pane == Pane::Graph { Pane::Chat } else { deck.current.desk.pane } },
                            draft = pasted.draft, recall = None(), completion = 0
                        };
                    }
                },
                TerminalEvent::Mouse(mouse) => {
                    let x = mouse.column + 1;
                    let y = mouse.row + 1;
                    match nomo.adapters.tui.runtime.ports.wheel(mouse.kind) {
                        Some(rows) => {
                            if deck.current.desk.picker != Picker::Closed {
                                let (desk, action) = navigate(deck.current.desk, if rows < 0 { KeyCode::Up } else { KeyCode::Down }, false, deck.current.input == InputMode::Prompt);
                                deck.current = workbench.dispatch(deck.current, desk, action);
                            } else if visible_desk(deck.current).pane == Pane::Graph {
                                deck.current = graph_scroll(deck.current, rows);
                                redraw = true;
                            } else if layout.contains(size, x, y) {
                                if rows != 0 { layout = layout.scroll(rows < 0); edit = true; }
                            } else { deck.current = deck.current { scroll = wheel_offset(deck.current.scroll, rows) }; }
                            continue;
                        },
                        None() => {
                            if !input.click { continue; }
                            preferred_column = None();
                            if draft_surface != None() && layout.contains(size, x, y) {
                                let draft = draft_surface.unwrap().click(size, Point { x, y });
                                deck.current = deck.current { draft, recall = None(), completion = 0 };
                                edits = edits { selected = false, group = EditGroup::Separate };
                                edit = true;
                                continue;
                            }
                            if visible_desk(deck.current).pane == Pane::Graph && deck.current.desk.picker == Picker::Closed {
                                match presenter.scene().and_then(current => nomo.adapters.tui.render.graph.agent_at(current, deck.current.dashboard, size, x, y)) {
                                    Some(id) => { deck.current = deck.current { desk = deck.current.desk { graph_node = id } }; redraw = true; continue; },
                                    None() => (),
                                }
                            }
                            let (desk, action) = nomo.adapters.tui.components.workspace.point(deck.current.desk, size, x, y, deck.current.input == InputMode::Prompt, layout.height, browsing_allowed(deck.current));
                            deck.current = workbench.dispatch(deck.current, desk, action);
                        },
                    }
                },
                TerminalEvent::Key(key) => {
                    if key.kind == KeyKind::Release {
                        continue;
                    }
                    let ctrl = key.modifiers.contains(KeyModifier::Ctrl);
                    let command = ctrl || key.modifiers.contains(KeyModifier::Super);
                    let vertical = !command && (key.code == KeyCode::Up || key.code == KeyCode::Down);
                    if !vertical { preferred_column = None(); }
                    if deck.current.desk.picker == Picker::Closed && deck.current.desk.pane != Pane::Graph {
                        let input = Composer { draft = deck.current.draft, edits }.shortcut(key);
                        if input.consumed {
                            edits = input.composer.edits;
                            deck.current = deck.current { draft = input.composer.draft,
                                recall = if input.reset_recall { None() } else { deck.current.recall },
                                completion = if input.reset_recall { 0 } else { deck.current.completion } };
                            match input.copy { Some(text) => { clipboard_text = Some(text); clipboard.request(text); }, None() => () }
                            edit = true;
                            continue;
                        }
                    }
                    if !ctrl && deck.current.desk.picker == Picker::Closed && visible_desk(deck.current).pane == Pane::Graph {
                        if key.code == KeyCode::Char(' ') {
                            motion_enabled = !motion_enabled;
                            last_motion = monotonic();
                            continue;
                        }
                        if key.code == KeyCode::Char('q') {
                            std.io.eprintln("NOMO_TUI_QUIT");
                            deck.current = deck.current { exit = Some(0) };
                            break;
                        }
                        match nomo.adapters.tui.components.workspace.graph_key(deck.current.desk, deck.current.dashboard, key.code) {
                            Some(desk) => { deck.current = deck.current { desk }; redraw = true; continue; },
                            None() => (),
                        }
                    }
                    let draft_before_key = deck.current.draft;
                    if vertical && deck.current.desk.picker == Picker::Closed && deck.current.desk.pane != Pane::Graph
                        && deck.current.recall == None() {
                        // A paste and an arrow can arrive in the same input batch.
                        let current_layout = layout.update(measured, draft_before_key, size, measured_size);
                        if current_layout.rows.len() > 1 {
                            let caret = current_layout.caret;
                            let column = preferred_column.unwrap_or(caret.x);
                            let up = key.code == KeyCode::Up;
                            if (up && caret.y > 0) || (!up && caret.y + 1 < current_layout.rows.len()) {
                                let surface = DraftSurface { left = draft_before_key.left, right = draft_before_key.right, layout = current_layout };
                                let draft = surface.move_to(Point { x = column, y = if up { caret.y - 1 } else { caret.y + 1 } });
                                deck.current = deck.current { draft, completion = 0 };
                                preferred_column = Some(column);
                            }
                            edits = edits { selected = false, group = EditGroup::Separate };
                            edit = true;
                            continue;
                        }
                    }
                    if deck.current.desk.picker == Picker::Closed && deck.current.desk.pane != Pane::Graph && deck.current.input == InputMode::Prompt
                        && ((ctrl && key.code == KeyCode::Char('f')) || (key.code == KeyCode::Tab && mention_fragment(deck.current.draft.left) != None())) {
                        deck.current = workbench.mention(deck.current);
                        edit = true;
                        continue;
                    }
                    if !ctrl && (key.code == KeyCode::PageUp || key.code == KeyCode::PageDown)
                        && deck.current.desk.picker == Picker::Closed && visible_desk(deck.current).pane != Pane::Graph && layout.rows.len() > layout.height {
                        layout = layout.scroll(key.code == KeyCode::PageUp, layout.height - 1);
                        edit = true;
                        continue;
                    }
                    if !ctrl && key.code == KeyCode::Up && deck.current.desk.picker == Picker::Closed && deck.current.desk.pane != Pane::Graph
                        && (deck.current.input == InputMode::Prompt || deck.current.input == InputMode::Running)
                        && deck.current.draft.left == "" && deck.current.draft.right == "" && !deck.current.desk.queued.is_empty() {
                        edits = edits.record(deck.current.draft, EditGroup::Separate);
                        deck = deck.recall_queue();
                        edit = true;
                        continue;
                    }
                    if deck.current.input == InputMode::Prompt && deck.current.desk.picker == Picker::Closed && deck.current.desk.pane != Pane::Graph && !ctrl {
                        if key.code == KeyCode::Up || key.code == KeyCode::Down || key.code == KeyCode::Tab || key.code == KeyCode::Enter {
                            let matches = nomo.adapters.tui.core.workbench.completions(deck.current.draft.left, deck.current.draft.right);
                            match (Composer { draft = deck.current.draft, edits }).complete(key, matches, deck.current.completion) {
                                nomo.adapters.tui.components.composer.CompletionInput::Move(index) => {
                                    deck.current = deck.current { completion = index }; edit = true; continue;
                                },
                                nomo.adapters.tui.components.composer.CompletionInput::Accept(editor) => {
                                    edits = editor.edits;
                                    deck.current = deck.current { draft = editor.draft, completion = 0, recall = None() };
                                    edit = true; continue;
                                },
                                nomo.adapters.tui.components.composer.CompletionInput::Pass => (),
                            }
                            if key.code == KeyCode::Up || key.code == KeyCode::Down {
                                let recalled = recall(deck.current, history, key.code == KeyCode::Up);
                                if recalled.draft != deck.current.draft { edits = edits.record(deck.current.draft, EditGroup::Separate); }
                                deck.current = recalled;
                                edit = true;
                                continue;
                            }
                        }
                    }
                    if deck.current.recall != None() { deck.current = deck.current { recall = None() }; }
                    if deck.current.completion != 0 { deck.current = deck.current { completion = 0 }; }
                    if (key.code == KeyCode::Escape || (ctrl && key.code == KeyCode::Char('c')))
                        && deck.current.desk.picker == Picker::Closed && deck.current.input == InputMode::Running
                        && match deck.current.progress { Progress::Thinking(_) => true, _ => false } {
                        deck.current = nomo.adapters.tui.runtime.workers.stop_latest(deck.current);
                        redraw = true;
                    } else if ctrl && key.code == KeyCode::Char('c') && (deck.current.input == InputMode::Prompt)
                        && (deck.current.draft.left != "" || deck.current.draft.right != "") {
                        deck.current = deck.current { draft = Draft { left = "", right = "" } };
                    } else if ctrl && (key.code == KeyCode::Char('q') || (key.code == KeyCode::Char('c'))) {
                        std.io.eprintln("NOMO_TUI_QUIT");
                        if deck.current.input == InputMode::Prompt {
                            submit_request(endpoint(deck.current), Request::Quit);
                            deck.current = observed(deck.current, InputMode::Running);
                        } else {
                            deck.current = deck.current { exit = Some(0) };
                        }
                    } else {
                        let (desk, action) = navigate(deck.current.desk, key.code, ctrl, deck.current.input == InputMode::Prompt, browsing_allowed(deck.current));
                        deck.current = workbench.dispatch(deck.current, desk, action);
                        if action != Action::Pass {
                            edit = true;
                        } else if ctrl && key.code == KeyCode::Char('u') {
                            deck.current = deck.current {
                                draft = Draft {
                                    left = "",
                                    right = ""
                                }
                            };
                        } else {
                            let replaces = match key.code {
                                KeyCode::Char(_) => !command, KeyCode::Delete => true, KeyCode::Backspace => true,
                                KeyCode::Enter => key.modifiers.contains(KeyModifier::Shift), _ => false,
                            };
                            if edits.selected && replaces { deck.current = deck.current { draft = Draft { left = "", right = "" } }; }
                            match key.code {
                                KeyCode::Enter => {
                                    if deck.current.exit != None() {
                                        break;
                                    }
                                    if key.modifiers.contains(KeyModifier::Shift) {
                                        deck.current = deck.current { draft = deck.current.draft { left = deck.current.draft.left + "\n" } };
                                    } else {
                                        let previous_draft = deck.current.draft;
                                        let delivered = workbench.enter(deck.current);
                                        deck.current = delivered.state;
                                        redraw = redraw || delivered.redraw;
                                        if deck.current.draft != previous_draft || delivered.intent != nomo.adapters.tui.core.ports.DraftIntent::Handled { edits = DraftEdits::empty(); }
                                        match delivered.intent {
                                            nomo.adapters.tui.core.ports.DraftIntent::Copy(source) => { clipboard_text = Some(source); clipboard.request(source); },
                                            nomo.adapters.tui.core.ports.DraftIntent::Send(request) => {
                                                after_paint = Some(request);
                                                if match request { Request::Ask(_) => true, _ => false } {
                                                    let progress = nomo.adapters.tui.components.composer.progress(deck.current.desk, size, status(deck.current, tick, last_motion), colors, layout.height);
                                                    screen = screen { status = progress };
                                                    std.terminal.write(terminal, selection.present(progress.ansi, screen, input_cursor(deck.current, size, layout)));
                                                    std.terminal.flush(terminal);
                                                }
                                            },
                                            nomo.adapters.tui.core.ports.DraftIntent::Handled => (),
                                        }
                                    }
                                },
                                KeyCode::PageUp => { deck.current = deck.current { scroll = wheel_offset(deck.current.scroll, -1, 10) }; },
                                KeyCode::PageDown => { deck.current = deck.current { scroll = wheel_offset(deck.current.scroll, 1, 10) }; },
                                _ => {
                                    let start = if (key.code == KeyCode::Left || key.code == KeyCode::Backspace)
                                        && (measured == deck.current.draft || measured.left + measured.right == deck.current.draft.left + deck.current.draft.right) {
                                        layout.previous_start(deck.current.draft.left.length)
                                    } else { 0 };
                                    let editor = Composer { draft = deck.current.draft, edits }.key(key.code, command, start);
                                    deck.current = deck.current { draft = editor.draft, desk = if editor.draft != deck.current.draft && deck.current.desk.pane == Pane::Graph { deck.current.desk { pane = Pane::Chat } } else { deck.current.desk } };
                                },
                            }
                        }
                    }
                    edits = (Composer { draft = deck.current.draft, edits }).checkpoint(draft_before_key, key, deck.current.desk.picker != Picker::Closed).edits;
                },
            }
            if deck.current.restart != None() { break; }
            match deck.current.visit {
                Some(destination) => {
                    let leaving = deck.current.desk.session;
                    deck.current = deck.current { visit = None() };
                    let id = match destination { SessionStart::Existing(value) => value, _ => "" };
                    if trace_ui { diagnostics.timing("session.switch", id); }
                    deck.current = workbench.save(deck.current);
                    if before.desk.session != leaving || before.desk.queued != deck.current.desk.queued {
                        store.save_queue(leaving, deck.current.desk.queued);
                    }
                    let (changed_deck, cached) = deck.take(id);
                    presenter = presenter.remember(deck.current.endpoint, presenter.chat_cache);
                    deck = changed_deck.park(deck.current);
                    match cached {
                        Some(target) => {
                            deck.current = target { desk = target.desk { sessions = deck.current.desk.sessions, picker = Picker::Closed } };
                            active_session = id;
                            remember_selection = true;
                        },
                        None() => {
                            let channel = nomo.adapters.tui.runtime.mailbox.open(ui);
                            let catalog = initial.desk { sessions = deck.current.desk.sessions, projects = deck.current.desk.projects };
                            let desk = if id == "" { catalog } else { TranscriptCache::empty().opening(catalog, id) };
                            deck.current = initial { endpoint = register_endpoint(channel), desk, draft = Draft { left = "", right = "" },
                                progress = Progress::Opening(id, monotonic()) };
                            active_session = "";
                            after_open = Some(destination);
                        },
                    }
                    selection = Selection::empty();
                    edits = DraftEdits::empty();
                    preferred_column = None();
                    clipboard_text = None();
                    if deck.current.desk.session != leaving {
                        presenter = presenter.store_projection(false, presenter.history(deck.current.endpoint).unwrap_or(TranscriptCache::empty()));
                    }
                    redraw = true;
                },
                None() => (),
            }
            edit = true;
        }
        if deck.current.desk.session == before.desk.session && deck.current.desk.queued != before.desk.queued {
            store.save_queue(deck.current.desk.session, deck.current.desk.queued);
            redraw = true;
        }
        idle_input = input_count == 0;
        // A notification without input does not end an in-flight motion burst.
        if input_count > 0 && input_count < batch_limit { scrolling = false; }
        let (after_input, held, selection_patch) = selection.finish_input();
        if !selection_patch.is_empty() { std.terminal.write(terminal, selection_patch); std.terminal.flush(terminal); }
        selection = after_input;
        if held && !remember_selection && after_open == None() && after_paint == None() && deck.current.restart == None() {
            deferred_redraw = redraw || update_body || edit || deck.current.scroll != before.scroll;
            continue;
        }
        match deck.current.progress {
            Progress::Opening(id, _) => {
                if id != deck.current.desk.session && deck.current.input == InputMode::Running && deck.current.desk.session == before.desk.session {
                    presenter = presenter.store_projection(false, TranscriptCache::empty());
                    deck.current = deck.current { desk = presenter.chat_cache.opening(deck.current.desk, id), scroll = 0 };
                }
            },
            _ => (),
        }
        if deck.current.desk.session != before.desk.session { deck.current = with_titles(deck.current, titles); }
        if measured != deck.current.draft || measured_size != size {
            let updated = layout.update(measured, deck.current.draft, size, measured_size);
            redraw = redraw || layout.height != updated.height;
            layout = updated;
            measured = deck.current.draft;
            measured_size = size;
        }
        layout = layout { selected = edits.selected };
        let sending = match after_paint {
            Some(Request::Ask(text)) => {
                if trace_ui { diagnostics.timing("turn.submit", deck.current.desk.session); }
                submit(deck.current, Request::Ask(text));
                after_paint = None();
                true
            },
            _ => false,
        };
        let echo = sending && !redraw && !before.desk.turns.is_empty() && before.desk.pane == Pane::Chat && before.desk.picker == Picker::Closed
            && size.columns >= 64 && size.rows >= 18;
        redraw = redraw || deck.current.input != before.input
            || deck.current.desk.pane != before.desk.pane || deck.current.desk.picker != before.desk.picker
            || deck.current.desk.cursor != before.desk.cursor
            || (deck.current.desk.picker != Picker::Closed && (deck.current.desk.path != before.desk.path || deck.current.desk.directory != before.desk.directory));
        let running = deck.background.push(deck.current).iter().filter(item => item.desk.session != "" && (item.input == InputMode::Running || item.input == InputMode::Reply)).map(item => item.desk.session).collect();
        redraw = redraw || deck.current.desk.running != running;
        deck.current = deck.current { desk = deck.current.desk { running } };
        let moved = deck.current.scroll != before.scroll;
        let activity = visible_desk(deck.current).pane == Pane::Activity;
        if !activity {
            let (updated_presenter, cached) = presenter.take_history(deck.current.endpoint);
            presenter = updated_presenter;
            match cached {
                Some(prepared) => { presenter = presenter.store_projection(false, prepared); },
                None() => (),
            }
        }
        var transcript_cache = presenter.projection(activity);
        // A key or a cached scroll has its own immediately paintable frame.
        // Resume parsing and overscan on the following dispatch.
        // An incoming reply can replace just the transcript in the same dispatch
        // as a keystroke. Echo the draft before starting either kind of layout.
        let editor_first = edit && !sending && deck.current.draft != before.draft && deck.current.desk.picker == Picker::Closed
            && visible_desk(deck.current).pane == Pane::Chat && presenter.matches(size)
            && screen.base.surface.map(surface => surface.session == deck.current.desk.session && surface.project == deck.current.dashboard.project
                && surface.pane == Pane::Chat && surface.picker == Picker::Closed).unwrap_or(false);
        if editor_first {
            let editor = nomo.adapters.tui.components.composer.editor(deck.current.desk, size, deck.current.draft.left, deck.current.draft.right, status(deck.current, tick, last_motion), colors,
                deck.current.completion, starts_with(before.draft.left, "/"), layout);
            screen = screen { editor };
            std.terminal.write(terminal, selection.present(editor.ansi, screen, input_cursor(deck.current, size, layout)));
            std.terminal.flush(terminal);
        }
        let layout_frame = continue_layout && !edit && !moved && !transcript_cache.waiting();
        continue_layout = continue_layout && !layout_frame;
        let scroll_frame = moved || continue_scroll || layout_frame || update_body;
        continue_scroll = false;
        let covered = transcript_cache.limit(size, deck.current.scroll, layout.height);
        if redraw || echo || update_body || layout_frame || (scroll_frame && covered < deck.current.scroll) {
            if trace_ui {
                diagnostics.timing("ui.layout", deck.current.desk.session, " turns=" + std.text.from_usize(deck.current.desk.turns.len())
                    + " scroll=" + std.text.from_usize(deck.current.scroll) + " covered=" + std.text.from_usize(covered));
            }
            if trace_ui { diagnostics.timing("ui.project.start", deck.current.desk.session); }
            let (projected, progress) = presenter.project(deck.current, size, layout.height, colors, activity, layout_frame);
            presenter = projected;
            deck.current = progress.state;
            continue_layout = progress.continue_layout;
            continue_scroll = progress.continue_scroll;
            transcript_cache = presenter.projection(activity);
            if trace_ui { diagnostics.timing("ui.project.end", deck.current.desk.session); }
            match progress.earlier {
                Some(end) => read_earlier(deck.current.desk.session, end, Pane::Chat, endpoint(deck.current)),
                None() => (),
            }
        }

        if trace_ui && (redraw || echo || motion || scroll_frame || edit) {
            diagnostics.timing("ui.paint", deck.current.desk.session, " events=" + std.text.from_usize(input_count) + " scroll=" + std.text.from_usize(deck.current.scroll));
        }
        let (updated_presenter, plan) = presenter.plan(FrameRequest { state = deck.current, before, size, layout, colors, tick, last_motion, redraw, echo, motion, scroll_frame, edit, editor_first, activity, transcript_cache, continue_layout, input_count, incoming, layout_frame, update_body, moved, scrolling, continue_scroll }, screen, jobs);
        presenter = updated_presenter;
        deck.current = plan.state;
        screen = plan.screen;
        let graph = plan.graph;
        let paint = plan.bytes;
        if paint.length > 0 {
            std.terminal.write(terminal, selection.present(paint, screen, input_cursor(deck.current, size, layout)));
            std.terminal.flush(terminal);
            if trace_ui { diagnostics.timing("ui.flushed", deck.current.desk.session); }
        }
        if clipboard.busy() {
            let error = clipboard.advance(terminal);
            match error {
                Some(reason) => {
                    // Copy is a side effect of selection. Keep the pane, picker and selection intact.
                    let message = reason + " Use Ctrl+V to paste the selection in Nomo.";
                    deck.current = deck.current { lines = deck.current.lines.push(message) };
                    if activity { deferred_redraw = true; }
                },
                None() => (),
            }
        }
        // Flush the current viewport before scheduling its next layout slice.
        if continue_layout {
            match transcript_cache.layout_job() {
                Some(job) => if job.claim() { jobs.layout(job, deck.current.desk.session); } else { () },
                None() => (),
            }
        }
        match after_open {
            Some(destination) => {
                selection_write(None());
                launch(destination, endpoint(deck.current));
                after_open = None();
            },
            None() => (),
        }
        if remember_selection {
            let id = deck.current.desk.session;
            std.io.eprintln("NOMO_TUI_SESSION " + id);
            selection_write(Some(id));
        }
        // Fetch graph headers after painting. Its own cursor keeps the chat viewport and page cache intact.
        if (graph || deck.current.input == InputMode::Prompt)
            && deck.current.desk.tool_before > 0 && !deck.current.loading_tools && deck.current.loading_before != Some(deck.current.desk.tool_before)
            && (deck.current.dashboard.nodes.len() <= nomo.adapters.tui.render.graph.tool_capacity(size)
                || (graph && nomo.adapters.tui.render.graph.needs_team_history(deck.current.dashboard, deck.current.desk))
                || (graph && deck.current.desk.graph_node == deck.current.dashboard.nodes.get(deck.current.dashboard.nodes.len()-1).unwrap().id)) {
            deck.current = deck.current { loading_tools = true };
            read_earlier(deck.current.desk.session, deck.current.desk.tool_before, Pane::Graph, endpoint(deck.current));
        }
        if input_count == 0 && !continue_layout && !sending && after_paint == None() && !graph && !redraw && deck.current.desk.picker == Picker::Closed
            && active_session != "" && deck.current.input == InputMode::Prompt && !deck.current.other_busy {
            let key = GraphKey { model = deck.current.desk.model, earlier = deck.current.desk.tool_before > 0, dashboard = deck.current.dashboard, session = deck.current.desk.session, sessions = deck.current.desk.sessions, size, ink = colors.ink };
            if warmed != Some(key) && jobs.claim(key) {
                warmed = Some(key);
                jobs.graph(GraphRender { key, desk = deck.current.desk, colors, background = presenter.background() });
            }
        }
        match after_paint {
            Some(Request::Rename(title)) => {
                deck.current = dispatch(deck.current, deck.current.desk, Action::Rename(title), store, files, history);
                deck.current = observed(deck.current { progress = Progress::Idle }, InputMode::Prompt);
                deferred_redraw = true;
                after_paint = None();
            },
            Some(request) => {
                submit(deck.current, request);
                after_paint = None();
            },
            None() => (),
        }
    }
    if frame_limit.map(limit => tick >= limit).unwrap_or(false) { deck.current = deck.current { exit = Some(0) }; }
    if approval.active() {
        nomo.adapters.tui.runtime.workers.stop_reader(reader, ui);
        display.close(terminal);
    }
    approval = approval.closed();
    selection_write(None());
    return deck.current;
}

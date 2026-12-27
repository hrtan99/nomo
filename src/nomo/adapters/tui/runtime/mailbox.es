module nomo.adapters.tui.runtime.mailbox;

import nomo.domain.commands.Argv;
import nomo.adapters.tui.core.ports.Event;
import nomo.domain.changes.FilePreview;
import nomo.domain.commands.Command as Request;
import nomo.application.signal.Signal;
import nomo.application.execution.ports.TerminalOperations;
import nomo.domain.processes.TerminalPage;
import nomo.domain.commands.TerminalRequest;
import nomo.domain.processes.TerminalView;
import nomo.application.conversation.ports.ToolProgress;
import nomo.application.conversation.ports.TurnControl;
import nomo.application.conversation.ports.new_turn_group;

public type StreamBatch = { lane: usize, request: u64, text: std.text.TextBuilder };

public type TerminalResult = { views: Array<TerminalView>, page: Option<TerminalPage> };

public type TerminalTicket = { id: usize, done: Signal };

public type TerminalReply = { ticket: TerminalTicket, result: TerminalResult };

public type PendingCommand = { command: Request, ticket: Option<TerminalTicket> };

// Keep each approval and its answer paired even when several turns are live.
public agent Decision = { approved: bool };
impl Decision {
    public flow resolve(var self, approved: bool) -> unit { self.approved = approved; }
    public flow accepted(self) -> bool = self.approved;
}

public type ReviewRequest = {
    description: string, file: Option<FilePreview>, decision: Decision, ready: Signal
};

// One mailbox is shared by a conversation's worker and the terminal owner.

public agent Mailbox = {
    ui: Signal, commands: Signal, answered: Signal, ack: Signal,
    events: Array<Event>, requests: Array<PendingCommand>, answers: Array<string>,
    reviews: Array<ReviewRequest>, handoff: bool, file_review: Option<FilePreview>, acknowledged: bool, control: TurnControl, turns: Array<TurnControl>,
    next_ticket: usize, collecting: Option<TerminalReply>, replies: Array<TerminalReply>, available: Array<Signal>,
    resident: bool, parked_worker: bool, waiting_for_command: bool,
    streams: Array<StreamBatch>, title_started: bool, title_running: bool,
    refresh_requested: usize, refresh_started: usize, refresh_completed: usize,
};

public flow open(ui: Signal) -> Mailbox {
    let commands = ui.another();
    return Mailbox { ui, commands, answered = ui.another(), ack = ui.another(), events = [], requests = [], answers = [], reviews = [], handoff = false, file_review = None(), acknowledged = false,
            turns = [], next_ticket = 0, collecting = None(), replies = [], available = [], resident = true, parked_worker = false, waiting_for_command = false, streams = [], title_started = false, title_running = false,
            refresh_requested = 0, refresh_started = 0, refresh_completed = 0,
            control = nomo.application.conversation.ports.new_control(new_turn_group(Some(nomo.application.conversation.ports.ConversationUpdates { history = commands, display = ui })), "") };
}

impl Mailbox {
    public flow display_signal(self) -> Signal = self.ui;
    public flow command_signal(self) -> Signal = self.commands;
    public flow answer_signal(self) -> Signal = self.answered;
    public flow ack_signal(self) -> Signal = self.ack;

    public flow request_pty(var self, operation: TerminalRequest) -> TerminalTicket {
        let done = match self.available.get(0) {
            Some(slot) => { self.available = self.available.iter().skip(1).collect(); slot },
            None() => self.ui.another(),
        };
        self.next_ticket = self.next_ticket + 1;
        let ticket = TerminalTicket { id = self.next_ticket, done };
        self.waiting_for_command = false;
        self.requests = self.requests.push(PendingCommand { command = Request::Terminal(operation), ticket = Some(ticket) });
        return ticket;
    }

    public flow collect_view(var self, view: TerminalView) -> bool {
        match self.collecting {
            Some(reply) => {
                self.collecting = Some(reply { result = reply.result { views = reply.result.views.push(view) } });
                return true;
            },
            None() => { return false; },
        }
    }
    public flow collect_page(var self, page: TerminalPage) -> bool {
        match self.collecting {
            Some(reply) => { self.collecting = Some(reply { result = reply.result { page = Some(page) } }); return true; },
            None() => { return false; },
        }
    }
    public flow complete_pty(var self) -> Option<Signal> {
        let collected = self.collecting;
        self.collecting = None();
        return match collected {
            Some(reply) => { self.replies = self.replies.push(reply); Some(reply.ticket.done) },
            None() => None(),
        };
    }
    public flow take_pty(var self, ticket: TerminalTicket) -> TerminalResult {
        let reply = self.replies.iter().find(item => item.ticket.id == ticket.id).unwrap();
        self.replies = self.replies.retain(item => item.ticket.id != ticket.id);
        self.available = self.available.push(ticket.done);
        return reply.result;
    }
    public flow track(var self, turn: TurnControl) -> unit { self.turns = self.turns.push(turn); }
    public flow request_history(var self) -> unit {
        self.refresh_requested = self.refresh_requested + 1;
    }
    public flow queue_workspace(var self, frame: nomo.application.conversation.ports.WorkspaceSnapshot) -> unit {
        self.queue_event(Event::Workspace(frame));
        self.refresh_completed = self.refresh_started;
    }
    public flow finish_turn(var self, lane: usize) -> unit {
        self.streams = self.streams.retain(item => item.lane != lane);
        self.queue_event(Event::StreamClosed(lane));
        self.turns = self.turns.retain(turn => turn.number() != lane);
        self.queue_command(Request::Empty);
    }
    public flow snapshot(self, session: string) -> nomo.adapters.tui.core.ports.ExecutionSnapshot {
        return nomo.adapters.tui.core.ports.ExecutionSnapshot {
            lanes = std.collections.Set::from_iter(self.turns.iter().map(turn => turn.number())),
            tools = self.active_tools(),
            context = self.control.peers().context_for(session)
        };
    }
    public flow claim_title(var self) -> bool {
        if self.title_started { return false; }
        self.title_started = true;
        self.title_running = true;
        return true;
    }
    public flow title_finished(var self) -> unit { self.title_running = false; }
    public flow updates_ready(self) -> bool = !self.events.is_empty() || !self.streams.is_empty();
    public flow idle(self) -> bool {
        return !self.resident && !self.title_running && self.turns.is_empty() && self.events.is_empty()
            && self.requests.is_empty() && self.reviews.is_empty() && !self.handoff;
    }
    public flow latest(self) -> TurnControl = self.turns.iter().last().unwrap_or(self.control);
    public flow active_tools(self) -> Option<string> {
        let turns = if self.turns.is_empty() { [self.control] } else { self.turns };
        let labels: Array<string> = turns.iter().filter_map(turn => match turn.progress() {
            ToolProgress::Requested(label) => Some(label),
            _ => None(),
        }).collect();
        return if labels.is_empty() { None() } else { Some(std.text.join(labels, ", ")) };
    }
    public flow turn_control(self) -> TurnControl = self.control;
    public flow needs_terminal(self) -> bool {
        return !self.reviews.is_empty() || (self.handoff && self.refresh_completed >= self.refresh_requested);
    }
    public flow enqueue_review(var self, request: ReviewRequest) -> unit {
        self.reviews = self.reviews.push(request);
    }
    public flow take_review(var self) -> Option<ReviewRequest> {
        let request = self.reviews.get(0);
        if !self.reviews.is_empty() { self.reviews = self.reviews.iter().skip(1).collect(); }
        return request;
    }

    public flow queue_event(var self, event: Event) -> unit { self.events = self.events.push(event); }

    public flow stream(var self, lane: usize, request: u64, chunk: string) -> bool {
        if chunk == "" { return false; }
        let first = self.streams.is_empty();
        match self.streams.iter().position(item => item.lane == lane) {
            Some(i) => {
                let item = self.streams[i]?.unwrap();
                var builder = if item.request == request { item.text } else { std.text.TextBuilder::new() };
                builder.append(chunk);
                self.streams = self.streams.set(i, StreamBatch { lane, request, text = builder })?.unwrap();
            },
            None() => {
                var builder = std.text.TextBuilder::new();
                builder.append(chunk);
                self.streams = self.streams.push(StreamBatch { lane, request, text = builder });
            },
        }
        return first;
    }

    public flow take_text(var self) -> Array<Event> {
        let values: Array<Event> = self.streams.iter().map(item => Event::StreamText(item.lane, item.request, item.text.build())).collect();
        self.streams = [];
        return values;
    }
    // Allow the terminal to collect text delivered during its input read,
    // while keeping queued workspace and approval events in delivery order.
    public flow frame_text(var self) -> Array<Event> {
        if !self.events.is_empty() || self.streams.is_empty() { return []; }
        return self.take_text();
    }
    public flow drain(var self) -> Array<Event> {
        let waiting = self.waiting_for_command;
        let queued = if self.streams.is_empty() { self.events } else { self.events.extend(self.take_text()) };
        let values = queued.retain(event => event != Event::Ready || waiting);
        self.events = [];
        let replies = self.control.peers().take_replies();
        if replies.is_empty() { return values; }
        return values.extend(replies.iter().map(reply => Event::Receiving(reply.session, reply.lane, reply.message)).collect());
    }

    public flow queue_command(var self, request: Request) -> unit {
        self.waiting_for_command = false;
        self.requests = self.requests.push(PendingCommand { command = request, ticket = None() });
    }
    public flow queue_answer(var self, text: string) -> unit { self.answers = self.answers.push(text); }

    public flow pause_worker(var self) -> bool {
        if self.control.has_live_terminal() || self.control.workbench_cursor() == None() { return false; }
        self.parked_worker = true;
        return true;
    }
    public flow worker_returned(var self, code: i32) -> unit {
        self.resident = false;
        if code != 0 || !self.parked_worker { self.queue_event(Event::Completed(code)); }
    }
    public flow dispatch_pending(var self) -> Option<string> {
        if self.resident || !self.parked_worker || (self.requests.is_empty() && !(self.control.peers().changes() && !self.turns.is_empty())) {
            return None();
        }
        self.resident = true;
        self.parked_worker = false;
        let (session, _) = self.control.workbench_cursor().unwrap();
        return Some(session);
    }

    public flow take_request(var self) -> Option<Request> {
        self.waiting_for_command = false;
        match self.requests.get(0) {
            Some(entry) => {
                self.requests = self.requests.iter().skip(1).collect();
                match entry.command {
                    Request::Empty => { self.refresh_started = self.refresh_requested; self.control.peers().acknowledge_changes(); },
                    _ => (),
                }
                self.collecting = entry.ticket.map(ticket => TerminalReply { ticket, result = TerminalResult { views = [], page = None() } });
                return Some(entry.command);
            },
            None() => {
                if self.control.peers().changes() {
                    self.control.peers().acknowledge_changes();
                    if !self.turns.is_empty() { self.refresh_started = self.refresh_requested; return Some(Request::Empty); }
                }
                self.waiting_for_command = true;
                return None();
            },
        }
    }

    public flow take_answer(var self) -> Option<string> {
        let value = self.answers.get(0);
        if value != None() { self.answers = self.answers.iter().skip(1).collect(); }
        return value;
    }

    public flow request_terminal(var self, paused: bool, file: Option<FilePreview>) -> unit {
        self.file_review = file;
        self.handoff = paused;
    }
    public flow file_preview(self) -> Option<FilePreview> = self.file_review;
    public flow terminal_lent(self) -> bool = self.acknowledged;
    public flow set_acknowledgement(var self, paused: bool) -> unit { self.acknowledged = paused; }
}

// Agent writes commit when the method returns. Notify afterwards so a
// newly runnable reader sees the state that triggered its wakeup.

public flow publish(channel: Mailbox, event: Event) -> unit {
    channel.queue_event(event);
    channel.display_signal().notify();
}

public flow publish_workspace(channel: Mailbox, frame: nomo.application.conversation.ports.WorkspaceSnapshot) -> unit {
    channel.queue_workspace(frame);
    channel.display_signal().notify();
}

public flow signal_work(channel: Mailbox) -> unit {
    channel.command_signal().notify();
    channel.display_signal().notify();
}

public flow submit_request(channel: Mailbox, request: Request) -> unit {
    channel.queue_command(request);
    signal_work(channel);
}

public flow answer(channel: Mailbox, text: string) -> unit {
    channel.queue_answer(text);
    channel.answer_signal().notify();
}

public flow acknowledge(channel: Mailbox, paused: bool) -> unit {
    channel.set_acknowledgement(paused);
    channel.ack_signal().notify();
}

// Release the agent's update turn before waiting for the UI to publish input.

public flow next_request(channel: Mailbox) -> Option<Request> {
    match channel.complete_pty() { Some(done) => done.notify(), None() => () }
    var announced = false;
    while true {
        match channel.take_request() {
            Some(value) => { return Some(value); },
            None() => {
                if !announced { publish(channel, Event::Ready); announced = true; }
                if channel.pause_worker() { return None(); } else { channel.command_signal().wait(); }
            },
        }
    }
    return None();
}

public flow next_answer(channel: Mailbox) -> string {
    publish(channel, Event::Reply);
    while true {
        match channel.take_answer() {
            Some(value) => { return value + "\n"; },
            None() => channel.answer_signal().wait(),
        }
    }
    return "";
}

public flow confirm(channel: Mailbox, description: string, file: Option<FilePreview>) -> bool {
    let ui = channel.display_signal();
    let ready = ui.another();
    let decision = Decision { approved = false };
    channel.enqueue_review(ReviewRequest { description, file, decision, ready });
    ui.notify();
    ready.wait();
    return decision.accepted();
}

public flow lend_terminal(channel: Mailbox, paused: bool, file: Option<FilePreview> = None()) -> unit {
    channel.request_terminal(paused, file);
    channel.display_signal().notify();
    while channel.terminal_lent() != paused { channel.ack_signal().wait(); }
}

// PTY handles and their collectors belong to the resident session worker.
// Turn workers submit operations to that owner and await their individual replies.

public flow terminal_call(channel: Mailbox, op: TerminalRequest) -> TerminalResult {
    let ticket = channel.request_pty(op);
    signal_work(channel);
    ticket.done.wait();
    return channel.take_pty(ticket);
}

public flow terminal_bindings(channel: Mailbox) -> ![TerminalOperations => []] {
    return handler {
        TerminalOperations::start(_, program, arguments, size) => terminal_call(channel, TerminalRequest::Start(Argv { program, arguments }, size)).views.get(0).unwrap();
        TerminalOperations::read(_, id, offset, maximum, wait) => terminal_call(channel, TerminalRequest::Read(id, offset, maximum, wait)).page.unwrap();
        TerminalOperations::write(_, id, input) => terminal_call(channel, TerminalRequest::Write(id, input)).views.get(0).unwrap();
        TerminalOperations::resize(_, id, size) => terminal_call(channel, TerminalRequest::Resize(id, size)).views.get(0).unwrap();
        TerminalOperations::stop(_, id) => terminal_call(channel, TerminalRequest::Stop(id)).views.get(0).unwrap();
        TerminalOperations::list(_) => terminal_call(channel, TerminalRequest::List).views;
    };
}
